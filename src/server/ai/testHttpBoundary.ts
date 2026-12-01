import http from 'node:http';
import { Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';

/**
 * Test-only in-memory HTTP boundary.
 *
 * The sandbox can deny `listen(0, '127.0.0.1')`. This helper dispatches WHATWG requests
 * straight into an Express app using real `IncomingMessage`/`ServerResponse` objects,
 * preserving middleware, cookies, SSE writes, headers, and disconnect events. Only the
 * kernel TCP listener is removed; production startup is unchanged.
 */
export function createInMemoryFetch(app: Express): {
  fetchImpl: typeof fetch;
  address: AddressInfo;
  close: () => Promise<void>;
} {
  const address: AddressInfo = { address: '127.0.0.1', family: 'IPv4', port: 1 };

  const fetchImpl: typeof fetch = async (input, init) => {
    const source = input instanceof Request ? input : new Request(input, init);
    const url = new URL(source.url);
    const method = init?.method ?? source.method;
    const requestHeaders = new Headers(source.headers);
    if (init?.headers) {
      for (const [name, value] of new Headers(init.headers).entries()) requestHeaders.set(name, value);
    }
    requestHeaders.set('host', url.host);
    const signal = init?.signal ?? source.signal;
    const body = source.body ? Buffer.from(await source.arrayBuffer()) : undefined;
    if (body) requestHeaders.set('content-length', String(body.length));

    return new Promise<Response>((resolve, reject) => {
      const socket = new Socket();
      const request = new http.IncomingMessage(socket);
      const rawHeaders = Array.from(requestHeaders.entries()).flat();
      Object.assign(request, {
        method,
        url: `${url.pathname}${url.search}`,
        headers: Object.fromEntries(requestHeaders.entries()),
        rawHeaders,
        httpVersion: '1.1',
        httpVersionMajor: 1,
        httpVersionMinor: 1,
        complete: true,
      });

      const response = new http.ServerResponse(request);
      let responseResolved = false;
      let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
      const bodyStream = new ReadableStream<Uint8Array>({
        start(providedController) {
          controller = providedController;
        },
        cancel() {
          request.destroy();
        },
      });

      const resolveResponse = () => {
        if (responseResolved) return;
        responseResolved = true;
        const headers = new Headers();
        for (const [name, value] of Object.entries(response.getHeaders())) {
          headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
        }
        resolve(
          new Response(bodyStream, {
            status: response.statusCode,
            statusText: response.statusMessage,
            headers,
          }),
        );
      };

      response.write = function write(chunk: unknown, encoding?: BufferEncoding | (() => void), callback?: () => void) {
        if (typeof encoding === 'function') callback = encoding;
        const encoded = typeof chunk === 'string' ? Buffer.from(chunk) : chunk as Buffer;
        controller?.enqueue(encoded);
        resolveResponse();
        if (callback) callback();
        return true;
      } as typeof response.write;

      response.end = function end(this: http.ServerResponse, chunk?: unknown, encoding?: BufferEncoding | (() => void), callback?: () => void) {
        if (typeof encoding === 'function') callback = encoding;
        if (chunk !== undefined && chunk !== null) {
          const encoded = typeof chunk === 'string' ? Buffer.from(chunk) : chunk as Buffer;
          controller?.enqueue(encoded);
        }
        resolveResponse();
        controller?.close();
        if (callback) callback();
        return this;
      } as typeof response.end;

      response.flushHeaders = function flushHeaders() {
        resolveResponse();
      } as typeof response.flushHeaders;

      request.on('error', () => {});
      response.on('error', (error) => {
        if (!responseResolved) reject(error);
        else controller?.error(error);
      });

      const onAbort = () => {
        request.aborted = true;
        request.emit('aborted');
        request.destroy();
        response.destroy();
        if (!responseResolved) reject(new DOMException('Request aborted', 'AbortError'));
        else controller?.error(new DOMException('Request aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      if (body) request.push(body);
      request.push(null);

      try {
        app(request, response);
      } catch (error) {
        if (!responseResolved) reject(error);
        else controller?.error(error instanceof Error ? error : new Error(String(error)));
      }
    });
  };

  return { fetchImpl, address, close: async () => {} };
}

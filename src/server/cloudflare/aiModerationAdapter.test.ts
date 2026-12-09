import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AI_SCREENING_TIMEOUT_MS,
  CLOUDFLARE_LLAMA_GUARD_MODEL_ID,
  LLAMA_GUARD_CATEGORY_MAP,
  mapLlamaGuardCategories,
  parseLlamaGuardOutput,
  screenTextWithWorkersAi,
  type LlamaGuardCode,
} from './aiModerationAdapter';
import { validateCustomProviderUrlSyntax } from '../security/ssrfGuard';

describe('Cloudflare Workers AI Llama Guard Adapter & SSRF Guard', () => {
  it('1. Llama Guard category mapping covers S1–S14, flags S4 as CSAM+urgent, and parses outputs cleanly', () => {
    assert.equal(CLOUDFLARE_LLAMA_GUARD_MODEL_ID, '@cf/meta/llama-guard-3-8b');
    assert.equal(AI_SCREENING_TIMEOUT_MS, 3_000);

    const expectedCodes: LlamaGuardCode[] = [
      'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7',
      'S8', 'S9', 'S10', 'S11', 'S12', 'S13', 'S14',
    ];
    for (const code of expectedCodes) {
      const mapping = LLAMA_GUARD_CATEGORY_MAP[code];
      assert.ok(mapping, `Missing mapping for ${code}`);
      assert.ok(mapping.reportReason.length > 0);
      assert.ok(mapping.guidelinesCategory.length > 0);
      assert.ok(mapping.userReason.length > 0);
    }

    assert.equal(LLAMA_GUARD_CATEGORY_MAP.S4.isChildSexualExploitation, true);
    assert.equal(LLAMA_GUARD_CATEGORY_MAP.S4.urgent, true);

    const mappedS4 = mapLlamaGuardCategories(['S10', 'S4']);
    assert.equal(mappedS4.isChildSexualExploitation, true);
    assert.equal(mappedS4.urgent, true);

    assert.equal(parseLlamaGuardOutput('safe').kind, 'allowed');
    const flaggedS10 = parseLlamaGuardOutput('unsafe\nS10');
    assert.equal(flaggedS10.kind, 'flagged');
    if (flaggedS10.kind === 'flagged') {
      assert.equal(flaggedS10.reportReason, 'harassment');
      assert.equal(flaggedS10.isChildSexualExploitation, false);
    }
    const flaggedS4 = parseLlamaGuardOutput('unsafe\nS4');
    assert.equal(flaggedS4.kind, 'flagged');
    if (flaggedS4.kind === 'flagged') {
      assert.equal(flaggedS4.isChildSexualExploitation, true);
      assert.equal(flaggedS4.urgent, true);
    }
  });

  it('2. screenTextWithWorkersAi returns provider_error on timeout and sends only text messages', async () => {
    const captured: Array<{ model: string; input: Record<string, unknown> }> = [];
    const safeResult = await screenTextWithWorkersAi(
      'Completed my morning walk!',
      {
        async run(model, input) {
          captured.push({ model, input });
          return { response: 'safe' };
        },
      },
    );
    assert.equal(safeResult.kind, 'allowed');
    assert.equal(captured.length, 1);
    assert.deepEqual(Object.keys(captured[0]!.input), ['messages']);

    const timeoutResult = await screenTextWithWorkersAi(
      'Hello world',
      {
        async run() {
          await new Promise((resolve) => setTimeout(resolve, 60));
          return { response: 'safe' };
        },
      },
      15,
    );
    assert.equal(timeoutResult.kind, 'provider_error');
  });

  it('3. SSRF guard still blocks private IPv4/loopback/link-local addresses and non-HTTPS schemes', () => {
    assert.equal(validateCustomProviderUrlSyntax('https://127.0.0.1/v1').valid, false);
    assert.equal(validateCustomProviderUrlSyntax('https://10.0.0.1/v1').valid, false);
    assert.equal(validateCustomProviderUrlSyntax('https://169.254.169.254/latest').valid, false);
    assert.equal(validateCustomProviderUrlSyntax('http://api.mistral.ai/v1').valid, false);
    assert.equal(validateCustomProviderUrlSyntax('https://api.mistral.ai/v1').valid, true);
  });
});

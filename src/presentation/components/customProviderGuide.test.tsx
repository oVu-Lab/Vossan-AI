import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getEligibleGuideProviders,
  getVerifiedGuideBaseUrl,
  PROVIDER_GUIDE_DISCLAIMER,
  PROVIDER_GUIDE_LAST_VERIFIED,
  PROVIDER_GUIDE_NOT_AI_BANNER,
  PROVIDER_GUIDE_PROVIDERS,
} from '../../domain/providerGuideData';
import { PROVIDER_GUIDE_NODES, type ProviderGuideNodeId } from '../content/providerGuideScript';
import { CustomProviderGuideModal } from './CustomProviderGuideModal';

describe('Scripted Custom Provider Guide (Zero-AI, Zero-Network)', () => {
  it('1. Makes zero network calls (fetch) when rendering the modal and inspecting provider data', () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error('CustomProviderGuideModal must never call fetch');
    }) as typeof fetch;

    try {
      const html = renderToStaticMarkup(
        <CustomProviderGuideModal
          open={true}
          onClose={() => {}}
          onReadyToConnect={() => {}}
        />,
      );
      assert.equal(fetchCalls, 0, 'Scripted guide must make zero network calls');
      assert.ok(html.includes(PROVIDER_GUIDE_NOT_AI_BANNER), 'Permanent non-AI banner must be rendered');
      assert.ok(html.includes('Vossan Guide'), 'Sender name must be Vossan Guide');
      assert.ok(html.includes(PROVIDER_GUIDE_DISCLAIMER), 'Affiliation disclaimer must be rendered');
      assert.doesNotMatch(html, /<input\b/i, 'Guide must have zero free-text inputs');
      assert.doesNotMatch(html, /<textarea\b/i, 'Guide must have zero textareas');
      assert.doesNotMatch(html, /adsbygoogle/i, 'Guide must never render ads');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('2. Script graph integrity: every node is reachable from start and every nextNodeId exists', () => {
    const allIds = new Set<ProviderGuideNodeId>(Object.keys(PROVIDER_GUIDE_NODES) as ProviderGuideNodeId[]);
    const visited = new Set<ProviderGuideNodeId>();
    const queue: ProviderGuideNodeId[] = ['start'];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);
      const node = PROVIDER_GUIDE_NODES[current];
      assert.ok(node, `Missing node ${current}`);
      for (const choice of node.choices) {
        if (choice.nextNodeId) {
          assert.ok(
            allIds.has(choice.nextNodeId),
            `Broken edge: ${current} -> ${choice.nextNodeId} does not exist`,
          );
          if (!visited.has(choice.nextNodeId)) {
            queue.push(choice.nextNodeId);
          }
        }
      }
    }

    for (const id of allIds) {
      assert.equal(visited.has(id), true, `Unreachable guide node: ${id}`);
    }
  });

  it('3. Empty 13–17 free-tier fallback is honest and verified baseUrls match browser-direct support', () => {
    assert.equal(PROVIDER_GUIDE_LAST_VERIFIED, 'December 2026');

    const teenFree = getEligibleGuideProviders('13_17', true);
    assert.equal(teenFree.length, 0, 'No verified 13+ provider currently has a free API tier as of Dec 2026');

    const teenAll = getEligibleGuideProviders('13_17', false);
    assert.ok(teenAll.some((p) => p.id === 'mistral'));
    assert.ok(teenAll.some((p) => p.id === 'huggingface'));
    assert.ok(teenAll.some((p) => p.id === 'openai'));
    assert.equal(teenAll.some((p) => p.id === 'openrouter'), false, '18+ OpenRouter must be hidden for 13–17');
    assert.equal(teenAll.some((p) => p.id === 'groq'), false, '18+ Groq must be hidden for 13–17');

    const adultFree = getEligibleGuideProviders('18_plus', true);
    assert.ok(adultFree.some((p) => p.id === 'openrouter'));
    assert.ok(adultFree.some((p) => p.id === 'groq'));

    const fallbackText = PROVIDER_GUIDE_NODES.results_teen_free.message;
    assert.match(fallbackText, /none of the verified 13\+ OpenAI-compatible providers/i);
    assert.match(fallbackText, /December 2026/);

    // Verified baseUrls: browser-direct providers return HTTPS baseUrl; Ollama returns null.
    for (const provider of PROVIDER_GUIDE_PROVIDERS) {
      const url = getVerifiedGuideBaseUrl(provider.id);
      if (provider.browserDirect === 'yes') {
        assert.ok(url && url.startsWith('https://'), `Expected HTTPS baseUrl for ${provider.id}`);
      } else {
        assert.equal(url, null, `Non-browser-direct provider ${provider.id} must not pre-fill a baseUrl`);
      }
    }
  });
});

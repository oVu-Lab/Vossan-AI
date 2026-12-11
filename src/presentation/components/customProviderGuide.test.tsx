import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getEligibleGuideProviders,
  getProviderPricingBadgeLabel,
  getVerifiedGuideBaseUrl,
  PROVIDER_GUIDE_DISCLAIMER,
  PROVIDER_GUIDE_LAST_VERIFIED,
  PROVIDER_GUIDE_NOT_AI_BANNER,
  PROVIDER_GUIDE_PROVIDERS,
} from '../../domain/providerGuideData';
import {
  buildTeenFreeResultsMessage,
  PROVIDER_GUIDE_NODES,
  type ProviderGuideNodeId,
} from '../content/providerGuideScript';
import { CustomProviderGuideModal, NATIVE_GEMINI_SELECTION } from './CustomProviderGuideModal';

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
      assert.equal(html.includes(PROVIDER_GUIDE_NOT_AI_BANNER), false, 'Scripted-guide notice banner should be removed');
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
    assert.equal(teenFree.length, 0, 'No verified 13+ provider currently has an ongoing free API tier with browser-direct CORS as of Dec 2026');

    const teenAll = getEligibleGuideProviders('13_17', false);
    assert.ok(teenAll.some((p) => p.id === 'cerebras'));
    assert.ok(teenAll.some((p) => p.id === 'fireworks'));
    assert.ok(teenAll.some((p) => p.id === 'mistral'));
    assert.ok(teenAll.some((p) => p.id === 'huggingface'));
    assert.ok(teenAll.some((p) => p.id === 'openai'));
    assert.ok(teenAll.some((p) => p.id === 'together'));
    assert.ok(teenAll.some((p) => p.id === 'deepseek'));
    assert.equal(teenAll.some((p) => p.id === 'openrouter'), false, '18+ OpenRouter must be hidden for 13–17');
    assert.equal(teenAll.some((p) => p.id === 'groq'), false, '18+ Groq must be hidden for 13–17');
    assert.equal(teenAll.some((p) => p.id === 'cohere'), false, '18+ Cohere must be hidden for 13–17');
    assert.equal(teenAll.some((p) => p.id === 'sambanova'), false, 'Non-CORS SambaNova must be hidden');
    assert.equal(teenAll.some((p) => p.id === 'nvidia_nim'), false, '18+/non-CORS NVIDIA NIM must be hidden');
    assert.equal(teenAll.some((p) => p.id === 'cloudflare_workers_ai'), false, '18+/non-CORS Cloudflare Workers AI must be hidden');

    const adultFree = getEligibleGuideProviders('18_plus', true);
    assert.equal(adultFree[0]?.id, 'gemini', 'Google Gemini must be the first 18+ ongoing free-tier option');
    assert.ok(adultFree.some((p) => p.id === 'openrouter'));
    assert.ok(adultFree.some((p) => p.id === 'groq'));
    assert.ok(adultFree.some((p) => p.id === 'cohere'));
    assert.equal(teenAll.some((p) => p.id === 'gemini'), false, '18+ Gemini must be hidden for 13–17');
    assert.equal(adultFree.some((p) => p.id === 'cerebras'), false, 'One-time starter credits must not appear in ongoing free tier');
    assert.equal(adultFree.some((p) => p.id === 'fireworks'), false, 'One-time starter credits must not appear in ongoing free tier');

    const fallbackText = PROVIDER_GUIDE_NODES.results_teen_free.message;
    assert.match(fallbackText, /none of the verified 13\+ OpenAI-compatible providers/i);
    assert.match(fallbackText, /parent or legal guardian/i);
    assert.match(fallbackText, /December 2026/);

    // Verify fallback switches off automatically if a 13+ ongoing free provider becomes eligible
    const nonEmptyMessage = buildTeenFreeResultsMessage([adultFree[0]]);
    assert.doesNotMatch(nonEmptyMessage, /none of the verified 13\+/i);

    // Verified baseUrls: browser-direct providers return HTTPS baseUrl; non-CORS/local return null.
    for (const provider of PROVIDER_GUIDE_PROVIDERS) {
      const url = getVerifiedGuideBaseUrl(provider.id);
      if (provider.id === 'gemini') {
        assert.equal(url, null, 'Native Gemini uses built-in Gemini integration rather than a custom baseUrl');
      } else if (provider.browserDirect === 'yes') {
        assert.ok(url && url.startsWith('https://'), `Expected HTTPS baseUrl for ${provider.id}`);
      } else {
        assert.equal(url, null, `Non-browser-direct provider ${provider.id} must not pre-fill a baseUrl`);
      }
    }
  });

  it('4. Labels one-time starter credits accurately and includes parent-permission and China data-storage notices', () => {
    const cerebras = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === 'cerebras')!;
    const fireworks = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === 'fireworks')!;
    const together = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === 'together')!;
    const deepseek = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === 'deepseek')!;
    const cohere = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === 'cohere')!;

    assert.equal(cerebras.hasFreeTier, false);
    assert.equal(getProviderPricingBadgeLabel(cerebras.pricingTier), 'Free starter credits, then paid');
    assert.match(cerebras.freeNote, /Free starter credits, then paid/i);

    assert.equal(fireworks.hasFreeTier, false);
    assert.equal(getProviderPricingBadgeLabel(fireworks.pricingTier), 'Free starter credits, then paid');
    assert.match(fireworks.freeNote, /Free starter credits, then paid/i);
    assert.match(fireworks.ageNote, /parent or legal guardian/i);

    assert.match(together.ageNote, /parent or guardian/i);
    assert.match(deepseek.ageNote, /legal guardian/i);
    assert.match(deepseek.dataRegionNote ?? '', /China/i);

    assert.equal(cohere.ageGroup, '18_plus');
    assert.equal(cohere.hasFreeTier, true);
    assert.equal(cohere.browserDirect, 'yes');
  });

  it('5. Exposes explicit native Gemini selection sentinel for 18+ eligible accounts without breaking DSM null baseUrl', () => {
    assert.equal(NATIVE_GEMINI_SELECTION, 'native:gemini');
    const gemini = PROVIDER_GUIDE_PROVIDERS.find((p) => p.id === 'gemini');
    assert.ok(gemini, 'Gemini guide entry must exist');
    assert.equal(gemini.browserDirect, 'yes');
    assert.equal(gemini.baseUrl, '');
  });
});

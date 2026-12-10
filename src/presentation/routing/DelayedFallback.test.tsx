import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DelayedFallback } from './DelayedFallback';

test('DelayedFallback renders nothing on initial paint when delayMs > 0', () => {
  const html = renderToStaticMarkup(
    <DelayedFallback delayMs={200}>
      <div data-testid="delayed-loader">Loading…</div>
    </DelayedFallback>,
  );
  assert.equal(html, '');
});

test('DelayedFallback renders children immediately when delayMs <= 0', () => {
  const html = renderToStaticMarkup(
    <DelayedFallback delayMs={0}>
      <div data-testid="delayed-loader">Loading…</div>
    </DelayedFallback>,
  );
  assert.match(html, /delayed-loader/);
  assert.match(html, /Loading…/);
});

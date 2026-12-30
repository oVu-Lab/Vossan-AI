import assert from 'node:assert/strict';
import test from 'node:test';
import { strongestPulse } from './pulse';

test('lazy FX retain the strongest event together with its own source', () => {
  const a = { isConnected: true } as HTMLElement;
  const b = { isConnected: true } as HTMLElement;
  const hit = strongestPulse(undefined, [3, a]);
  assert.deepEqual(strongestPulse(hit, [1, b]), [3, a]);
  assert.equal(strongestPulse(hit, [1, b])[1], a);
  const win = strongestPulse(hit, [4, b]);
  assert.equal(strongestPulse(win, [3, a])[1], b);
  assert.equal(strongestPulse(win, [4, a])[1], a);
  assert.equal(strongestPulse([4, { isConnected: false } as HTMLElement], [1, b])[1], b);
});

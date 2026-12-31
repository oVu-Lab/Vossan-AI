import assert from 'node:assert/strict';
import test from 'node:test';
import { drawFocusGauge } from './focusLegacyCanvas';
import { drawPlannerPrismScene } from './plannerLegacyCanvas';

test('focus stays cold through 21% and the final cursor cannot escape the track', () => {
  for (const remaining of [1, .21, .2, .01, 0]) {
    const signal = remaining <= .2 ? '#ff8b50' : '#50eaff';
    const ctx = {
      fillStyle: '', strokeStyle: '',
      clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() { assert.ok(this.strokeStyle === signal || this.strokeStyle === '#3a475a'); },
      fillRect(x: number) { assert.ok(x >= 23); assert.equal(this.fillStyle, signal); },
    };
    drawFocusGauge(ctx as unknown as CanvasRenderingContext2D, 320, 160, 0, 0, true, remaining, true);
  }
});

test('new fourth and fifth fins draw finite vertices before the tween starts', () => {
  let faces = 0;
  const finite = (...values: number[]) => assert.ok(values.every(Number.isFinite));
  const ctx = {
    clearRect() {}, save() {}, restore() {}, setLineDash() {}, beginPath() {}, closePath() {},
    stroke() {}, fill() {}, fillText() {}, moveTo: finite, lineTo: finite,
    createLinearGradient(...coords: number[]) {
      finite(...coords);
      faces++;
      return { addColorStop() {} };
    },
  };
  const tasks = Array.from({ length: 5 }, (_,i) => ({ id: String(i), title: 'Task', block: '25m', slot: '09:00', loadPct: 20, done: false }));
  drawPlannerPrismScene(ctx as unknown as CanvasRenderingContext2D, 320, 240, tasks, [1,0,0], [], false);
  assert.equal(faces, 5);
});

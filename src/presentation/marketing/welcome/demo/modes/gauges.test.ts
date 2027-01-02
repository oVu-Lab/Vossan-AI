import assert from 'node:assert/strict';
import test from 'node:test';
import { drawFocusGauge } from './focusLegacyCanvas';
import { drawPlannerPrismScene } from './plannerLegacyCanvas';

import { drawHabitsCrystalMatrix } from './habitsLegacyCanvas';

function recording() {
  const arcs: number[][] = [];
  const strokes: string[] = [];
  let gradients = 0;
  const finite = (...values: number[]) => assert.ok(values.every(Number.isFinite));
  const gradient = (...coords: number[]) => {
    finite(...coords);
    gradients++;
    return { addColorStop() {} };
  };
  const ctx = {
    strokeStyle: '', fillStyle: '',
    clearRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {}, fillRect: finite,
    stroke() { strokes.push(this.strokeStyle); }, fill() {}, moveTo: finite, lineTo: finite,
    translate: finite, createLinearGradient: gradient, createRadialGradient: gradient,
    arc(...args: number[]) { finite(...args); arcs.push(args); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs, strokes, gradients: () => gradients };
}

test('the last fifth turns hot and the cursor stays on the focus ring', () => {
  for (const remaining of [1, .21, .2, .01, 0]) {
    const log = recording();
    drawFocusGauge(log.ctx, 320, 160, 0, 0, true, remaining, true);
    const [x, y] = log.arcs.at(-1)!;
    assert.ok(Math.abs(Math.hypot(x, y) - log.arcs[0][2]) < .001);
    assert.equal(log.strokes.at(-1), remaining <= .2 ? '#ffb766' : '#64edff');
  }
});

test('each objective gets a sector even before its tween starts', () => {
  const log = recording();
  const tasks = Array.from({ length: 5 }, (_,i) => ({ id: String(i), title: 'Task', block: '25m', slot: '09:00', loadPct: 20, done: false }));
  drawPlannerPrismScene(log.ctx, 320, 240, tasks, [1,0,0], [], false);
  assert.equal(log.gradients(), 6);
  assert.equal(log.arcs.filter(a => a[2] === 6).length, 4);
});

test('checking in expands only the last of 35 days and its ring', () => {
  const days = [2, 3].map(heat => {
    const log = recording();
    drawHabitsCrystalMatrix(log.ctx, 350, 250, heat * 10, heat, true);
    return log.arcs.filter(a => a[3] === 0);
  });
  assert.equal(days[0].length, 36);
  assert.deepEqual(days[0].slice(0, 34), days[1].slice(0, 34));
  for (const i of [34, 35]) assert.ok(days[1][i][2] > days[0][i][2]);
});

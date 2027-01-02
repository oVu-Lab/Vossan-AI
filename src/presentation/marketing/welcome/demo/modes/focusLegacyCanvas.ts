const turn = 2 * Math.PI;

export function drawFocusGauge(
  ctx: CanvasRenderingContext2D, w: number, h: number, beat: number, elapsed: number,
  running: boolean, remaining: number, dark: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const r = Math.min(w, h) * .39;
  const hot = remaining <= .2;
  const signal = hot ? (dark ? '#ffb766' : '#ac4100') : (dark ? '#64edff' : '#0046ce');
  const pulse = Math.sin(Math.PI * beat);
  const energy = running ? 1 - remaining : 0;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  const field = ctx.createRadialGradient(0, 0, r * .65, 0, 0, r * 1.28);
  field.addColorStop(0, 'transparent');
  field.addColorStop(.57, signal + (dark ? '38' : '20'));
  field.addColorStop(1, 'transparent');
  ctx.fillStyle = field;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = signal;
  // Two interleaved lobes contract towards the countdown as the deadline approaches.
  for (let i = 0; i < 32; i++) {
    const u = i / 31;
    ctx.beginPath();
    for (let k = 0; k <= 180; k++) {
      const a = turn * k / 180;
      const phase = a * 2 + u * 4 + elapsed * (.55 + energy);
      const wave = Math.cos(phase) * (.158 - energy * .1);
      const radius = r * (.99 + wave + .09 * u - .09 * pulse + .035 * Math.sin(phase * 3));
      ctx.lineTo(radius * Math.cos(a), radius * Math.sin(a));
    }
    ctx.closePath();
    ctx.globalAlpha = (.1 + .38 * u * u) * (.65 + .35 * energy);
    ctx.lineWidth = .85;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const angle = turn * (.75 + 1 - remaining);
  const track = .84 * r;
  ctx.beginPath();
  ctx.arc(0, 0, track, 0, turn);
  ctx.strokeStyle = dark ? '#7189aa' : '#7385a1';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, track, angle, 1.75 * turn);
  ctx.strokeStyle = signal;
  ctx.lineWidth = 3 + pulse * 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(Math.cos(angle) * track, Math.sin(angle) * track, 5 + pulse * 3, 0, turn);
  ctx.fillStyle = signal;
  ctx.fill();
  ctx.restore();
}

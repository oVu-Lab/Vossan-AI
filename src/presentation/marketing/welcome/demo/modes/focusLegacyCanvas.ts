import {
  buildBeveledPrism,
  clampByte,
  projectPoint,
  rotatePoint,
  shadeObsidianFace,
  type DrawablePoly,
  type Face3D,
  type Vec3,
} from '../legacyCanvasMath';

export function drawFocus3DChamber(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  split: number, // 0 = standby (20.5% / 79.5%), 1 = overdrive open (9% / 91%)
  tSec: number,
  running: boolean,
  remainingRatio: number,
  isDark: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  const railTopY = 12;
  const railBotY = h - 12;
  const horizonH = 44;
  const horizonTopY = railBotY - horizonH - 4;
  const padX = 10;
  const innerFrac = 0.205 - split * 0.115;

  // 1. Volumetric chamber depth halo + ember-orange overdrive rim bleed & scanlines
  if (split > 0.02) {
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 12, w * 0.5, h * 0.42, Math.max(w * 0.48, 165));
    glow.addColorStop(0, isDark ? `rgba(29, 107, 255, ${(0.30 * split).toFixed(3)})` : `rgba(15, 82, 232, ${(0.16 * split).toFixed(3)})`);
    glow.addColorStop(0.48, isDark ? `rgba(56, 189, 248, ${(0.12 * split).toFixed(3)})` : `rgba(56, 189, 248, ${(0.06 * split).toFixed(3)})`);
    glow.addColorStop(0.76, isDark ? `rgba(255, 110, 42, ${(0.09 * split).toFixed(3)})` : `rgba(234, 88, 12, ${(0.04 * split).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Subtle horizontal optical scanlines inside the open chamber (zero occlusion of 25:00)
    ctx.save();
    ctx.strokeStyle = isDark ? `rgba(56, 189, 248, ${(0.055 * split).toFixed(3)})` : `rgba(15, 82, 232, ${(0.045 * split).toFixed(3)})`;
    ctx.lineWidth = 1;
    for (let sy = railTopY + 14; sy < horizonTopY - 6; sy += 8) {
      ctx.beginPath();
      ctx.moveTo(w * (innerFrac + 0.03), sy);
      ctx.lineTo(w * (1 - innerFrac - 0.03), sy);
      ctx.stroke();
    }
    // Warm ember-orange volumetric bounce washing from the overdrive slits onto chamber edges
    for (const side of [-1, 1] as const) {
      const gx = side === -1 ? w * innerFrac : w * (1 - innerFrac);
      const em = ctx.createRadialGradient(gx, h * 0.45, 2, gx, h * 0.45, w * 0.20);
      em.addColorStop(0, `rgba(255, 118, 46, ${(0.26 * split).toFixed(3)})`);
      em.addColorStop(0.55, `rgba(255, 90, 31, ${(0.08 * split).toFixed(3)})`);
      em.addColorStop(1, 'rgba(255, 90, 31, 0)');
      ctx.fillStyle = em;
      ctx.fillRect(0, railTopY, w, horizonTopY - railTopY);
    }
    ctx.restore();
  }
  // (Original halo replaced above)

  // 2. Top & Bottom 3D-Lit CNC Guide Rails (mathematically flush with jaws: 0px gap!)
  const drawRail = (ry: number, isTop: boolean) => {
    const railH = 7;
    const y0 = ry - railH * 0.5;
    const grad = ctx.createLinearGradient(padX, y0, padX, y0 + railH);
    if (isDark) {
      grad.addColorStop(0, '#27364F');
      grad.addColorStop(0.35, '#0B0F17');
      grad.addColorStop(1, '#030407');
    } else {
      grad.addColorStop(0, '#334155');
      grad.addColorStop(0.45, '#0F172A');
      grad.addColorStop(1, '#06080D');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(padX, y0, w - padX * 2, railH);

    ctx.fillStyle = isDark ? 'rgba(244, 250, 255, 0.42)' : 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(padX, y0, w - padX * 2, 1);

    const step = 14;
    ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.36)' : 'rgba(56, 189, 248, 0.48)';
    ctx.lineWidth = 0.85;
    for (let x = padX + 12; x < w - padX - 12; x += step) {
      const major = Math.round((x - padX) / step) % 4 === 0;
      ctx.beginPath();
      ctx.moveTo(x, isTop ? y0 + railH : y0);
      ctx.lineTo(x, isTop ? y0 + railH - (major ? 5 : 3) : y0 + (major ? 5 : 3));
      ctx.stroke();
    }

    const ledColor = split > 0.35 ? '#FF5A1F' : '#38BDF8';
    ctx.fillStyle = ledColor;
    ctx.fillRect(padX + 2, y0 + 2, 7, 3);
    ctx.fillRect(w - padX - 9, y0 + 2, 7, 3);
  };
  drawRail(railTopY, true);
  drawRail(railBotY, false);

  // 3. Lower 44px Chromatic-Split Caustic Horizon clamped cleanly INSIDE the jaw aperture
  const horPadX = Math.max(20, w * innerFrac + 8);
  const span = Math.max(80, w - horPadX * 2);
  const midY = horizonTopY + horizonH * 0.44;
  const tickCount = 28;
  for (let i = 0; i <= tickCount; i += 1) {
    const frac = i / tickCount;
    const x = horPadX + frac * span;
    const major = i % 7 === 0;
    const lit = frac <= remainingRatio;
    ctx.strokeStyle = lit
      ? isDark
        ? 'rgba(56, 189, 248, 0.78)'
        : 'rgba(15, 82, 232, 0.78)'
      : isDark
        ? 'rgba(244, 250, 255, 0.14)'
        : 'rgba(6, 8, 13, 0.18)';
    ctx.lineWidth = major ? 1.25 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x, horizonTopY + horizonH - 2);
    ctx.lineTo(x, horizonTopY + horizonH - (major ? 9 : 5));
    ctx.stroke();
  }

  ctx.strokeStyle = isDark ? 'rgba(244, 250, 255, 0.14)' : 'rgba(6, 8, 13, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(horPadX, midY);
  ctx.lineTo(horPadX + span, midY);
  ctx.stroke();

  const activeSpan = span * Math.max(0.02, Math.min(1, remainingRatio));
  const steps = 68;
  ctx.save();
  ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';
  const hGrad = ctx.createLinearGradient(horPadX, midY, horPadX + activeSpan, midY);
  hGrad.addColorStop(0, isDark ? '#1D6BFF' : '#0F52E8');
  hGrad.addColorStop(0.65, isDark ? '#38BDF8' : '#0284C7');
  hGrad.addColorStop(1, isDark ? '#F4FAFF' : '#06080D');

  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const x = horPadX + frac * activeSpan;
    const env = Math.sin(frac * Math.PI);
    const wave = running
      ? (Math.cos(frac * 24 + tSec * 9.2) * 4.0 + Math.sin(frac * 43 - tSec * 13.0) * 1.8) * env
      : Math.cos(frac * 14) * 1.1 * env;
    const y = midY + 2 + wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.54)' : 'rgba(2, 132, 199, 0.38)';
  ctx.lineWidth = running ? 1.6 : 1.0;
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const frac = i / steps;
    const x = horPadX + frac * activeSpan;
    const env = Math.sin(frac * Math.PI);
    const wave = running
      ? (Math.sin(frac * 18 - tSec * 7.8) * 5.6 + Math.sin(frac * 37 + tSec * 11.4) * 2.2) * env
      : Math.sin(frac * 10) * 1.2 * env;
    const y = midY + wave;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? 'rgba(29, 107, 255, 0.54)' : 'rgba(15, 82, 232, 0.28)';
  ctx.lineWidth = running ? 7.0 : 3.4;
  ctx.stroke();
  ctx.strokeStyle = hGrad;
  ctx.lineWidth = running ? 2.1 : 1.4;
  ctx.stroke();

  const tipX = horPadX + activeSpan;
  ctx.fillStyle = running ? '#FF5A1F' : isDark ? '#F4FAFF' : '#0F52E8';
  ctx.fillRect(tipX - 1.5, midY - 6, 3, 12);
  ctx.restore();

  // 4. Left & Right True 3D Faceted Obsidian Armor Jaws riding flush on top/bottom CNC rails
  const jawTopY = railTopY + 3.5;
  const jawBotY = railBotY - 3.5;
  const jawH = jawBotY - jawTopY;

  const drawArmorJaw = (side: -1 | 1) => {
    const innerX = side === -1 ? w * innerFrac : w * (1 - innerFrac);
    const jawW = Math.min(54, Math.max(30, w * 0.105));
    const outerX = innerX + side * jawW;
    const bevelX = innerX + side * 12;
    const chamY = Math.min(24, jawH * 0.13);

    const shoeX = side === -1 ? outerX + 2 : innerX + 6;
    const shoeW = Math.max(18, jawW - 10);
    ctx.fillStyle = split > 0.35 ? '#38BDF8' : '#1D6BFF';
    ctx.fillRect(shoeX, railTopY - 2, shoeW, 5.5);
    ctx.fillRect(shoeX, railBotY - 3.5, shoeW, 5.5);

    ctx.save();
    ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(6, 8, 13, 0.20)';
    ctx.beginPath();
    ctx.moveTo(outerX, jawTopY + 4);
    ctx.lineTo(bevelX - side * 5, jawTopY + 4);
    ctx.lineTo(innerX - side * 7, jawTopY + chamY + 4);
    ctx.lineTo(innerX - side * 7, jawBotY - chamY + 4);
    ctx.lineTo(bevelX - side * 5, jawBotY + 4);
    ctx.lineTo(outerX, jawBotY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const bodyGrad = ctx.createLinearGradient(outerX, jawTopY, innerX, jawBotY);
    if (isDark) {
      bodyGrad.addColorStop(0, '#182234');
      bodyGrad.addColorStop(0.42, '#0A0E16');
      bodyGrad.addColorStop(1, '#030407');
    } else {
      bodyGrad.addColorStop(0, '#1E293B');
      bodyGrad.addColorStop(0.48, '#0B101A');
      bodyGrad.addColorStop(1, '#05070C');
    }

    ctx.beginPath();
    ctx.moveTo(outerX, jawTopY);
    ctx.lineTo(bevelX, jawTopY);
    ctx.lineTo(innerX, jawTopY + chamY);
    ctx.lineTo(innerX, jawBotY - chamY);
    ctx.lineTo(bevelX, jawBotY);
    ctx.lineTo(outerX, jawBotY);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    const facetGrad = ctx.createLinearGradient(bevelX, jawTopY, innerX, jawBotY);
    facetGrad.addColorStop(0, 'rgba(244, 250, 255, 0.42)');
    facetGrad.addColorStop(0.32, 'rgba(56, 189, 248, 0.26)');
    facetGrad.addColorStop(0.7, 'rgba(29, 107, 255, 0.14)');
    facetGrad.addColorStop(1, 'rgba(3, 4, 7, 0.55)');

    ctx.beginPath();
    ctx.moveTo(bevelX, jawTopY);
    ctx.lineTo(innerX, jawTopY + chamY);
    ctx.lineTo(innerX, jawBotY - chamY);
    ctx.lineTo(bevelX, jawBotY);
    ctx.lineTo(bevelX + side * 4, jawBotY - chamY * 0.7);
    ctx.lineTo(bevelX + side * 4, jawTopY + chamY * 0.7);
    ctx.closePath();
    ctx.fillStyle = facetGrad;
    ctx.fill();

    const rimGrad = ctx.createLinearGradient(0, jawTopY, 0, jawBotY);
    rimGrad.addColorStop(0, '#F4FAFF');
    rimGrad.addColorStop(0.45, '#38BDF8');
    rimGrad.addColorStop(1, 'rgba(29, 107, 255, 0.52)');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(outerX, jawTopY);
    ctx.lineTo(bevelX, jawTopY);
    ctx.lineTo(innerX, jawTopY + chamY);
    ctx.lineTo(innerX, jawBotY - chamY);
    ctx.lineTo(bevelX, jawBotY);
    ctx.lineTo(outerX, jawBotY);
    ctx.stroke();

    const ventX = side === -1 ? outerX + 6 : innerX + 14;
    const ventW = Math.max(8, jawW * 0.32);
    const ventYs = [jawTopY + jawH * 0.22, jawTopY + jawH * 0.28, jawTopY + jawH * 0.70, jawTopY + jawH * 0.76];
    for (const vy of ventYs) {
      ctx.fillStyle = '#020306';
      ctx.fillRect(ventX, vy, ventW, 3.5);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.fillRect(ventX, vy + 3.5, ventW, 0.8);
    }

    const hydX = side === -1 ? innerX - 6.5 : innerX + 3.0;
    const hydY = jawTopY + jawH * 0.34;
    const hydH = jawH * 0.32;
    ctx.save();
    ctx.fillStyle = split > 0.35 ? '#FF5A1F' : '#1D6BFF';
    ctx.shadowColor = split > 0.35 ? 'rgba(255, 90, 31, 0.75)' : 'rgba(56, 189, 248, 0.65)';
    ctx.shadowBlur = 8;
    ctx.fillRect(hydX, hydY, 3.5, hydH);
    ctx.restore();
  };

  drawArmorJaw(-1);
  drawArmorJaw(1);
}

/* ========================================================================== */
/* Tab 3 Canvas: 35-Pillar True 3D Extruded Cut-Obsidian Crystal Matrix       */
/* ========================================================================== */

/** The same cover box and anchor as .wx-hero::before, in viewport CSS pixels. */
export function bladeFrame({ left, top, width, height }: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  const small = width <= 760;
  const band = small ? height * .365 : height;
  const scale = Math.max(width / 1440, band / 836);
  const w = 1440 * scale;
  const h = 836 * scale;
  const x = left + (width - w) * (small ? .9 : .12);
  const y = top + (small ? height * .28 : 0) + (band - h) * .701;
  const apexX = x + 1.046 * h;
  const apexY = y + .701 * h;
  return {
    art: [x, y, w, h] as const,
    apex: [apexX, apexY] as const,
    radius: Math.min(32, Math.max(12, .032 * h)),
  };
}

export function dampedShakeOffset(
  elapsedSinceHitMs: number,
  amplitudePx: number,
  opts?: { mobile?: boolean; reduced?: boolean; lite?: boolean },
): number {
  if (opts?.reduced || opts?.lite || elapsedSinceHitMs < 0 || elapsedSinceHitMs >= 128) return 0;
  const d = elapsedSinceHitMs / 1000;
  const scale = opts?.mobile ? 0.5 : 1;
  return scale * amplitudePx * Math.exp(-32 * d) * Math.sin(2 * Math.PI * 13 * d);
}

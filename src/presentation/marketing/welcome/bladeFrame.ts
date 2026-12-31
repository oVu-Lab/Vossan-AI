/** Shared by the command tracer, the WebGL field and the vector junction. */
export function bladeFrame({ left, top, width, height }: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return {
    art: [left, top, width, height] as const,
    apex: [left + width * .68, top + height * .5] as const,
    radius: Math.max(12, Math.min(width * .085, height * .23)),
  };
}

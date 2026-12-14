export interface Box { left: number; top: number; width: number; height: number }

/** 吹き出しの置き場所。下に収まれば下、はみ出すなら上。横は画面内へ寄せる（アンカーとは重ねない） */
export function placeBubble(anchor: Box, size: { width: number; height: number }, vp: { width: number; height: number }, gap = 4): { left: number; top: number; side: 'below' | 'above' } {
  const below = anchor.top + anchor.height + gap;
  const fitsBelow = below + size.height <= vp.height;
  const above = anchor.top - gap - size.height;
  const side = fitsBelow || above < 0 ? 'below' : 'above';
  const top = side === 'below' ? below : above;
  const left = Math.max(0, Math.min(anchor.left, vp.width - size.width));
  return { left, top, side };
}

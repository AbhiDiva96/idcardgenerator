/** The only two card sizes. Width and height always follow from the orientation. */
export function cardSizeMm(orientation: 'PORTRAIT' | 'LANDSCAPE'): { widthMm: number; heightMm: number } {
  return orientation === 'PORTRAIT' ? { widthMm: 57, heightMm: 87 } : { widthMm: 87, heightMm: 57 };
}

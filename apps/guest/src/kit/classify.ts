export type LayoutKind = 'phone' | 'tabletPortrait' | 'tabletLandscape';

const TABLET_MIN = 600;
const UPRIGHT_MIN_WIDTH = 744;
const SIDE_MIN_WIDTH = 964;

/** By the shorter side, so a phone on its side is still a phone. */
export function classifyLayout({ width, height }: { width: number; height: number }): LayoutKind {
  if (!(Math.min(width, height) >= TABLET_MIN) || width < UPRIGHT_MIN_WIDTH) return 'phone';

  return width < height || width < SIDE_MIN_WIDTH ? 'tabletPortrait' : 'tabletLandscape';
}

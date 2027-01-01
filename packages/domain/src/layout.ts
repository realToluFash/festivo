/** By the shorter side and the orientation, never width alone: a phone on its side is wider than a tablet upright. */
export type LayoutKind = 'phone' | 'tabletPortrait' | 'tabletLandscape';

export interface WindowSize {
  width: number;
  height: number;
}

export const TABLET_MIN_DIMENSION = 600;

// Width only ever steps a window down. 744 was the Settings list (320) beside a section; upright the list now opens alone, and the number is kept as it is for now.
export const UPRIGHT_MIN_WIDTH = 744;

export const SIDE_MIN_WIDTH = 964;

export function classifyLayout({ width, height }: WindowSize): LayoutKind {
  // A window measured before layout has no size yet, and the phone's layout fits anywhere.
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'phone';
  }

  if (Math.min(width, height) < TABLET_MIN_DIMENSION || width < UPRIGHT_MIN_WIDTH) {
    return 'phone';
  }

  return width < height || width < SIDE_MIN_WIDTH ? 'tabletPortrait' : 'tabletLandscape';
}

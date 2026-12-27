/** sc-141232: the logo as Google's asset draws it. */
export const GOOGLE_MAPS_LOGO_VIEW = { width: 98, height: 18 } as const;

export const GOOGLE_MAPS_LOGO_HEIGHT = 18;

export const GOOGLE_MAPS_NAME = 'Google Maps';

export function logoWidth(height: number): number {
  return Math.round((height * GOOGLE_MAPS_LOGO_VIEW.width) / GOOGLE_MAPS_LOGO_VIEW.height);
}

export function heightAllowed(height: number): boolean {
  return height >= 16 && height <= 19;
}

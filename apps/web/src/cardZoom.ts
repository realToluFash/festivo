export const ZOOM_STEPS = [1, 1.5, 2, 3, 4] as const;
export const ZOOM_MOST = 4;

export function zoomedIn(zoom: number): number {
  return ZOOM_STEPS.find((step) => step > zoom + 0.01) ?? ZOOM_MOST;
}

export function zoomedOut(zoom: number): number {
  return ZOOM_STEPS.filter((step) => step < zoom - 0.01).at(-1) ?? 1;
}

export function pinched(from: number, spread: number): number {
  return Math.min(ZOOM_MOST, Math.max(1, from * spread));
}

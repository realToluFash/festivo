export function heldOffset(offset: number, was: number, now: number): number {
  return Math.max(0, offset + now - was);
}

export function viewportFloor(
  viewport: number | undefined,
  band: number,
  bandVisible?: boolean,
): number | undefined {
  const bandMeasured = band > 0;
  // The viewport can report a band transition before the slot reports its new height.
  if (bandVisible != null && bandVisible !== bandMeasured) return undefined;
  return viewport == null ? undefined : viewport + band;
}

export interface ViewportClamp {
  offset: number;
  growth: number;
}

export function heldAcross(
  offset: number,
  heights: Map<string, number>,
  slot: string,
  height: number,
  clamp?: ViewportClamp | null,
): number {
  const before = heights.get(slot);
  heights.set(slot, height);

  if (before == null || before === height) return offset;
  const from =
    slot === 'band' && clamp != null && Math.abs(clamp.growth - (before - height)) < 1
      ? clamp.offset
      : offset;

  return heldOffset(from, before, height);
}

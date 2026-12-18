export function heldOffset(offset: number, was: number, now: number): number {
  return Math.max(0, offset + now - was);
}

export function heldAcross(
  offset: number,
  heights: Map<string, number>,
  slot: string,
  height: number,
): number {
  const before = heights.get(slot);
  heights.set(slot, height);

  return before == null || before === height ? offset : heldOffset(offset, before, height);
}

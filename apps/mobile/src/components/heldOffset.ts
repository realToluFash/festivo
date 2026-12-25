import type { LayoutKind } from '../layout/useLayout.ts';

export function anchorsUnderBand(os: string, layout: LayoutKind, opted: boolean): boolean {
  return opted && os === 'android' && (layout === 'phone' || layout === 'tabletLandscape');
}

export function demoAnchorsUnderBand(os: string, layout: LayoutKind, opted: boolean): boolean {
  return anchorsUnderBand(os, layout, opted) || (opted && os === 'ios' && layout === 'phone');
}

export function heldOffset(offset: number, was: number, now: number): number {
  return Math.max(0, offset + now - was);
}

export function endKept(offset: number, content: number, was: number, now: number): number | null {
  if (now >= was || content <= now || offset < content - was - 1) return null;
  return content - now;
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

export interface BandTopHold {
  controlsEnd: number | null;
  skippedHeight: number;
}

export function heldAcross(
  offset: number,
  heights: Map<string, number>,
  slot: string,
  height: number,
  clamp?: ViewportClamp | null,
  bandTop?: Readonly<BandTopHold>,
): { y: number; skippedHeight: number } {
  const before = heights.get(slot);
  heights.set(slot, height);
  const skippedHeight = bandTop?.skippedHeight ?? 0;

  if (before == null || before === height) return { y: offset, skippedHeight };
  // A list still at its top shows what lands above its rows rather than scrolling past it.
  if (slot !== 'band' && offset <= 0) return { y: offset, skippedHeight };
  const from =
    slot === 'band' && clamp != null && Math.abs(clamp.growth - (before - height)) < 1
      ? clamp.offset
      : offset;

  if (slot !== 'band' || bandTop == null) {
    return { y: heldOffset(from, before, height), skippedHeight };
  }

  const nextSkippedHeight =
    height > before && bandTop.controlsEnd != null && from < bandTop.controlsEnd
      ? skippedHeight + (height - before)
      : Math.min(skippedHeight, height);
  return {
    y: heldOffset(from, before - skippedHeight, height - nextSkippedHeight),
    skippedHeight: nextSkippedHeight,
  };
}

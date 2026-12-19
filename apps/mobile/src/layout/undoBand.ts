import { fitWidest } from './textSize.ts';

/** iOS's sixth step draws text 1.235 times and its seventh 1.353: from the seventh on, the Undo line docks at the foot of its pane (sc-126439). */
export const DOCK_FROM = 1.3;

export const LINE_SIZE = 15;
export const UNTIL_SIZE = 13;
export const TAB_SIZE = 15;

/** From the seventh step, on a phone and a tablet alike, the line leaves the head for its own band at the foot of the pane it acts on; below that step it keeps main's room under the strip. */
export function undoDocks(scale: number): boolean {
  return scale >= DOCK_FROM;
}

/** The band is never taller than half the room between the safe top and the tabs: past it the line's words scroll inside the band, Undo staying in view. */
export function bandTextMax(room: number, undoRow: number, chrome: number): number {
  return Math.max(0, Math.floor(room / 2) - undoRow - chrome);
}

/** The list's foot keeps the tallest band shown since it opened, so a band going never pulls a list scrolled to its end down. */
export function footRoom(kept: number, band: number): number {
  return Math.max(kept, Math.ceil(band));
}

/** A text's size: its chosen size while its widest word fits the room, else the largest at which it does, never under its default size (sc-92315). */
export function wholeSize(
  size: number,
  scale: number,
  widestAtStart: number,
  room: number,
): number {
  const start = size * scale;
  if (room <= 0 || widestAtStart <= 0) return start;

  return fitWidest(size, start, widestAtStart, room);
}

/** One size for every tab's label: the widest label, measured at the chosen size, decides it. */
export function tabLabelSize(scale: number, widestAtStart: number, slot: number): number {
  return wholeSize(TAB_SIZE, scale, widestAtStart, slot);
}

/** A tab's room for its label: the bar's inner width shared by the tabs, less the gaps between them and each tab's own padding. */
export function tabSlot(bar: number, tabs: number, gap: number, pad: number): number {
  if (bar <= 0 || tabs <= 0) return 0;

  return (bar - gap * (tabs - 1)) / tabs - pad * 2;
}

/** A tab's side padding: `pad` while the widest label at its chosen size fits beside it, else none, so the label keeps its size in the room the padding gives up (sc-36034). */
export function tabPad(
  widestAtStart: number,
  bar: number,
  tabs: number,
  gap: number,
  pad: number,
): number {
  return widestAtStart <= tabSlot(bar, tabs, gap, pad) ? pad : 0;
}

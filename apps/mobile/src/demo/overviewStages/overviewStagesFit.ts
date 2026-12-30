import { atAccessibilitySizes, titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

/** What a drag, leaving the page or loading it again leaves of the room kept: nothing, so the room is what is asked then. */
export const NO_ROOM_KEPT = 0;

/** The room under the last card while the page rests: it grows at once with what a message asks and is never taken back, so nothing moves under a finger when a message leaves. */
export function roomKept(kept: number, asked: number): number {
  return Math.max(kept, asked);
}

/** From the first accessibility size on, two things that shared a line each take their own: a status or a button goes under its heading, a button under its row, Undo under its message. */
export function stacks(textScale: number): boolean {
  return atAccessibilitySizes(textScale);
}

const PAGE_KEPT_IN_VIEW = 240;

/** Whether the event's name is held under the bar: only while the page still scrolls in view for 240 points, from the foot of the line as it wrapped to where the fade starts. To the nearest point, as a screen lays each edge on its own pixels. */
export function lineIsHeld(foot: number, fade: number): boolean {
  return Math.round(fade - foot) >= PAGE_KEPT_IN_VIEW;
}

/** A number stays on the line of its unit, so 1 h 12 min parts only between the two, and a time on the line of its "at". */
export function unitsKept(words: string): string {
  return words.replace(/(\d) (h|min)\b/g, '$1\u00a0$2').replace(/\bat (\d)/g, 'at\u00a0$1');
}

export function onOneLine(words: string): string {
  return words.replaceAll(' ', '\u00a0');
}

/** Assistant keeps its word in the bar while everything beside Events fits the bar's width; where it does not, it is its mark alone, before the bell or the menu gives up any room. */
export function assistantKeepsWord({
  bar,
  back,
  word,
  round,
  gap,
}: {
  bar: number;
  back: number;
  word: number;
  round: number;
  gap: number;
}): boolean {
  return back + word + 2 * round + 3 * gap <= bar;
}

export const STATION_ROW = { gap: 10, chevronGap: 6, chevron: 14 } as const;

/** How a phone's station row is laid out so its name breaks only between words: the count and Cover beside the name while its longest word fits there, then the count under the name, then Cover under both. */
export function stationFit({
  row,
  word,
  opens,
  count,
  cover,
}: {
  row: number;
  word: number;
  opens: boolean;
  count: number;
  cover: number;
}): { countUnder: boolean; coverUnder: boolean } {
  const { gap, chevronGap, chevron } = STATION_ROW;
  const name = Math.ceil(word) + (opens ? chevronGap + chevron : 0);
  const besideCover = row - (cover > 0 ? cover + gap : 0);
  const besideBoth = besideCover - (count > 0 ? count + gap : 0);

  return {
    countUnder: name > besideBoth || count > besideCover,
    coverUnder: cover > 0 && Math.max(name, count) > besideCover,
  };
}

export const COUNT_CELL = { left: 10, right: 6, rule: 1 } as const;

export function countsStack({
  card,
  word,
  counts,
}: {
  card: number;
  word: number;
  counts: number;
}): boolean {
  const { left, right, rule } = COUNT_CELL;
  const taken = counts * (left + right) + (counts - 1) * rule;

  return card > 0 && Math.ceil(word) > (card - taken) / counts;
}

export const PAGE_TOP = tokens.spaceSm;
export const COVER_TOP = tokens.spaceXl;
export const COVER_NAME = { size: 24, line: 1.15 } as const;

const NAME_TOP = PAGE_TOP + COVER_TOP;
const NAME_LINE = COVER_NAME.size * COVER_NAME.line;
const NAME_GONE_AT_ACCESSIBILITY = 96;

/** How far up the cover goes before its name takes the line under the bar: from where the name starts to be cut, and once its first line has gone. */
export function nameLeaves(textScale: number): { from: number; after: number } {
  return {
    from: NAME_TOP,
    after: stacks(textScale)
      ? NAME_GONE_AT_ACCESSIBILITY
      : Math.ceil(NAME_TOP + NAME_LINE * textScale),
  };
}

const ACTION_CLEAR = 8;

/** How far the page opens scrolled so that its stage's main action ends clear of the fade over the tab bar: by what it is cut, and no further. Nothing when it is clear already, or when its card's heading would then go under the top of the page, where the line that takes the cover's place counts once the page has scrolled far enough to show it: the two do not fit at one position, and the action is reached by scrolling as any card is. Every edge is read from the same origin with the page unscrolled. */
export function entryScroll({
  bottom,
  heading,
  fade,
  ceiling,
  line,
}: {
  bottom: number;
  heading: number;
  fade: number;
  ceiling: number;
  line: { from: number; after: number; tall: number } | null;
}): number {
  const least = Math.ceil(bottom + ACTION_CLEAR - fade);
  if (least <= 0) return 0;
  const named = line != null && least > line.from;
  const cut = named ? Math.max(least, line.after + 1) : least;
  const top = ceiling + (named ? line.tall : 0);

  return heading - cut >= top ? cut : 0;
}

/** How far the page comes down to bring a row into view: as `entryScroll`, and to the row's start where the whole of it does not fit. */
export function rowScroll(row: Parameters<typeof entryScroll>[0]): number {
  const { bottom, heading, fade, ceiling, line } = row;
  const whole = entryScroll(row);
  if (whole > 0 || bottom + ACTION_CLEAR <= fade) return whole;
  const start = Math.floor(heading - ceiling - (line?.tall ?? 0));
  if (line != null && start <= line.after) return line.from;

  return Math.max(0, start);
}

/** The cover's name is the page's title. From the accessibility sizes on it is 24 on every layout, which the app's table of titles has no step for, so it is drawn as the app's title of 26, its size on an iPad on its side. */
export const NAME_AS_TITLE = 26;

/** The size the cover's name is asked for where the page's own words are grown rather than the device's: from the accessibility sizes on, what makes it that title's size. */
export function coverName(textScale: number): number {
  return stacks(textScale) ? titleSize(NAME_AS_TITLE, textScale) / textScale : COVER_NAME.size;
}

/** From the accessibility sizes on no text on the page draws larger than its name: the size the name drew at or, until it says, the app's step for it. Below those sizes there is no cap. */
export function capUnderName(fontScale: number, drawn?: number): number | null {
  if (!atAccessibilitySizes(fontScale)) return null;

  return drawn ?? titleSize(NAME_AS_TITLE, fontScale);
}

interface Track {
  pad: number;
  gap: number;
}

export const TRACK: Track = { pad: 2, gap: 2 };
export const SWITCH: Track = { pad: 4, gap: 2 };
export const BAR_GAP = 12;

/** Whether so many parts of a track, two unless said, stand side by side with the widest whole in its share. */
export function shareRow({
  track,
  widest,
  of,
  columns = 2,
}: {
  track: number;
  widest: number;
  of: Track;
  columns?: number;
}): boolean {
  return Math.ceil(widest) <= (track - 2 * of.pad - (columns - 1) * of.gap) / columns;
}

/** How many of Who's here's filters share a row on an iPad: all four while the widest is whole in its share of the track, then two, then one. */
export function filterColumns({ track, widest }: { track: number; widest: number }): 4 | 2 | 1 {
  const fits = (columns: number) => shareRow({ track, widest, of: TRACK, columns });

  return fits(4) ? 4 : fits(2) ? 2 : 1;
}

/** Whether the event's name stands beside Staff in Who's here's bar: while its longest word is whole there. */
export function nameBeside({
  across,
  staff,
  words,
}: {
  across: number;
  staff: number;
  words: readonly number[];
}): boolean {
  return Math.ceil(Math.max(0, ...words)) <= across - staff - BAR_GAP;
}

const EDGE = 0.5;

/** Whether the fade at the foot of a page lies over any part of a button, however little: it is then only seen, not pressed. */
export function underFade({ bottom, fade }: { bottom: number; fade: number }): boolean {
  return bottom > fade + EDGE;
}

/** How far a page scrolls for a button to end `room` clear of the fade, and no further. */
export function scrollClear({
  bottom,
  fade,
  room,
}: {
  bottom: number;
  fade: number;
  room: number;
}): number {
  return Math.max(0, Math.ceil(bottom + room - fade));
}

/** The page Who's here takes. From the first accessibility size on an iPad has one pane at a time, however wide its window; below it a narrow window of an iPad keeps the phone's. */
export function whosPage({
  narrow,
  tablet,
  textScale,
}: {
  narrow: boolean;
  tablet: boolean;
  textScale: number;
}): 'phone' | 'pad' | 'onePane' {
  if (stacks(textScale) && (tablet || !narrow)) return 'onePane';

  return narrow ? 'phone' : 'pad';
}

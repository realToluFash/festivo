export interface Span {
  y: number;
  high: number;
}

/** Where a view stands, by its way in from the page, as `to/line/who` is, and at first within what holds it. */
export type Spans = ReadonlyMap<string, Span>;

export const MESSAGE = 'message';
/** The offline band, where the page has it. */
export const BAND = 'band';
export const MESSAGE_CARET = `${MESSAGE}/box/caret`;
const WHO_IT_IS_TO = '/who';
/** When its count is taken again. */
export const RECOUNTS = 'recounts';

export interface Row extends Span {
  parts: readonly Span[];
}

/** Layout is rounded to the screen’s own dots, so less than this is no cut. */
const SLACK = 1;
/** iOS moves a page this little for the whole of a caret to show, and only the blank at the top of a row goes. */
export const NUDGE = 4;

const endOf = ({ y, high }: Span) => y + high;
export const rowOf = (at: string) => at.split('/')[0] ?? at;

export function inPage(places: Spans): Spans {
  const topOf = (way: readonly string[]): number =>
    way.length === 0 ? 0 : (places.get(way.join('/'))?.y ?? 0) + topOf(way.slice(0, -1));

  return new Map([...places].map(([at, { high }]) => [at, { y: topOf(at.split('/')), high }]));
}

export function rowsIn(
  spans: Spans,
  controls: ReadonlySet<string>,
  atWords = false,
): readonly Row[] {
  const isPart = (at: string) =>
    controls.has(at) || (atWords && (at.endsWith(WHO_IT_IS_TO) || at.endsWith(RECOUNTS)));

  return [...spans]
    .filter(([at]) => rowOf(at) === at && at !== MESSAGE)
    .map(([row, span]) => ({
      ...span,
      parts: [...spans].flatMap(([at, part]) => (isPart(at) && rowOf(at) === row ? [part] : [])),
    }))
    .sort((one, other) => one.y - other.y);
}

export function whoIsCut(spans: Spans, y: number, room: number): boolean {
  const who = [...spans].flatMap(([at, span]) => (at.endsWith(WHO_IT_IS_TO) ? [span] : []));
  const top = Math.max(0, y);

  return who.some((one) => top > one.y || (room > 0 && endOf(one) > top + room + SLACK));
}

function linesOf(parts: readonly Span[]): readonly number[] {
  const starts: number[] = [];
  let end = -Infinity;
  for (const part of [...parts].sort((a, b) => a.y - b.y)) {
    if (part.y >= end - SLACK) starts.push(part.y);
    end = Math.max(end, endOf(part));
  }

  return starts;
}

export function wholesOf(rows: readonly Row[], room: number): readonly Span[] {
  return rows.flatMap((row) => {
    if (row.high <= room) return [row];
    const starts = [row.y, ...linesOf(row.parts).slice(1)];

    return starts.map((y, at) => ({ y, high: (starts[at + 1] ?? endOf(row)) - y }));
  });
}

/** The furthest down that shows all of it that can be shown: its start, or its end at the foot of a room it is taller than. */
const heldAt = (one: Span, room: number) => Math.max(one.y, endOf(one) - room);

export function cutByHead(
  wholes: readonly Span[],
  y: number,
  room: number,
  slack = SLACK,
): Span | null {
  return wholes.find((one) => y > heldAt(one, room) + slack && y < endOf(one) - SLACK) ?? null;
}

/** The first that starts in sight and ends under the foot. One the page is at the top of stays: without it nothing would be in sight. */
export function cutByFoot(wholes: readonly Span[], y: number, room: number): Span | null {
  const foot = y + room;

  return (
    wholes.find(
      (one) => one.y > Math.max(0, y) + SLACK && one.y < foot && endOf(one) > foot + SLACK,
    ) ?? null
  );
}

export function isPast(one: Span | undefined, y: number): boolean {
  return one != null && endOf(one) <= y + SLACK;
}

export function isInSight(one: Span, y: number, room: number, slack = SLACK): boolean {
  return y <= one.y + slack && one.y + Math.min(one.high, room) <= y + room + SLACK;
}

/** Some of it is in sight and some is not. */
export function isCut(one: Span, y: number, room: number): boolean {
  return one.y < y + room - SLACK && endOf(one) > y + SLACK && !isInSight(one, y, room, NUDGE);
}

export function within(one: Span, cut: Span): boolean {
  return one.y >= cut.y - SLACK && endOf(one) <= endOf(cut) + SLACK;
}

export function lastInSight(wholes: readonly Span[], y: number, room: number): number | null {
  const last = wholes.findLast((one) => isInSight(one, y, room));

  return last == null ? null : endOf(last);
}

/** Where a page left at `y` comes to rest. The row it cuts comes back, unless that would put `foot`, the end of what is being typed, under the keys; a hand leaves it at the nearer edge. */
export function restAt(
  wholes: readonly Span[],
  { y, room, foot, byHand }: { y: number; room: number; foot: number | null; byHand: boolean },
): number {
  const cut = cutByHead(wholes, y, room, foot == null ? SLACK : NUDGE);
  if (cut == null) return y;
  const back = heldAt(cut, room);
  const on = endOf(cut);
  const typed = foot != null && foot <= y + room + SLACK && foot > back + room;

  return typed || (byHand && on - y < y - back) ? on : back;
}

/** Where a page at rest on a row taller than it has all of the control that its foot cuts there. */
export function atWholeControl(
  wholes: readonly Span[],
  controls: readonly Span[],
  y: number,
  room: number,
): number {
  const tall = wholes.find(
    (one) => one.high > room + SLACK && y >= one.y - SLACK && y < endOf(one) - SLACK,
  );
  const held = tall == null ? [] : controls.filter((one) => within(one, tall));
  const low = cutByFoot(held, y, room);

  return low == null ? y : Math.min(low.y, endOf(low) - room);
}

export function blankUnder(wholes: readonly Span[], content: number, room: number): number {
  const end = content - room;
  const cut = end > SLACK ? cutByHead(wholes, end, room) : null;

  return cut == null ? 0 : endOf(cut) - end;
}

export function showing(
  wholes: readonly Span[],
  one: Span,
  y: number,
  room: number,
): number | null {
  if (isInSight(one, y, room)) return null;
  if (y > one.y || one.high > room) return one.y;

  return wholes.find((each) => each.y >= endOf(one) - room && each.y <= one.y)?.y ?? one.y;
}

/** What the answer to Make live finds: `made`, `failed`, `renamed` before it came, `madeByOther`, or `blocked` as the draft can no longer go live. */
export type Outcome = 'made' | 'failed' | 'renamed' | 'madeByOther' | 'blocked';

/** The question. `turn` counts the times its buttons have become available, and each time a press has to begin anew. */
export type Ask =
  { at: 'closed' } | { at: 'asking' | 'making' | 'failed' | 'changed'; turn: number };

export type AskOpen = Exclude<Ask, { at: 'closed' }>;

export type AskAct =
  { do: 'open' } | { do: 'keep' } | { do: 'confirm' } | { do: 'answered'; outcome: Outcome };

export const CLOSED: Ask = { at: 'closed' };

export function opensAt(at: AskOpen['at']): Ask {
  return { at, turn: 1 };
}

export function reduceAsk(ask: Ask, act: AskAct): Ask {
  if (ask.at === 'closed') return act.do === 'open' ? opensAt('asking') : ask;
  switch (act.do) {
    case 'open':
      return ask;
    case 'keep':
      return ask.at === 'making' ? ask : CLOSED;
    case 'confirm':
      return ask.at === 'asking' || ask.at === 'failed' ? { ...ask, at: 'making' } : ask;
    case 'answered':
      return ask.at === 'making' ? answered(ask.turn + 1, act.outcome) : ask;
  }
}

function answered(turn: number, outcome: Outcome): Ask {
  switch (outcome) {
    case 'failed':
      return { at: 'failed', turn };
    case 'renamed':
      return { at: 'asking', turn };
    case 'madeByOther':
      return { at: 'changed', turn };
    case 'made':
    case 'blocked':
      return CLOSED;
  }
}

export interface Space {
  across: number;
  down: number;
  top: number;
  foot: number;
}

export const SIDE = 20;
export const PAD = 20;
const NARROWEST = 320;
const NARROWEST_LARGER = 400;
const STEP = 40;

/** Where the width is looked for: from the widest word up to the window's own sides. Larger text starts wider, and on a phone has the whole of it at once. */
export function widthsFor({
  across,
  word,
  phone,
  larger,
}: {
  across: number;
  word: number;
  phone: boolean;
  larger: boolean;
}): readonly number[] {
  const most = across - 2 * SIDE;
  if (phone && larger) return [most];
  const least = larger ? NARROWEST_LARGER : NARROWEST;
  const wider = Math.max(0, Math.ceil((word + 2 * PAD - least) / STEP));
  const widths: number[] = [];
  for (let width = least + wider * STEP; width < most; width += STEP) widths.push(width);

  return [...widths, most];
}

export interface Search {
  widths: readonly number[];
  low: number;
  high: number;
  at: number;
}

export function searchOf(widths: readonly number[], now = 0): Search {
  const at = Math.max(0, widths.indexOf(now));

  return { widths, low: at, high: widths.length - 1, at };
}

export function widthOf({ widths, at }: Search): number {
  return widths[at] ?? 0;
}

export function isFound({ low, high, at }: Search): boolean {
  return low === high && at === low;
}

/** The narrowest width the whole question fits at, or the widest there is: a wider question is never the taller one. */
export function tried(search: Search, fits: boolean): Search {
  if (isFound(search)) return search;
  const { at, widths } = search;
  const low = fits ? search.low : Math.min(at + 1, widths.length - 1);
  const high = fits ? at : search.high;

  return { widths, low, high, at: Math.floor((low + high) / 2) };
}

export function roomIn({ down, top, foot }: Space): number {
  return down - top - foot;
}

export function footOf(tall: number, { down, top, foot }: Space): number {
  return Math.max(foot, Math.min((down - tall) / 2, down - top - tall));
}

export interface Seen {
  offset: number;
  room: number;
  content: number;
}

export interface Place {
  y: number;
  high: number;
}

/** The faded edge over what follows, and the blank a question ends on, which nobody misses. */
export const FADE = 48;
export const ENDS = 16;

export function follows({ offset, room, content }: Seen): boolean {
  return room > 0 && offset + room + ENDS + 1 < content;
}

export function isWhole({ y, high }: Place, seen: Seen): boolean {
  const { offset, room } = seen;
  if (room <= 0 || high <= 0) return false;
  const lower = offset + room - (follows(seen) ? FADE : 0);

  return y >= offset - 1 && y + high <= lower + 1;
}

/** Where a press on a button that is not whole takes the question: its end, or the button itself where the end has no room for it. */
export function showsWhole(place: Place, seen: Seen): number {
  const end = Math.max(0, seen.content - seen.room);

  return isWhole(place, { ...seen, offset: end }) ? end : Math.min(end, Math.max(0, place.y - PAD));
}

/** A sentence with each word that is wider than its line broken where its language breaks it, the hyphen at the line's end. */
export function brokenWhereNeeded(
  sentence: string,
  breaks: readonly string[],
  tooWide: (word: string) => boolean,
): string {
  return sentence
    .split(' ')
    .map((word) => {
      const at = breaks.find((one) => word.startsWith(one.replace('|', '')));

      return at == null || !tooWide(word)
        ? word
        : word.replace(at.replace('|', ''), at.replace('|', '-\n'));
    })
    .join(' ');
}

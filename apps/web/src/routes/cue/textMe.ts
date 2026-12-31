import { ApiError, type CueTexts } from '@soirely/api-client';

export const TEXT_AHEAD_MINUTES = 10;

const MINUTE = 60_000;

export type TextLine = { kind: 'gone' } | { kind: 'offer' } | { kind: 'soon'; n: number };

/** {n}: from now to the expected start, rounded up to a whole minute and never under 1. */
export function minutesUntil(at: string, start: string): number {
  return Math.max(1, Math.ceil((Date.parse(start) - Date.parse(at)) / MINUTE));
}

function farEnough(at: string, start: string): boolean {
  return Date.parse(start) - Date.parse(at) > TEXT_AHEAD_MINUTES * MINUTE;
}

/** The card's line while texts are off: offered while one cue is over 10 minutes away, gone with none left to start. */
export function textLine(cues: CueTexts['cues'], at: string): TextLine {
  const first = cues[0];

  if (first == null) return { kind: 'gone' };
  if (cues.some((one) => farEnough(at, one.startsAt))) return { kind: 'offer' };

  return { kind: 'soon', n: minutesUntil(at, first.startsAt) };
}

export interface NoText {
  title: string;
  n: number;
}

/** While texts are on: the cues with no text, too close for one or with no credits left for it, and those whose text waits for credits. */
export function noTexts(
  cues: CueTexts['cues'],
  at: string,
): { tooClose: NoText[]; noCredits: string[]; waiting: CueTexts['cues'] } {
  return {
    tooClose: cues
      .filter((one) => (one.text == null || one.text === 'none') && !farEnough(at, one.startsAt))
      .map((one) => ({ title: one.title, n: minutesUntil(at, one.startsAt) })),
    noCredits: cues.filter((one) => one.text === 'uncovered').map((one) => one.title),
    waiting: cues.filter((one) => one.text === 'waiting'),
  };
}

/** The cues ahead whose text started waiting for credits, or got them back, since the last answer (sc-201663), in running order. */
export function creditChanges(
  was: CueTexts['cues'],
  now: CueTexts['cues'],
): { title: string; waits: boolean }[] {
  return now.flatMap(({ id, title, text }) => {
    const waited = was.some((one) => one.id === id && one.text === 'waiting');
    const waits = text === 'waiting';

    return waits !== waited ? [{ title, waits }] : [];
  });
}

export type Refusal =
  'suppressed' | 'country' | 'today' | 'link' | 'credits' | 'kept' | 'soon' | 'number';

/** What a refused press means on the card; null for anything else, such as a wrong code. */
export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ApiError)) return null;

  switch (error.problem.reason) {
    case 'number_stopped':
      return 'suppressed';
    case 'no_country_price':
      return 'country';
    case 'codes_today':
      return 'today';
    case 'link_codes_spent':
      return 'link';
    case 'no_credits':
      return 'credits';
    case 'cannot_move':
      return 'kept';
    case 'too_close':
      return 'soon';
  }

  return (error.problem.violations?.length ?? 0) > 0 ? 'number' : null;
}

/** No answer at all, a 5xx, or a network failure: nothing changed, and the press can be tried again. */
export function unanswered(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500;
}

/** The server's own words for a number it could not read. */
export function numberRefusal(error: unknown): string | null {
  return error instanceof ApiError
    ? (error.problem.violations?.[0]?.message ?? error.problem.detail ?? null)
    : null;
}

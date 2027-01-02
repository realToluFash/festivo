import type { EventPlace } from '../../kit/eventNav.ts';

export type BarsState = 'top' | 'scrolled' | 'tabs' | 'fits' | 'start' | 'end';
export type BarsLanguage = 'en' | 'es' | 'fr' | 'pt';

export const STATES: readonly { key: BarsState; label: string }[] = [
  { key: 'top', label: 'Top bar, at the top' },
  { key: 'scrolled', label: 'Top bar, scrolled' },
  { key: 'tabs', label: 'Bottom tab bar' },
  { key: 'fits', label: 'iPad event tabs, fitting' },
  { key: 'start', label: 'iPad event tabs, start' },
  { key: 'end', label: 'iPad event tabs, end' },
];

export const LANGUAGES: readonly { key: BarsLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'es', label: 'Spanish' },
  { key: 'fr', label: 'French' },
  { key: 'pt', label: 'Portuguese' },
];

export function stateOf(name: string | undefined): BarsState {
  return STATES.find((state) => state.key === name)?.key ?? 'top';
}

export function languageOf(name: string | undefined): BarsLanguage {
  return LANGUAGES.find((language) => language.key === name)?.key ?? 'en';
}

export function phoneState(state: BarsState): boolean {
  return state === 'top' || state === 'scrolled' || state === 'tabs';
}

export const CONTENT_BELOW_BAR = 16;

export const TAB_LABEL_PROPOSED = 11;

export const HIGHLIGHT_INSET = 4;

/** Laid over `tabBarFit`, so it sets each edge `tabBarFit` sets: a vertical left to it would win over an all-sides padding. */
export const TAB_BAR_INSET = {
  paddingHorizontal: HIGHLIGHT_INSET,
  paddingVertical: HIGHLIGHT_INSET,
  gap: 0,
} as const;

/** The highlight follows the bar's corner: the bar's radius less the inset, so both curves share a centre. */
export function highlightRadius(barHeight: number, border: number, inset: number): number {
  return barHeight / 2 - border - inset;
}

/** On an iPhone the home indicator's top sits 13 above the foot; the bar's bottom edge, and so every tab's target, stays above it. */
export const HOME_INDICATOR_TOP = 13;

export function clearsHomeIndicator(foot: number): boolean {
  return foot > HOME_INDICATOR_TOP;
}

export function backdropShown(scrollY: number): boolean {
  return scrollY > 0.5;
}

export const ALL_PLACES: readonly EventPlace[] = [
  'overview',
  'guests',
  'menu',
  'seating',
  'messages',
  'schedule',
  'staff',
  'people',
  'budget',
  'reports',
];

export const FEW_PLACES: readonly EventPlace[] = ['overview', 'guests', 'menu', 'messages'];

export function placesFor(state: BarsState): readonly EventPlace[] {
  return state === 'fits' ? FEW_PLACES : ALL_PLACES;
}

export const CUE = 44;

/** What a screen reader calls each cue: the linguist's words (sc-190505, #226501). */
export const CUE_NAMES: Record<BarsLanguage, { start: string; end: string }> = {
  en: { start: 'Show earlier tabs', end: 'Show more tabs' },
  es: { start: 'Mostrar las pestañas anteriores', end: 'Mostrar las pestañas siguientes' },
  fr: { start: 'Afficher les onglets précédents', end: 'Afficher les onglets suivants' },
  pt: { start: 'Mostrar os separadores anteriores', end: 'Mostrar os separadores seguintes' },
};

export interface Strip {
  spans: readonly (readonly [number, number])[];
  shown: number;
  content: number;
}

export function maxOffset({ shown, content }: Strip): number {
  return Math.max(0, content - shown);
}

export function overflows(strip: Strip): boolean {
  return maxOffset(strip) > 0.5;
}

export interface Cues {
  start: boolean;
  end: boolean;
}

export function cuesAt(strip: Strip, offset: number): Cues {
  const max = maxOffset(strip);
  if (max <= 0.5) return { start: false, end: false };

  return { start: offset > 0.5, end: offset < max - 0.5 };
}

function between(strip: Strip, offset: number): readonly [number, number] {
  const cues = cuesAt(strip, offset);

  return [offset + (cues.start ? CUE : 0), offset + strip.shown - (cues.end ? CUE : 0)];
}

/** The tabs only partly between the cues: at rest they fade out, so no label shows cut mid-word. */
export function partlyShown(strip: Strip, offset: number): number[] {
  const [from, to] = between(strip, offset);

  return strip.spans.flatMap(([start, end], index) =>
    end > from + 0.5 && start < to - 0.5 && (start < from - 0.5 || end > to + 0.5) ? [index] : [],
  );
}

/** Where the row may come to rest: the start, the end, and each tab's start just inside the leading cue. */
export function restOffsets(strip: Strip): number[] {
  const max = maxOffset(strip);
  const inner = strip.spans
    .slice(1)
    .map(([start]) => start - CUE)
    .filter((offset) => offset > 0.5 && offset < max - 0.5);

  return [0, ...inner, max];
}

export function restNear(strip: Strip, offset: number): number {
  return restOffsets(strip).reduce((best, next) =>
    Math.abs(next - offset) < Math.abs(best - offset) ? next : best,
  );
}

/** A cue pressed moves the row one view's width that way, to the resting offset that shows the first tab it hid whole. */
export function pageToward(strip: Strip, offset: number, toward: 'start' | 'end'): number {
  const rests = restOffsets(strip);
  const [from, to] = between(strip, offset);

  if (toward === 'end') {
    const hidden = strip.spans.find(([, end]) => end > to + 0.5);
    if (hidden == null) return maxOffset(strip);
    const reach = rests.find((rest) => between(strip, rest)[1] >= hidden[1] - 0.5);

    return Math.max(reach ?? maxOffset(strip), rests.find((rest) => rest > offset + 0.5) ?? 0);
  }

  const hidden = [...strip.spans].reverse().find(([start]) => start < from - 0.5);
  if (hidden == null) return 0;
  const reach = [...rests].reverse().find((rest) => between(strip, rest)[0] <= hidden[0] + 0.5);

  return Math.min(reach ?? 0, [...rests].reverse().find((rest) => rest < offset - 0.5) ?? 0);
}

import type { LayoutKind } from '../../layout/classify.ts';

export type PatternState = 'populated' | 'sparse' | 'empty';

export const PATTERN_STATES: readonly { key: PatternState; label: string }[] = [
  { key: 'populated', label: 'Populated' },
  { key: 'sparse', label: 'Without optional details' },
  { key: 'empty', label: 'Empty' },
];

export const SAMPLE_EVENT = {
  title: 'Summer garden party',
  status: 'Draft',
  date: 'Saturday, Jun 13',
  dateShort: 'Sat, Jun 13',
  starts: '18:00',
  venue: 'The Glasshouse',
} as const;

export const KEY_LINE = `${SAMPLE_EVENT.date} · ${SAMPLE_EVENT.venue}`;

/** A second event on the same day at the same venue, so only its title tells the two apart (PP-06). */
export const SECOND_EVENT_TITLE = 'Summer garden lunch';

export function eventTitleOf(name: string | undefined): string {
  return name === 'lunch' ? SECOND_EVENT_TITLE : SAMPLE_EVENT.title;
}

export const DESTINATIONS = {
  'tile-date': { title: 'Date', thing: 'the Date tile' },
  'tile-starts': { title: 'Starts', thing: 'the Starts tile' },
  'tile-venue': { title: 'Venue', thing: 'the Venue tile' },
  'row-date': { title: 'Date', thing: 'the Date row' },
  'row-starts': { title: 'Starts', thing: 'the Starts row' },
  'row-venue': { title: 'Venue', thing: 'the Venue row' },
  'row-guests': { title: 'Guest list', thing: 'the Guest list row' },
  'menu-edit': { title: 'Edit', thing: 'Edit in the page actions' },
  'menu-share': { title: 'Share', thing: 'Share in the page actions' },
  'menu-duplicate': { title: 'Duplicate', thing: 'Duplicate in the page actions' },
  'empty-add': { title: 'Add the first item', thing: 'Add the first item' },
  bell: { title: 'Notifications', thing: 'the bell' },
} as const;

export type Destination = keyof typeof DESTINATIONS;

export function patternStateOf(name: string | undefined): PatternState {
  return PATTERN_STATES.find((state) => state.key === name)?.key ?? 'populated';
}

export function menuOpenOf(flag: string | undefined): boolean {
  return flag === 'open';
}

export function destinationOf(name: string | undefined): Destination | null {
  return name != null && Object.hasOwn(DESTINATIONS, name) ? (name as Destination) : null;
}

/** `from` names the page Back returns to. */
export function destinationHref(to: Destination, from?: string): string {
  const back = from == null ? '' : `&from=${encodeURIComponent(from)}`;

  return `/demo/page-pattern-to?what=${to}${back}`;
}

export function opensSentence(to: Destination): string {
  return `In a screen built on this pattern, ${DESTINATIONS[to].thing} opens its own page.`;
}

export function settingWord(on: boolean): string {
  return on ? 'On' : 'Off';
}

export function groupsSideBySide(kind: LayoutKind, state: PatternState): boolean {
  return kind !== 'phone' && state === 'populated';
}

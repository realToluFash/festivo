import { type Milestone, isYours } from '@soirely/domain';

import { sayIn } from '../today.ts';
import { dueWords } from '../../kit/todayNeeds.ts';
import { demoT } from '../today/needsYou.ts';
import type { EventDemoState } from './EventsModel.ts';

export type NeedsState = Extract<EventDemoState, `needsYou${string}`>;

export function needsStateOf(state: EventDemoState | null): NeedsState | null {
  return state != null && state.startsWith('needsYou') ? (state as NeedsState) : null;
}

export const NEEDS_WORDS = {
  heading: 'Needs you',
  nothing: 'Nothing needs you',
  loading: 'Loading the dates…',
  failed: 'The dates did not load.',
  tryAgain: 'Try again',
} as const;

/** Today's heading key, and the heading alone with no row. */
export function headingLabel(count: number): string {
  return count === 0 ? NEEDS_WORDS.heading : demoT('todayScreen.needsHead', { count });
}

export interface NeedRow {
  key: string;
  title: string;
  due: string;
  late: boolean;
}

/** The new key, Today's row without the event: the page is the event's. */
export function rowLabel({ title, due }: Pick<NeedRow, 'title' | 'due'>): string {
  return `${title}, ${due}`;
}

/** Today's rule and due words, earliest first, a tie by title in the shown language. A milestone has no id, so its key is its area, moment and title. */
export function needRows(
  milestones: readonly Milestone[],
  permissions: readonly string[],
  now: Date,
  timeZone: string,
  locale: string,
): NeedRow[] {
  const byTitle = new Intl.Collator(locale);
  const { day } = sayIn(locale);

  return milestones
    .filter((one) => isYours(one, permissions))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || byTitle.compare(a.title, b.title))
    .map((one) => {
      const { words, late } = dueWords(one.at, timeZone, now, day, demoT);

      return { key: `${one.area}|${one.at}|${one.title}`, title: one.title, due: words, late };
    });
}

const MANAGES = [
  'menu.manage',
  'budget.manage',
  'seating.manage',
  'vendors.manage',
  'messages.manage',
];
const ONLY_READS = ['menu.read', 'budget.read', 'seating.read', 'vendors.read', 'messages.read'];
const MENU_ONLY = ['menu.manage', 'budget.read', 'seating.read', 'vendors.read', 'messages.read'];

/** The reader's permissions on the wedding: one who only reads, one who changes the menu alone, or one who changes every area. Its rows are the event's dates (datesOf). */
export function readerOf(state: NeedsState | null): readonly string[] {
  if (state === 'needsYouReadOnly') return ONLY_READS;

  return state === 'needsYouNoMessages' ? MENU_ONLY : MANAGES;
}

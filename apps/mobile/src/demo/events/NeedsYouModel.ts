import { type Milestone, isYours } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { sayIn } from '../today.ts';
import type { EventNeed } from '../../kit/eventNeeds.ts';
import { dueWords } from '../../kit/todayNeeds.ts';
import type { EventDemoState } from './EventsModel.ts';

export type NeedsState = Extract<EventDemoState, `needsYou${string}`>;

export function needsStateOf(state: EventDemoState | null): NeedsState | null {
  return state != null && state.startsWith('needsYou') ? (state as NeedsState) : null;
}

/** Today's rule and due words, earliest first, a tie by title in the shown language. A milestone has no id, so its key is its area, moment and title. */
export function needRows(
  milestones: readonly Milestone[],
  permissions: readonly string[],
  now: Date,
  timeZone: string,
  locale: string,
  t: TFunction,
): EventNeed[] {
  const byTitle = new Intl.Collator(locale);
  const { day } = sayIn(locale);

  return milestones
    .filter((one) => isYours(one, permissions))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || byTitle.compare(a.title, b.title))
    .map((one) => {
      const { words, late } = dueWords(one.at, timeZone, now, day, t);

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

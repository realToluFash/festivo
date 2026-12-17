import { ApiError } from '@soirely/api-client';
import {
  type AskChoice,
  type NextAsk,
  type ServiceAskRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  askChoices,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { flagWords } from './flagWords.ts';
import { itemName } from './goingWords.ts';

export interface AskOption {
  with: string | null;
  label: string;
  /** The choice's spoken name, ending with the guest so a choice reached on its own says whose it is. */
  said: string;
  refused: { line: string; note: string } | null;
  /** The guest's answer that stands now, marked among the choices when it is changed. */
  now: boolean;
}

function refusedWords(
  t: TFunction,
  guest: ServiceGuestRead,
  choice: AskChoice,
  who: string,
): AskOption['refused'] {
  if (choice.refused == null) return null;
  const { flag, notStated } = choice.refused;

  return {
    line: t('service.going.runOut.notFor', {
      name: who,
      flag:
        flag == null
          ? (flagWords(t, { ...guest.flags, diet: [], dietOther: null }, 'meal')[0] ?? '')
          : t(`guestNeeds.allergyName.${flag}`),
    }),
    note: notStated ? t('service.going.runOut.notStated', { item: itemName(t, choice.name) }) : '',
  };
}

/** The guest's choices (askChoices) in the app's words. */
export function askOptions(
  t: TFunction,
  course: ServiceCourseRead,
  guest: ServiceGuestRead,
  item: string,
  ask: ServiceAskRead,
  who: string,
): AskOption[] {
  const name = course.items.find((one) => one.key === item)?.name ?? null;

  return askChoices({ course, guest, item: { key: item, name }, ask }).map((choice) => {
    const label =
      choice.with == null
        ? t('service.going.runOut.without', { item: itemName(t, name) })
        : t('service.going.runOut.serve', { item: itemName(t, choice.name) });

    return {
      with: choice.with,
      label,
      said: `${label}, ${who}`,
      refused: refusedWords(t, guest, choice, who),
      now: choice.now,
    };
  });
}

/** Whether a seat on Floor shows an asked guest's choices, so its name line is the heading over them. */
export function seatShowsChoices(
  mayWrite: boolean,
  asked: number,
  changing: string | null,
): boolean {
  return mayWrite && (asked > 0 || changing != null);
}

/** "Table 14 · Chicken has run out · ask 3 guests" */
export function askTitle(t: TFunction, ask: NextAsk, table: string): string {
  return t('service.ask.title', {
    table,
    item: itemName(t, ask.item.name),
    count: ask.guests.length,
  });
}

export interface AskNews {
  key: string;
  line: string;
}

/** What Next says of its asks: each key once, when it is new, whatever its words become; the first read is where it starts and says nothing. */
export function askNews(
  said: ReadonlySet<string> | null,
  now: readonly AskNews[],
): { said: ReadonlySet<string>; line: string | null } {
  const fresh = said == null ? [] : now.filter((one) => !said.has(one.key));

  return {
    said: new Set(now.map((one) => one.key)),
    line: fresh.length === 0 ? null : fresh.map((one) => one.line).join(' '),
  };
}

/** The ask still open once Next's asks are `asks`: one that has ended closes, but on a phone the last one's page stays to say no asks are open. */
export function openAskNow(
  open: string | null,
  asks: readonly string[],
  phone: boolean,
): string | null {
  if (open == null || asks.includes(open)) return open;

  return phone && asks.length === 0 ? open : null;
}

/** What a refused answer says: the plate started from Dishing on, the item back, or a try again. */
export function answerRefusal(
  t: TFunction,
  error: unknown,
  { item, who }: { item: string; who: string },
): string {
  if (error instanceof ApiError) {
    if (error.is('plate_stage_invalid')) return t('service.ask.dishing', { name: who });
    if (error.is('item_not_run_out')) return t('service.going.runOut.saidAvailable', { item });
  }

  return t('service.going.failed');
}

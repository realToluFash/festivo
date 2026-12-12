import { ApiError } from '@soirely/api-client';
import {
  type NextAsk,
  type ServiceAskRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  ownAnswer,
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

type Item = ServiceCourseRead['items'][number];

function nameOf(t: TFunction, course: ServiceCourseRead, key: string): string {
  return itemName(t, course.items.find((one) => one.key === key)?.name ?? null);
}

function refusedWords(
  t: TFunction,
  guest: ServiceGuestRead,
  name: string,
  why: ServiceAskRead['refused'][string] | undefined,
  who: string,
): AskOption['refused'] {
  if (why == null) return null;
  if (why.why === 'allergen')
    return {
      line: t('service.going.runOut.notFor', {
        name: who,
        flag: t(`guestNeeds.allergyName.${why.flag}`),
      }),
      note: '',
    };
  const first = guest.flags.allergens.find((code) => code !== 'other');
  const flag =
    first == null
      ? (flagWords(t, { ...guest.flags, diet: [], dietOther: null }, 'meal')[0] ?? '')
      : t(`guestNeeds.allergyName.${first}`);

  return {
    line: t('service.going.runOut.notFor', { name: who, flag }),
    note: t('service.going.runOut.notStated', { item: name }),
  };
}

/** What the guest may have instead, as Choose for {name} offers it (sc-59384): the course's other items not run out and not on their plate, then Serve without unless it would empty their order; a conflicting item is a line, not a choice. */
export function askOptions(
  t: TFunction,
  course: ServiceCourseRead,
  guest: ServiceGuestRead,
  item: string,
  ask: ServiceAskRead,
  who: string,
): AskOption[] {
  const now = ownAnswer(guest.order, item);
  const others = course.items.filter(
    (one: Item) =>
      one.key !== item &&
      one.state !== 'runOut' &&
      (!ask.has.includes(one.key) || one.key === now?.with),
  );
  const options = others.map((one): AskOption => {
    const name = itemName(t, one.name);
    const label = t('service.going.runOut.serve', { item: name });

    return {
      with: one.key,
      label,
      said: `${label}, ${who}`,
      refused: refusedWords(t, guest, name, ask.refused[one.key], who),
      now: now != null && now.with === one.key,
    };
  });
  const without = t('service.going.runOut.without', { item: nameOf(t, course, item) });
  if (!ask.emptied || (now != null && now.with == null))
    options.push({
      with: null,
      label: without,
      said: `${without}, ${who}`,
      refused: null,
      now: now != null && now.with == null,
    });

  return options;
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

import type {
  DishOption,
  FloorRead,
  FloorTable,
  GuestRequestRead,
  RequestForm,
  SeatPlateOptions,
} from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  closedFirstByOther,
  closedWords,
  dishLines,
  otherAllergyWords,
  refusalWords,
  refusedWords,
  routeWords,
  seatWhyWords,
  shownOpenAt,
  shownOpenOn,
  withoutNotClosed,
} from './floorRequestWords.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: Object.fromEntries(
      Object.entries({ en, es, fr, pt }).map(([code, translation]) => [code, { translation }]),
    ),
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

const read = {
  floorLead: 'Ifeoma Nduka',
  courses: [],
  yours: [],
  manage: false,
} as unknown as FloorRead;
const form: RequestForm = { kind: 'table', seat: null, dish: null, words: 'A high chair' };

function table(...people: { name: string; you?: boolean }[]): FloorTable {
  return {
    section: { id: 's', name: 'Section B' },
    people: people.map((one, at) => ({ id: String(at), ...one })),
  } as unknown as FloorTable;
}

describe('routeWords', () => {
  it('joins the section’s people as a list in the shown language', async () => {
    const three = table({ name: 'Ada' }, { name: 'Bisi' }, { name: 'Grace' });

    await i18n.changeLanguage('en');
    expect(routeWords(i18n.t, read, three, form, 'en')).toBe(
      'Goes to Section B: Ada, Bisi and Grace. Whoever takes it first has it.',
    );
    await i18n.changeLanguage('es');
    expect(routeWords(i18n.t, read, three, form, 'es')).toContain('Ada, Bisi y Grace');
  });

  it('names you with the catalogue’s word for you, in each language', async () => {
    const two = table({ name: 'Bisi Lawal', you: true }, { name: 'Grace Udo' });

    for (const locale of ['en', 'es', 'fr', 'pt']) {
      await i18n.changeLanguage(locale);
      const you = i18n.t('service.floor.requests.youInRoute');
      const line = routeWords(i18n.t, read, two, form, locale);

      expect(line).toContain(you);
      expect(line).not.toContain('Bisi Lawal');
    }
  });
});

describe('refusalWords', () => {
  const taken = '2026-11-29T19:05:00';
  const open = { takenBy: null, takenAt: null } as unknown as GuestRequestRead;
  const grace = {
    takenBy: { name: 'Grace Udo', you: false },
    takenAt: taken,
  } as unknown as GuestRequestRead;

  it('says a take needs a connection when the device is offline', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'offline', 'en')).toBe(
      'Needs a connection to take, finish or decline a request. Nothing is kept to send later.',
    );
  });

  it('names who took the request, and when on the 24-hour clock, once the re-read says', async () => {
    await i18n.changeLanguage('en');

    expect(refusalWords(i18n.t, grace, 'notTaken', 'en')).toBe(
      'Not taken. Grace Udo took this request at 19:05.',
    );
  });

  it('says a take that failed was not taken, and to try again', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'failed', 'en')).toBe(
      'The request was not taken. Try again.',
    );
  });

  it('drops the failed take line once the re-read says somebody has it', async () => {
    await i18n.changeLanguage('en');
    const mine = { takenBy: { name: 'Bisi Waiter', you: true }, takenAt: taken };

    expect(refusalWords(i18n.t, mine as unknown as GuestRequestRead, 'failed', 'en')).toBeNull();
    expect(refusalWords(i18n.t, grace, 'failed', 'en')).toBeNull();
  });

  it('shows no line for a refused take before the re-read names who has it', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'notTaken', 'en')).toBeNull();
    expect(refusalWords(i18n.t, grace, undefined, 'en')).toBeNull();
  });
});

describe('closing words', () => {
  const at = '2026-11-29T20:23:00';
  const done = {
    takenBy: null,
    takenAt: null,
    closed: { outcome: 'done', by: { name: 'Grace Udo', you: false }, at, reason: null },
  } as unknown as GuestRequestRead;
  const declined = {
    closed: {
      outcome: 'declined',
      by: { name: 'Bisi Lawal', you: true },
      at,
      reason: 'No high chair left.',
    },
  } as unknown as GuestRequestRead;
  const open = { takenBy: null, takenAt: null, closed: null } as unknown as GuestRequestRead;

  it('names who closed the request first, and when, once the re-read says', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, done, 'notClosed', 'en')).toBe(
      'Not closed. Grace Udo closed this request at 20:23.',
    );
    expect(refusalWords(i18n.t, open, 'notClosed', 'en')).toBeNull();
  });

  it('reads a refused close of a request this person closed as their own close: no line, and the card goes to Closed', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, declined, 'notClosed', 'en')).toBeNull();
    expect(closedFirstByOther(declined, 'notClosed')).toBe(false);
    expect(closedFirstByOther(done, 'notClosed')).toBe(true);
    expect(closedFirstByOther(done, 'closeFailed')).toBe(false);
  });

  it('moves a request the re-read shows you closed out of the open list after its 409, and keeps one somebody else closed first', () => {
    const atTable = (id: string, extra: object) =>
      ({ id, table: 't4', ...extra }) as unknown as GuestRequestRead;
    const floor = {
      requests: [
        atTable('open', open),
        atTable('yours', declined),
        atTable('theirs', done),
        atTable('elsewhere', { ...open, table: 't9' }),
      ],
    } as unknown as FloorRead;
    const lines = { yours: 'notClosed', theirs: 'notClosed' } as const;

    expect(shownOpenAt(floor, 't4', lines).map((one) => one.id)).toEqual(['open', 'theirs']);
    expect(shownOpenAt(floor, 't4', {}).map((one) => one.id)).toEqual(['open']);
  });

  it('lists a request somebody else closed first only under Closed on Service’s panel, where Floor keeps its slot (sc-4026)', () => {
    const floor = {
      requests: [
        { ...open, id: 'open', table: 't4' },
        { ...done, id: 'theirs', table: 't4' },
      ],
    } as unknown as FloorRead;
    const lines = { theirs: 'notClosed' } as const;

    expect(shownOpenOn(floor, 't4', lines, true).map((one) => one.id)).toEqual(['open']);
    expect(shownOpenOn(floor, 't4', lines, false).map((one) => one.id)).toEqual(['open', 'theirs']);
  });

  it('says a close that failed was not closed, and to try again', async () => {
    await i18n.changeLanguage('en');
    expect(refusalWords(i18n.t, open, 'closeFailed', 'en')).toBe(
      'The request was not closed. Try again.',
    );
  });

  it('reads each closed request as Done or Declined, who closed it and when', async () => {
    await i18n.changeLanguage('en');
    expect(closedWords(i18n.t, done, 'en')).toBe('Done · Grace Udo · 20:23');
    expect(closedWords(i18n.t, declined, 'en')).toBe('Declined · Bisi Lawal · 20:23');
  });
});

describe('Change a plate words', () => {
  const seat = (extra: Partial<SeatPlateOptions> = {}): SeatPlateOptions => ({
    seat: '3',
    guestId: 'g',
    name: null,
    flags: { allergens: ['peanuts'], allergenOther: null, diet: [], dietOther: null },
    courses: [],
    ...extra,
  });
  const dish = (extra: Partial<DishOption> = {}): DishOption => ({
    dish: 'd',
    variant: null,
    name: 'Vegetable stew',
    variantName: null,
    contains: [],
    suitable: [],
    choices: [],
    refused: null,
    ...extra,
  });
  const course = (name: string, stage: string, changeable: boolean) => ({
    id: name,
    name,
    fired: true,
    stage,
    now: null,
    changeable,
    dishes: [],
  });

  it('says why a seat can’t change, course by course, and nothing while one can', async () => {
    await i18n.changeLanguage('en');
    const done = seat({
      courses: [course('Starters', 'served', false), course('Mains', 'dishing', false)],
    });

    expect(seatWhyWords(i18n.t, done, 'en')).toBe(
      'Seat 3 · nothing can change: Starters is Served, Mains is Dishing.',
    );
    expect(
      seatWhyWords(i18n.t, seat({ courses: [course('Mains', 'toServe', true)] }), 'en'),
    ).toBeNull();
  });

  it('names the flag that refuses a dish, or that its allergens are not stated', async () => {
    await i18n.changeLanguage('en');

    expect(
      refusedWords(i18n.t, seat(), dish({ refused: { why: 'allergen', flag: 'peanuts' } })),
    ).toBe('Not for seat 3 · Peanut allergy');
    expect(
      refusedWords(i18n.t, seat({ name: 'Ada Obi' }), dish({ refused: { why: 'notStated' } })),
    ).toBe('Not for Ada Obi · allergens not stated');
    expect(refusedWords(i18n.t, seat(), dish())).toBeNull();
  });

  it('says an other allergy is not checked against the menu', async () => {
    await i18n.changeLanguage('en');
    const kiwi = seat({
      flags: { allergens: [], allergenOther: 'kiwi', diet: [], dietOther: null },
    });

    expect(otherAllergyWords(i18n.t, kiwi)).toBe(
      'seat 3’s other allergy, kiwi, isn’t checked against the menu.',
    );
    expect(otherAllergyWords(i18n.t, seat())).toBeNull();
  });

  it('reads a dish card’s allergens, diets and the chef’s choices', async () => {
    await i18n.changeLanguage('en');

    expect(dishLines(i18n.t, dish({ contains: null }), 'en')).toEqual(['Allergens not stated']);
    expect(
      dishLines(
        i18n.t,
        dish({ contains: ['fish', 'eggs'], suitable: ['halal'], choices: ['Sauce'] }),
        'en',
      ),
    ).toEqual(['Contains Fish, Eggs', 'Suitable for Halal', 'Sauce: chef’s choice']);
  });

  it('says why Done did not change the plate, and that the request is still open', async () => {
    await i18n.changeLanguage('en');
    const request = {
      seat: '3',
      plate: {
        course: { id: 'c', name: 'Mains' },
        now: { name: 'Grilled fish', variant: 'pepper sauce' },
        next: { name: 'Vegetable stew', variant: null },
        flags: { allergens: [], allergenOther: null, diet: [], dietOther: null },
        blocked: 'stage',
      },
    } as unknown as GuestRequestRead;

    expect(refusalWords(i18n.t, request, 'stage', 'en')).toBe(
      'Not changed. Seat 3’s Mains became Dishing before Done, so it can’t change now. The request is still open.',
    );
    expect(refusalWords(i18n.t, request, 'flag', 'en')).toBe(
      'Not changed. A flag added since rules out Vegetable stew for seat 3. The request is still open.',
    );
  });

  it('keeps the blocked plate’s line once the card is read again and the refused Done’s own line is gone', async () => {
    await i18n.changeLanguage('en');
    const blocked = (why: 'stage' | 'flag' | null) =>
      ({
        seat: '3',
        plate: {
          course: { id: 'c', name: 'Mains' },
          now: { name: 'Grilled fish', variant: null },
          next: { name: 'Vegetable stew', variant: null },
          flags: { allergens: [], allergenOther: null, diet: [], dietOther: null },
          blocked: why,
        },
      }) as unknown as GuestRequestRead;

    expect(refusalWords(i18n.t, blocked('stage'), undefined, 'en')).toBe(
      'Not changed. Seat 3’s Mains became Dishing before Done, so it can’t change now. The request is still open.',
    );
    expect(refusalWords(i18n.t, blocked('flag'), undefined, 'en')).toBe(
      'Not changed. A flag added since rules out Vegetable stew for seat 3. The request is still open.',
    );
    expect(refusalWords(i18n.t, blocked(null), undefined, 'en')).toBeNull();
    expect(refusalWords(i18n.t, blocked('stage'), 'offline', 'en')).toBe(
      i18n.t('service.floor.requests.offlineTake'),
    );
  });
});

describe('withoutNotClosed', () => {
  it('hands the same lines back when none is notClosed', () => {
    const lines = { a: 'offline', b: 'failed' } as const;

    expect(withoutNotClosed(lines)).toBe(lines);
  });

  it('drops only the notClosed line', () => {
    expect(withoutNotClosed({ a: 'notClosed', b: 'closeFailed', add: 'offline' })).toEqual({
      b: 'closeFailed',
      add: 'offline',
    });
  });

  it('leaves nothing when every line is notClosed', () => {
    expect(withoutNotClosed({ a: 'notClosed', b: 'notClosed' })).toEqual({});
  });
});

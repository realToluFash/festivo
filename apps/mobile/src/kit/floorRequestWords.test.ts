import type {
  DishOption,
  FloorRead,
  FloorTable,
  Freshness,
  GuestRequestRead,
  RequestForm,
  SeatPlateOptions,
} from '@soirely/domain';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  cardActions,
  closedFirstByOther,
  closedWords,
  dishLines,
  headerWords,
  heldItem,
  onItWords,
  peopleOf,
  otherAllergyWords,
  ownerWords,
  refusalWords,
  refusedWords,
  routeWords,
  seatWhyWords,
  shownOpenAt,
  shownOpenOn,
  withoutClosedFirst,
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

describe('headerWords (sc-114607)', () => {
  it('names the table’s section after its covers', async () => {
    const onB = { covers: 2, section: { id: 's', name: 'Section B' } } as unknown as FloorTable;

    await i18n.changeLanguage('en');
    expect(headerWords(i18n.t, onB)).toBe('2 covers · Section B');
  });

  it('reads No section for a table on none, never a separator with nothing after it', async () => {
    const onNone = { covers: 2, section: null } as unknown as FloorTable;

    for (const locale of ['en', 'es', 'fr', 'pt']) {
      await i18n.changeLanguage(locale);
      const line = headerWords(i18n.t, onNone);

      expect(line).toContain(i18n.t('service.room.noSection'));
      expect(line).not.toMatch(/·\s*$/u);
    }
    await i18n.changeLanguage('pt');
    expect(headerWords(i18n.t, onNone)).toBe('2 convidados · Sem zona');
  });
});

describe('heldItem and peopleOf (sc-4026)', () => {
  it('names an item holding a guest, Chef’s choice for one with no name, and its key once the course drops it', async () => {
    await i18n.changeLanguage('en');

    expect(heldItem(i18n.t, { name: 'Plantain' }, 'plantain')).toBe('Plantain');
    expect(heldItem(i18n.t, { name: null }, 'chefs-choice')).toBe('Chef’s choice');
    expect(heldItem(i18n.t, undefined, 'plantain')).toBe('plantain');
  });

  it('lists people as the short unit list: commas in English, the locale’s own joiner elsewhere', () => {
    expect(peopleOf([{ name: 'Funmi Bakare' }, { name: 'Grace Udo' }], 'en')).toBe(
      'Funmi Bakare, Grace Udo',
    );
    expect(peopleOf([{ name: 'Ada' }, { name: 'Bisi' }, { name: 'Chidi' }], 'en')).toBe(
      'Ada, Bisi, Chidi',
    );
    expect(peopleOf([{ name: 'Ada' }, { name: 'Bisi' }], 'es')).toBe('Ada y Bisi');
  });
});

describe('onItWords (sc-114607)', () => {
  it('names the section and its people', async () => {
    const onB = {
      section: { id: 's', name: 'Section B' },
      people: [{ name: 'Ada' }, { name: 'Bisi' }],
    } as unknown as FloorTable;

    await i18n.changeLanguage('en');
    expect(onItWords(i18n.t, onB, 'en')).toBe('On it · Section B · Ada, Bisi');
  });

  it('reads No section for a table on none, with people and without', async () => {
    const nobody = { section: null, people: [] } as unknown as FloorTable;
    const ada = { section: null, people: [{ name: 'Ada' }] } as unknown as FloorTable;

    await i18n.changeLanguage('en');
    expect(onItWords(i18n.t, nobody, 'en')).toBe('On it · No section · Nobody on it');
    expect(onItWords(i18n.t, ada, 'en')).toBe('On it · No section · Ada');
    for (const locale of ['es', 'fr', 'pt']) {
      await i18n.changeLanguage(locale);

      expect(onItWords(i18n.t, nobody, locale)).toContain(i18n.t('service.room.noSection'));
      expect(onItWords(i18n.t, nobody, locale)).not.toMatch(/·\s*·/u);
    }
  });
});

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

describe('routeWords with and without a floor lead (sc-114607)', () => {
  const noLead = { ...read, floorLead: null } as FloorRead;
  const unstaffed = table();
  const noSection = { section: null, people: [] } as unknown as FloorTable;
  const staffed = table({ name: 'Ada' });
  const moment: RequestForm = { ...form, kind: 'moment' };
  const kinds: RequestForm[] = [form, { ...form, kind: 'other' }, { ...form, kind: 'plate' }];

  it('says who has a request at each route while Ifeoma leads the floor', async () => {
    await i18n.changeLanguage('en');
    for (const one of kinds) {
      expect(routeWords(i18n.t, read, staffed, one, 'en')).toBe(
        'Goes to Section B: Ada. Whoever takes it first has it.',
      );
      expect(routeWords(i18n.t, read, unstaffed, one, 'en')).toBe(
        'Goes to Ifeoma Nduka, floor lead. Nobody is on Section B.',
      );
      expect(routeWords(i18n.t, read, noSection, one, 'en')).toBe(
        'Goes to Ifeoma Nduka, floor lead.',
      );
    }
    expect(routeWords(i18n.t, read, unstaffed, moment, 'en')).toBe(
      'Goes to Ifeoma Nduka, floor lead.',
    );
  });

  it('names nobody and says who has it when nobody leads the floor', async () => {
    await i18n.changeLanguage('en');
    for (const one of kinds) {
      expect(routeWords(i18n.t, noLead, staffed, one, 'en')).toBe(
        'Goes to Section B: Ada. Whoever takes it first has it.',
      );
      expect(routeWords(i18n.t, noLead, unstaffed, one, 'en')).toBe(
        'Nobody is on Section B. Whoever on the floor takes it first has it.',
      );
      expect(routeWords(i18n.t, noLead, noSection, one, 'en')).toBe(
        'This table is not on a section. Whoever on the floor takes it first has it.',
      );
    }
    for (const where of [staffed, unstaffed, noSection])
      expect(routeWords(i18n.t, noLead, where, moment, 'en')).toBe(
        'Goes to whoever manages service, who marks it Done or declines it. Nobody takes it.',
      );
  });

  it('has each no-lead line in every language, with no blank name or section', async () => {
    const cases = [
      [unstaffed, form],
      [noSection, form],
      [unstaffed, moment],
    ] as const;
    await i18n.changeLanguage('en');
    const english = cases.map(([where, one]) => routeWords(i18n.t, noLead, where, one, 'en'));

    for (const locale of ['es', 'fr', 'pt']) {
      await i18n.changeLanguage(locale);
      cases.forEach(([where, one], at) => {
        const line = routeWords(i18n.t, noLead, where, one, locale);

        expect(line).not.toMatch(/service\.floor|\{\{| ,|\s\./);
        expect(line).not.toBe(english[at]);
      });
      expect(routeWords(i18n.t, noLead, unstaffed, form, locale)).toContain('Section B');
    }
  });
});

describe('ownerWords on a moment (sc-114607)', () => {
  const now = new Date('2026-11-29T20:12:00');
  const moment = {
    kind: 'moment',
    openedAt: '2026-11-29T20:00:00',
    takenBy: null,
  } as unknown as GuestRequestRead;
  const connected: Freshness = { state: 'connected', asOf: now };

  it('names the floor lead while one is set', async () => {
    await i18n.changeLanguage('en');
    expect(ownerWords(i18n.t, moment, read, connected, now, 'en')).toBe(
      'With Ifeoma Nduka, floor lead · open 12 min',
    );
  });

  it('says whoever manages service has it when nobody leads the floor, in every language', async () => {
    const noLead = { ...read, floorLead: null } as FloorRead;

    await i18n.changeLanguage('en');
    expect(ownerWords(i18n.t, moment, noLead, connected, now, 'en')).toBe(
      'With whoever manages service · open 12 min',
    );
    await i18n.changeLanguage('pt');
    expect(ownerWords(i18n.t, moment, noLead, connected, now, 'pt')).toBe(
      'Com quem gere o serviço · aberto há 12 min',
    );
    for (const locale of ['es', 'fr']) {
      await i18n.changeLanguage(locale);
      const line = ownerWords(i18n.t, moment, noLead, connected, now, locale);

      expect(line).not.toMatch(/service\.floor|\{\{| ,|whoever/);
      expect(line).toContain('12');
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

  it('says a refused take of a closed request was closed, by whom and when, whether or not somebody had taken it (sc-215491)', async () => {
    await i18n.changeLanguage('en');
    const kemi = { takenBy: { name: 'Kemi Bello', you: false }, takenAt: '2026-11-29T20:01:00' };
    const words = 'Not taken. Grace Udo closed this request at 20:23.';

    expect(refusalWords(i18n.t, done, 'takeClosed', 'en')).toBe(words);
    expect(refusalWords(i18n.t, { ...done, ...kemi }, 'takeClosed', 'en')).toBe(words);
    expect(refusalWords(i18n.t, open, 'takeClosed', 'en')).toBeNull();
    expect(refusalWords(i18n.t, declined, 'takeClosed', 'en')).toBeNull();
    expect(closedFirstByOther(declined, 'takeClosed')).toBe(false);
  });

  it('brings no closed-first notice back when a request taken first is closed later (sc-215491)', () => {
    const later = {
      ...done,
      id: 'later',
      table: 't4',
      takenBy: { name: 'Kemi Bello', you: false },
      takenAt: at,
    } as unknown as GuestRequestRead;
    const floor = { requests: [later] } as unknown as FloorRead;

    expect(closedFirstByOther(later, 'notTaken')).toBe(false);
    expect(shownOpenAt(floor, 't4', { later: 'notTaken' })).toEqual([]);
    expect(shownOpenAt(floor, 't4', { later: 'takeClosed' })).toHaveLength(1);
    expect(shownOpenOn(floor, 't4', { later: 'takeClosed' }, true)).toEqual([]);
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

  it.each([
    ['en', 'Someone'],
    ['es', 'Alguien'],
    ['fr', 'Quelqu’un'],
    ['pt', 'Alguém'],
  ])(
    'in %s says %s closed a request whose closer’s name was erased (sc-211459)',
    async (locale, someone) => {
      await i18n.changeLanguage(locale);
      const erased = (outcome: 'done' | 'declined') =>
        ({ closed: { outcome, by: null, at, reason: null } }) as unknown as GuestRequestRead;

      for (const outcome of ['done', 'declined'] as const)
        expect(closedWords(i18n.t, erased(outcome), locale)).toBe(
          `${i18n.t(`service.floor.requests.outcomes.${outcome}`)} · ${someone} · 20:23`,
        );

      const notice = refusalWords(i18n.t, erased('done'), 'notClosed', locale);
      expect(notice).toBe(
        i18n.t('service.floor.requests.notClosed', { name: someone, time: '20:23' }),
      );
      expect(notice).toContain(someone);
      expect(notice).toContain('20:23');
      expect(refusalWords(i18n.t, erased('declined'), 'takeClosed', locale)).toBe(
        i18n.t('service.floor.requests.notTakenClosed', { name: someone, time: '20:23' }),
      );
    },
  );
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

describe('cardActions (sc-4026)', () => {
  const plateRequest = (blocked: 'stage' | 'flag' | null) =>
    ({
      kind: 'plate',
      closed: null,
      canTake: true,
      canDone: true,
      canDecline: true,
      plate: {
        course: { id: 'c', name: 'Mains' },
        now: { name: 'Grilled fish', variant: null },
        next: { name: 'Vegetable stew', variant: null },
        flags: { allergens: [], allergenOther: null, diet: [], dietOther: null },
        blocked,
      },
    }) as unknown as GuestRequestRead;

  it('offers Decline only on a change of plate read blocked, with no Done and no I’ll do it', () => {
    expect(cardActions(plateRequest('flag'), undefined)).toEqual(['decline']);
    expect(cardActions(plateRequest('stage'), undefined)).toEqual(['decline']);
  });

  it('offers Decline only once a Done is refused as stage or flag, before the card is read again', () => {
    expect(cardActions(plateRequest(null), 'flag')).toEqual(['decline']);
    expect(cardActions(plateRequest(null), 'stage')).toEqual(['decline']);
  });

  it('keeps every button the API allows for any other line', () => {
    expect(cardActions(plateRequest(null), undefined)).toEqual(['take', 'done', 'decline']);
    expect(cardActions(plateRequest(null), 'offline')).toEqual(['take', 'done', 'decline']);
  });

  it('gives Next the same buttons as the panel and Floor (Decided, 8 Dec)', () => {
    const next = readFileSync(join('src', 'components', 'NextScreen.tsx'), 'utf8');

    expect(next).toContain('const actions = cardActions(request, line);');
    expect(next).toMatch(/\{actions\.includes\(press\) && \(\s*<PrimaryButton/u);
    expect(next).toMatch(/\{actions\.includes\('decline'\) && \(\s*<SecondaryButton/u);
  });
});

describe('withoutClosedFirst', () => {
  it('hands the same lines back when none is notClosed', () => {
    const lines = { a: 'offline', b: 'failed' } as const;

    expect(withoutClosedFirst(lines)).toBe(lines);
  });

  it('drops only the lines about a request closed first', () => {
    expect(
      withoutClosedFirst({ a: 'notClosed', c: 'takeClosed', b: 'closeFailed', add: 'offline' }),
    ).toEqual({
      b: 'closeFailed',
      add: 'offline',
    });
  });

  it('leaves nothing when every line is notClosed', () => {
    expect(withoutClosedFirst({ a: 'notClosed', b: 'notClosed' })).toEqual({});
  });
});

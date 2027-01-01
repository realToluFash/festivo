import { describe, expect, it } from 'vitest';

import { FIVE_PAIRS } from '../events/GuestAnswersModel.ts';
import { type RoomTable, done, roomSeed, take } from '../service/ServiceRoomModel.ts';
import { pageShownOf } from './overviewStagesPages.ts';
import { STAGE_STATES, cover, undoCover } from './overviewStagesRules.ts';
import { BARS, MANAGER, TOLD, VIEWER, staged, wentLive } from './overviewStagesSample.ts';
import {
  NO_VISIT,
  answeredIn,
  arrive,
  arrived,
  beginAgain,
  begun,
  begunAs,
  eventOf,
  keepVisit,
  kept,
  listGuests,
  listedIn,
  openListed,
  opened,
  roleLostIn,
  roomAsLeft,
  served,
  switched,
  switchesOf,
  tablesOf,
  toldFor,
  visitNow,
} from './overviewStagesVisit.ts';

const AT = TOLD.day.now;
const WEDDING = eventOf('day');
const GALA = eventOf('dayLarge');
const DINNER = eventOf('small');
const DRAFT = eventOf('setup');
const OTHER_READER = TOLD.dayThreeKinds.reader;

function names(visit: ReturnType<typeof begun>): string[] {
  return listedIn(visit).map((one) => one.told.event.name);
}

function coveredBar() {
  const moved = cover(TOLD.day.staff, 'ifeoma', 'Bar', AT);
  if (moved == null) throw new Error('Nobody was moved.');
  const told = { ...TOLD.day, staff: moved.staff };

  return { moved, told, bar: { words: 'Moved', move: moved.move, since: null } };
}

function table3(tables: readonly RoomTable[]) {
  return tables.find((one) => one.n === 3)?.requests ?? [];
}

describe('a visit keeps its work, by event', () => {
  it('keeps what a host answered for its own event until the visit begins again (sc-224230)', () => {
    const visit = answeredIn(begun('planning'), WEDDING, FIVE_PAIRS);

    expect(visit.answers[WEDDING]).toBe(FIVE_PAIRS);
    expect(visit.answers[GALA]).toBeUndefined();
    expect(arrived(visit, 'planning', null).visit.answers).toEqual({});
  });

  it('starts again when a state is opened by its own link, with nothing kept for any event', () => {
    const { told, bar } = coveredBar();
    const worked = served(
      switched(kept(begun('day'), WEDDING, { told, bar }), WEDDING, MANAGER, 'muted', true),
      WEDDING,
      roomSeed('weddingDinner').tables,
    );
    const again = arrived(worked, 'day', null);

    expect(again.fresh).toBe(true);
    expect(again.visit).toEqual(begun('day'));
    expect(again.seen).toEqual({ state: 'day', told: TOLD.day, bar: null, allOpen: false });
    expect([again.visit.switches, again.visit.service]).toEqual([{}, {}]);
    expect(begun('dayUndoLate').events[WEDDING]?.bar).toBe(BARS.dayUndoLate);
    expect(begun('dayAll').events[WEDDING]?.allOpen).toBe(true);
    expect(begun('dayMeal').now).toBe(TOLD.dayMeal.now);
  });

  it('opens an event again as it was left: the moves, the message with its Undo, and Show all', () => {
    const { moved, told, bar } = coveredBar();
    const left = kept(kept(begun('day'), WEDDING, { told, bar }), WEDDING, { allOpen: true });
    const back = arrived(left, 'setup', WEDDING);
    const move = back.seen.bar?.move;
    if (move == null) throw new Error('The Undo was not kept.');

    expect(back.fresh).toBe(false);
    expect(back.visit).toBe(left);
    expect(back.seen).toEqual({ state: 'day', told, bar, allOpen: true });
    expect(back.seen.told.staff.find((one) => one.id === 'ifeoma')?.station).toBe('Bar');
    expect(undoCover(back.seen.told.staff, move).staff).toEqual(
      undoCover(moved.staff, moved.move).staff,
    );
    expect(kept(left, WEDDING, { bar: null }).events[WEDDING]?.told).toBe(told);
  });

  it('opens a draft made live as Planning, with what its forms saved', () => {
    const draft = TOLD.setupEndedNoHost;
    const saved = {
      ...draft,
      replyBy: '2026-10-22',
      event: {
        ...draft.event,
        startsAt: '2026-11-05T18:00:00Z',
        endsAt: '2026-11-07T15:00:00Z',
        hosts: ['Adaeze Obi'],
        venue: { name: 'Guildhall', address: '', place: 'Guildhall, London' },
      },
    };
    const left = kept(begun('setupEndedNoHost'), DRAFT, { told: wentLive(saved) });
    const back = arrived(left, 'setup', DRAFT);
    const page = staged(back.seen.told);

    expect(staged(begun('setupEndedNoHost').events[DRAFT]?.told ?? draft).stage).toBe('setup');
    expect([back.fresh, back.seen.state, page.stage]).toEqual([
      false,
      'setupEndedNoHost',
      'planning',
    ]);
    expect([page.when, page.venue, page.event.hosts, page.replyBy]).toEqual([
      'Thu 5 to Sat 7 Nov · 18:00',
      'Guildhall, London',
      ['Adaeze Obi'],
      '2026-10-22',
    ]);
    expect(toldFor(left, 'setupEndedNoHost')).toBe(back.seen.told);
    expect(toldFor(left, 'setup')).toBe(TOLD.setup);
  });

  it('keeps two events apart: what is done on one is not seen on the other', () => {
    const { told, bar } = coveredBar();
    const both = opened(kept(begun('day'), WEDDING, { told, bar }), GALA);
    const gala = cover(
      TOLD.dayLarge.staff,
      TOLD.dayLarge.staff.find((one) => one.here)?.id ?? '',
      'Bar',
      AT,
    );
    const worked = served(
      switched(
        kept(both, GALA, { told: { ...TOLD.dayLarge, staff: gala?.staff ?? [] }, allOpen: true }),
        GALA,
        MANAGER,
        'guestsWrite',
        false,
      ),
      GALA,
      [],
    );

    expect(both.events[GALA]).toEqual({
      state: 'dayLarge',
      told: TOLD.dayLarge,
      bar: null,
      allOpen: false,
    });
    expect(worked.events[WEDDING]).toBe(both.events[WEDDING]);
    expect(worked.events[WEDDING]).toEqual({ state: 'day', told, bar, allOpen: false });
    expect(worked.events[GALA]?.told.staff).not.toEqual(TOLD.dayLarge.staff);
    expect(switchesOf(worked, WEDDING, MANAGER)).toEqual({ guestsWrite: true, muted: false });
    expect(switchesOf(worked, GALA, MANAGER)).toEqual({ guestsWrite: false, muted: false });
    expect([tablesOf(worked, WEDDING), tablesOf(worked, GALA)]).toEqual([null, []]);
    expect(arrived(worked, 'setup', GALA).seen).toBe(worked.events[GALA]);
    expect(arrived(worked, 'setup', WEDDING).seen).toBe(worked.events[WEDDING]);
  });

  it('starts again for an event the visit has not listed', () => {
    const visit = begun('day');

    expect(opened(visit, DINNER)).toBe(visit);
    expect(arrived(visit, 'planning', DINNER)).toEqual({
      visit: begun('planning'),
      seen: { state: 'planning', told: TOLD.planning, bar: null, allOpen: false },
      fresh: true,
    });
    expect(kept(visit, DINNER, { allOpen: true })).toBe(visit);
  });

  it('keeps Guests can write for the event, and Mute this event for the reader who set it', () => {
    const start = begun('day');
    const set = switched(
      switched(start, WEDDING, MANAGER, 'guestsWrite', false),
      WEDDING,
      MANAGER,
      'muted',
      true,
    );
    const both = switched(set, WEDDING, OTHER_READER, 'muted', true);

    expect(OTHER_READER.id).not.toBe(MANAGER.id);
    expect(OTHER_READER.edits).toBe(true);
    expect(switchesOf(start, WEDDING, MANAGER)).toEqual({ guestsWrite: true, muted: false });
    expect(switchesOf(set, WEDDING, MANAGER)).toEqual({ guestsWrite: false, muted: true });
    expect(switchesOf(set, WEDDING, OTHER_READER)).toEqual({ guestsWrite: false, muted: false });
    expect(switchesOf(set, GALA, MANAGER)).toEqual({ guestsWrite: true, muted: false });
    expect(
      switchesOf(switched(both, WEDDING, MANAGER, 'muted', false), WEDDING, OTHER_READER),
    ).toEqual({ guestsWrite: false, muted: true });
    expect(
      switchesOf(switched(both, WEDDING, OTHER_READER, 'guestsWrite', true), WEDDING, MANAGER),
    ).toEqual({ guestsWrite: true, muted: true });
    expect(toldFor(set, 'dayThreeKinds').reader).toBe(OTHER_READER);
    expect(new Set(Object.values(TOLD).map((one) => one.reader.id)).size).toBe(
      new Set(Object.values(TOLD).map((one) => one.reader)).size,
    );
  });

  it('keeps Service’s tables for the event: a request taken or closed stays so until a fresh start', () => {
    const seed = roomSeed('weddingDinner');
    const [open] = table3(seed.tables).filter((one) => one.closed == null);
    if (open == null) throw new Error('Table 3 has no open request.');
    const taken = take(seed, open.id);
    const closed = done(taken, open.id);
    const visit = served(served(begun('dayMeal'), WEDDING, taken.tables), WEDDING, closed.tables);
    const again = roomAsLeft(roomSeed('weddingDinner'), tablesOf(visit, WEDDING));

    expect(tablesOf(begun('dayMeal'), WEDDING)).toBeNull();
    expect(roomAsLeft(seed, null)).toBe(seed);
    expect(
      table3(taken.tables)
        .filter((one) => one.id === open.id)
        .map((one) => [one.owner, one.closed]),
    ).toEqual([[seed.viewer, undefined]]);
    expect(again.tables).toEqual(closed.tables);
    expect(table3(again.tables).find((one) => one.id === open.id)).toMatchObject({
      closed: { outcome: 'Done' },
    });
    expect({ ...again, tables: seed.tables }).toEqual(seed);
    expect(tablesOf(visit, GALA)).toBeNull();
    expect(roomAsLeft(seed, tablesOf(arrived(visit, 'dayMeal', null).visit, WEDDING))).toBe(seed);
  });

  it('keeps two weddings on one date apart as each is opened, left and opened again (sc-190512)', () => {
    const TOBE = eventOf('setupTobe');
    const both = ['Adaeze & Tunde’s wedding', 'Adaeze & Tobe’s wedding'];
    const tunde = arrived(NO_VISIT, 'setup', null);
    const tobe = arrived(tunde.visit, 'setup', TOBE);
    const edited = kept(tobe.visit, TOBE, { told: wentLive(tobe.seen.told) });
    const back = arrived(edited, 'setup', DRAFT);
    const again = arrived(back.visit, 'setup', TOBE);

    expect([tunde, tobe, back, again].map(({ seen }) => seen.told.event.name)).toEqual([
      ...both,
      ...both,
    ]);
    expect([names(tunde.visit), names(begun('setupTobe'))]).toEqual([both, both.toReversed()]);
    expect([back, again].map(({ seen }) => seen.told.event.status)).toEqual(['draft', 'live']);
    expect(
      new Set([DRAFT, TOBE].map((id) => again.visit.events[id]?.told.event.startsAt)).size,
    ).toBe(1);
  });

  it.each(STAGE_STATES)('keeps one reader on every event a visit from %s lists', (state) => {
    const start = begun(state);
    const { reader } = TOLD[state];

    for (const { told } of listedIn(start)) {
      const { seen, visit } = arrived(start, state, told.event.id);

      expect(seen.told.reader).toBe(reader);
      expect(listedIn(visit).map((one) => one.told.reader)).toEqual(
        listedIn(visit).map(() => reader),
      );
    }
  });

  it.each(['setupEndedView', 'planningUnsentView'] as const)(
    'gives a viewer from %s the other wedding’s draft to view, with nothing to press',
    (state) => {
      const { seen, visit } = arrived(begun(state), state, eventOf('setupTobe'));
      const { stage, setUp } = staged(seen.told);

      expect(names(visit)).toEqual(['Adaeze & Tunde’s wedding', 'Adaeze & Tobe’s wedding']);
      expect(seen.told.reader).toBe(VIEWER);
      expect([stage, setUp?.step]).toEqual(['setup', null]);
      expect([...(setUp?.needed ?? []), ...(setUp?.canWait ?? [])].map(({ to }) => to)).toEqual([
        null,
        null,
      ]);
    },
  );

  it('leaves the same person reading once their role is refused, and begun as before', () => {
    const was = switched(begun('planning'), WEDDING, MANAGER, 'muted', true);
    const now = roleLostIn(was, WEDDING);
    const { told } = now.events[WEDDING]!;

    expect(pageShownOf(told)).toMatchObject({ edits: false, manage: [] });
    expect(switchesOf(now, WEDDING, told.reader).muted).toBe(true);
    expect(begunAs(now.events[WEDDING]!)).toBe(begunAs(was.events[WEDDING]!));
    expect(roleLostIn(now, WEDDING)).toBe(now);
  });

  it('lists the visit’s events at its one minute, each as it was left', () => {
    const { told, bar } = coveredBar();
    const day = kept(begun('day'), WEDDING, { told, bar });

    expect(names(NO_VISIT)).toEqual([]);
    expect(names(day)).toEqual(['Adaeze & Tunde’s wedding', 'Winter charity gala']);
    expect(listedIn(day)[0]?.told).toBe(told);
    expect(names(opened(day, GALA))).toEqual(names(day));
    expect(names(begun('dayLarge'))).toEqual(['Winter charity gala', 'Adaeze & Tunde’s wedding']);
    expect(names(begun('dayMeal'))).toEqual(['Adaeze & Tunde’s wedding']);
    expect(names(begun('small'))).toEqual(['Chidi’s 40th birthday dinner']);
    expect(names(begun('planning'))).toEqual(['Adaeze & Tunde’s wedding']);
    expect(listedIn(day).every((one) => one.told.now === day.now)).toBe(true);
    expect(listGuests(listedIn(day))).toEqual({
      [WEDDING]: { invited: 156, coming: 118, replied: 142 },
      [GALA]: { invited: 500, coming: 431, replied: 459 },
    });
    expect(listGuests(listedIn(begun('setup')))).toEqual({});
  });
});

describe('an event opened from a list of events', () => {
  const LIST = { state: 'twoOn' };
  const as = (name: string, now = '2026-11-05T19:10:00.000Z') => {
    const event = { ...TOLD.small.event, id: name, name };
    const first = { ...TOLD.small, event, now, arrived: 38 };

    return { ...{ state: 'day' as const, told: first, first, bar: null, allOpen: false } };
  };

  it('joins what was opened from the same list, and lists those alone', () => {
    arrive('day', null);
    openListed(LIST, as('dinner'));
    expect(names(visitNow())).toEqual(['dinner']);
    openListed(LIST, as('wedding', TOLD.day.now));

    expect(names(visitNow())).toEqual(['dinner', 'wedding']);
    openListed({ ...LIST }, as('dinner'));
    expect(names(visitNow())).toEqual(['dinner']);
  });

  it('is as it was left, at the minute it is pressed at', () => {
    openListed(LIST, as('dinner'));
    const { told } = visitNow().events.dinner!;
    keepVisit(kept(visitNow(), 'dinner', { told: { ...told, replyBy: '2026-11-01' } }));
    const later = as('dinner', '2026-11-05T19:36:00.000Z');
    openListed(LIST, { ...later, first: { ...later.first, arrived: 47 } });

    expect(visitNow().events.dinner?.told).toMatchObject({
      ...{ replyBy: '2026-11-01', arrived: 47, now: '2026-11-05T19:36:00.000Z' },
    });
  });

  it('is begun again as the list had it, where another demo has begun the visit since', () => {
    const { first } = openListed(LIST, as('dinner'));
    arrive('planning', null);

    expect(beginAgain('day', first).told.event.name).toBe('dinner');
    expect(names(visitNow())).toEqual(['dinner']);
    expect(beginAgain('planning', undefined).told).toBe(TOLD.planning);
  });

  it('tells the pages behind This event of the event itself', () => {
    openListed(LIST, as('dinner'));

    expect(toldFor(visitNow(), 'day', 'dinner').event.name).toBe('dinner');
    expect(toldFor(visitNow(), 'day', 'gone')).toBe(TOLD.day);
  });
});

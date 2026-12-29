import { describe, expect, it } from 'vitest';

import {
  type Pad,
  type Step,
  canChange,
  offering,
  padActed,
  padOf,
  ringedChairs,
} from './seatingPad.ts';
import { padAnswered } from './seatingPadAnswers.ts';
import { padBarOf } from './seatingPadBar.ts';
import { nothingSaid } from './seatingPadSaid.ts';
import { padPlayed, padStartOf } from './seatingPadStates.ts';
import { EVERYWHERE, NO_SECTION, placesShown } from './seatingRoomFilter.ts';
import { placeAt } from './seatingRoomRules.ts';
import { ROW, SINGLE, TOP, WEDDING, guestId, table } from './seatingRoomSample.ts';
import { elsewhere, floorOf } from './seatingRoomStates.ts';
import { namesIn, speechIn } from './seatingRoomWords.ts';

const AMAKA = guestId('Amaka Eze');
const PARTY = guestId('Adebayo Ogunlesi');
const MARTA = guestId('Marta Silva');
const HALIMA = guestId('Halima Yusuf');
const at = (n: number, seat: number) => ({ kind: 'table', id: table(n), seat }) as const;
const room = (more = {}) => padOf(floorOf(WEDDING, more));
const TRAY: Step = { act: 'tray', open: true };
const pick = (id: string): Step => ({ act: 'pick', guestId: id });
const tap = (placeId: string): Step => ({ pad: 'tapPlace', placeId });
const seatOf = (pad: Pad, id: string) =>
  pad.floor.plan?.guests.find((guest) => guest.id === id)?.seat ?? null;
const mishap = (pad: Pad, kind: 'fails' | 'lost'): Pad => ({
  ...pad,
  floor: { ...pad.floor, mishap: kind },
});
const answers = (pad: Pad) => padAnswered(pad, namesIn(speechIn('en')));

describe('what a tap does', () => {
  it('chooses a table, and lets go of it on the second tap or on the floor', () => {
    const chosen = padPlayed(room(), tap(TOP));
    expect(chosen).toMatchObject({ chosen: TOP, open: { kind: 'item', page: 'actions' } });
    expect(padPlayed(chosen, tap(TOP))).toMatchObject({ chosen: null, open: null });
    expect(padPlayed(chosen, { pad: 'tapFloor' })).toMatchObject({ chosen: null, open: null });
  });

  it('seats the guest who is picked, at a table or in the chair', () => {
    const picked = padPlayed(room(), TRAY, pick(AMAKA));
    expect(seatOf(padPlayed(picked, tap(table(3))), AMAKA)).toEqual(at(3, 9));
    expect(seatOf(padPlayed(picked, { pad: 'tapChair', chair: at(3, 10) }), AMAKA)).toEqual(
      at(3, 10),
    );
  });

  it('keeps the pick over the floor and over a landmark', () => {
    const picked = padPlayed(room(), TRAY, pick(AMAKA), { pad: 'tapFloor' });
    expect(picked.floor.picked).toBe(AMAKA);
    expect(seatOf(picked, AMAKA)).toBeNull();
  });

  it('asks before two guests change places', () => {
    const asked = padPlayed(
      room(),
      { act: 'move', guestId: HALIMA },
      { pad: 'tapChair', chair: at(3, 4) },
    );
    expect(asked.floor.swap).toEqual({ first: MARTA, second: HALIMA });
    const swapped = padPlayed(asked, { act: 'swap' });
    expect(seatOf(swapped, HALIMA)).toEqual(at(3, 4));
    expect(seatOf(swapped, MARTA)).toEqual(at(5, 1));
  });

  it('lets go of the ring with the card, when something else is opened', () => {
    const open = padPlayed(room(), { pad: 'tapChair', chair: at(3, 4) });
    expect(open.floor.marks).toHaveLength(1);
    const others: Step[] = [
      TRAY,
      { pad: 'toggle', what: 'add' },
      { pad: 'mode', mode: 'seat' },
      { pad: 'view', view: 'list' },
    ];
    for (const step of others) expect(padPlayed(open, step).floor.marks).toEqual([]);
  });

  it('says what a held or an unusable chair is, with somebody picked or not', () => {
    const picked = padPlayed(room(), TRAY, pick(AMAKA));
    for (const pad of [room(), picked])
      for (const chair of [at(5, 8), at(10, 10)])
        expect(padPlayed(pad, { pad: 'tapChair', chair }).open).toEqual({ kind: 'chair', chair });
  });
});

describe('the ring on the intended chair', () => {
  const FLOOR: Step = { pad: 'tapFloor' };
  const chairTap = (n: number, seat: number): Step => ({ pad: 'tapChair', chair: at(n, seat) });
  const picked = () => padStartOf('chair-picked', 'en').pad;
  const failed = () => padStartOf('seat-failed', 'en').pad;

  it('stays on the chair chosen first while another is looked at, however its card closes', () => {
    const looking = padPlayed(picked(), chairTap(3, 4));
    expect(ringedChairs(looking)).toEqual([at(3, 9), at(3, 4)]);
    const closes: Step[] = [
      FLOOR,
      chairTap(3, 4),
      { pad: 'shut' },
      { pad: 'toggle', what: 'key' },
      { pad: 'mode', mode: 'seat' },
    ];
    for (const close of closes) expect(ringedChairs(padPlayed(looking, close))).toEqual([at(3, 9)]);
    expect(seatOf(padPlayed(looking, FLOOR, pick(AMAKA)), AMAKA)).toEqual(at(3, 9));
  });

  it('stays on the chair that was not saved, for Try again', () => {
    const looking = padPlayed(failed(), chairTap(5, 8));
    expect(looking.open).toEqual({ kind: 'chair', chair: at(5, 8) });
    for (const close of [FLOOR, chairTap(5, 8), { pad: 'shut' } as const]) {
      const closed = padPlayed(looking, close);
      expect(ringedChairs(closed)).toEqual([at(3, 9)]);
      expect(seatOf(padPlayed(closed, { act: 'retry' }), AMAKA)).toEqual(at(3, 9));
    }
  });

  it('stays while a table is looked at', () => {
    const looking = padPlayed(picked(), tap(table(4)));
    expect(looking.chosen).toBe(table(4));
    for (const pad of [looking, padPlayed(looking, FLOOR), padPlayed(looking, tap(table(4)))])
      expect(ringedChairs(pad)).toEqual([at(3, 9)]);
  });

  it('goes with Cancel, and when the guest is sent to a table instead', () => {
    expect(ringedChairs(padPlayed(picked(), { act: 'cancel' }))).toEqual([]);
    expect(ringedChairs(padPlayed(failed(), { act: 'cancel' }))).toEqual([]);
    expect(ringedChairs(padActed(failed(), tap(table(5))))).toEqual([]);
  });

  it('leaves no ring on a chair that was only looked at', () => {
    const looking = padPlayed(room(), TRAY, pick(AMAKA), chairTap(5, 8));
    expect(ringedChairs(looking)).toEqual([at(5, 8)]);
    expect(ringedChairs(padPlayed(looking, FLOOR))).toEqual([]);
  });
});

describe('an intended seat that a layout save takes away', () => {
  const remove: Step = { pad: 'save', change: { kind: 'delete', id: table(3) } };
  const unusable: Step = { pad: 'mark', chair: at(3, 9) };
  const fewer: Step = {
    pad: 'save',
    change: { kind: 'table', id: table(3), changes: { seats: 8 } },
  };
  const chosen = () => padStartOf('chair-picked', 'en').pad;
  const failed = () => padStartOf('seat-failed', 'en').pad;
  const short = () => padStartOf('party-short', 'en').pad;
  const wordsOf = (pad: Pad) => padBarOf(speechIn('en'), pad, { room: 910, scale: 1 })?.words;
  const GONE = 'That seat is no longer available. Choose another seat.';

  it.each<[string, () => Pad, Step, string | null]>([
    ['the chosen chair is marked unusable', chosen, unusable, null],
    ['the chosen chair’s table gets fewer seats', chosen, fewer, null],
    ['the table of a seat not saved is deleted', failed, remove, AMAKA],
    ['the seat not saved is marked unusable', failed, unusable, AMAKA],
    ['the table that was short is deleted', short, remove, PARTY],
  ])('is let go and said to be gone when %s', (_, from, step, picked) => {
    const pad = padPlayed(from(), step);
    expect(pad.floor).toMatchObject({ chair: null, failed: null, short: null, picked });
    expect(ringedChairs(pad)).toEqual([]);
    expect(wordsOf(pad)).toBe(GONE);
  });

  it('says who lost their seats when the chosen chair’s table is deleted with nobody picked', () => {
    const pad = padPlayed(chosen(), remove);
    expect(pad.floor).toMatchObject({ chair: null, picked: null });
    expect(ringedChairs(pad)).toEqual([]);
    expect(wordsOf(pad)).toBe('Table 3 deleted. 8 guests are back in Without a seat.');
  });

  it('seats the guest who is still picked in the next chair that is tapped', () => {
    const pad = padPlayed(failed(), remove, { pad: 'tapChair', chair: at(5, 9) });
    expect(seatOf(pad, AMAKA)).toEqual(at(5, 9));
  });

  it('leaves the pick alone while its chair still stands', () => {
    const others: Step[] = [
      { pad: 'save', change: { kind: 'delete', id: table(5) } },
      { pad: 'mark', chair: at(3, 10) },
    ];
    for (const other of others) {
      expect(padPlayed(chosen(), other).floor.chair).toEqual(at(3, 9));
      expect(padPlayed(failed(), other).floor.failed).not.toBeNull();
    }
  });
});

describe('a guest let go over the room', () => {
  const guests = padPlayed(room(), TRAY);
  const dropped = (on: Extract<Step, { pad: 'drop' }>['on']) =>
    padPlayed(guests, { pad: 'drop', guestId: AMAKA, on });

  it('takes a table’s first free chair, or the chair under the finger', () => {
    expect(seatOf(dropped({ kind: 'place', placeId: table(3) }), AMAKA)).toEqual(at(3, 9));
    expect(seatOf(dropped({ kind: 'chair', placeId: table(3), seat: 10 }), AMAKA)).toEqual(
      at(3, 10),
    );
  });

  it('stays picked over the floor, and over a taken chair asks for the swap', () => {
    expect(dropped({ kind: 'floor' }).floor.picked).toBe(AMAKA);
    expect(dropped({ kind: 'chair', placeId: table(3), seat: 4 }).floor.swap).toEqual({
      first: MARTA,
      second: AMAKA,
    });
  });
});

describe('a party and a table that is short', () => {
  const short = padStartOf('party-short', 'en').pad;

  it('is asked at the table that was pressed, and stays picked', () => {
    expect(short.floor.short).toMatchObject({ free: 1, party: 2 });
    expect(short.floor.picked).toBe(PARTY);
  });

  it('can seat the lead alone, or be let go', () => {
    expect(seatOf(padPlayed(short, { act: 'seatJust', placeId: null }), PARTY)).toEqual(at(3, 10));
    expect(padPlayed(short, { act: 'cancel' }).floor).toMatchObject({ short: null, picked: null });
  });

  it('is offered only the tables where all of them fit', () => {
    const offered = offering(short);
    expect(offered.has(table(3))).toBe(false);
    expect(offered.has(table(5))).toBe(true);
    expect(offered.has(table(1))).toBe(false);
  });
});

describe('the views', () => {
  it('keeps a pick while the guests close, and seats from Tables and List', () => {
    const picked = padPlayed(room(), TRAY, pick(AMAKA), { pad: 'view', view: 'tables' });
    expect(picked.floor).toMatchObject({ tray: false, picked: AMAKA });
    expect(seatOf(padPlayed(picked, tap(table(6))), AMAKA)).toEqual(at(6, 5));
  });

  it('opens the guests in the room, whichever view asked', () => {
    const list = padPlayed(room(), { pad: 'view', view: 'list' }, tap(TOP), { pad: 'seatGuests' });
    expect(list).toMatchObject({ view: 'room', mode: 'seat', chosen: null, floor: { tray: true } });
  });

  it('lets go of a table the filter takes out of the list, and not of one that only fades', () => {
    const garden: Step = { pad: 'shows', shows: { section: 'garden' } };
    expect(padPlayed(room(), tap(TOP), garden).chosen).toBe(TOP);
    expect(padPlayed(room(), { pad: 'view', view: 'list' }, tap(TOP), garden).chosen).toBeNull();
  });

  it('shows a seat past the filter, and leaves the filter on', () => {
    const shown = padStartOf('show-filtered', 'en').pad;
    expect(shown).toMatchObject({
      past: table(3),
      shows: { section: 'garden' },
      sight: { kind: 'places', ids: [table(3)] },
      floor: { marks: [at(3, 4)], tray: true, sheet: null },
    });
  });
});

describe('a section with nothing to show', () => {
  const { t } = speechIn('en');
  const shows = (section: string | null, show: Pad['shows']['show'] = 'all'): Step => ({
    pad: 'shows',
    shows: { show, section },
  });
  const inTables = (...steps: Step[]) =>
    padPlayed(room(), { pad: 'view', view: 'tables' }, ...steps);
  const said = ({ floor: { plan }, shows: filter }: Pad) => {
    expect(placesShown(plan!, filter)).toEqual([]);

    return nothingSaid(t, plan!, filter);
  };
  const loose = (id: string, sectionId: string | null = null): Step => ({
    pad: 'save',
    change: { kind: 'table', id, changes: { sectionId } },
  });

  it('is said to be empty when it is new, whichever way of showing is chosen', () => {
    const added = inTables({
      pad: 'save',
      change: { kind: 'addSection', name: 'Terrace', colour: 'rose' },
    });
    const { id } = added.floor.plan!.sections.at(-1)!;
    for (const show of ['all', 'space', 'full'] as const)
      expect(said(padPlayed(added, shows(id, show)))).toBe('No tables, rows or seats here yet.');
  });

  it('speaks of its own seats, not of the room’s', () => {
    const full = inTables(loose(table(1)), shows(NO_SECTION, 'space'));
    expect(said(full)).toBe('No seats are free here.');
    const free = inTables(loose(TOP), shows(NO_SECTION, 'full'));
    expect(said(free)).toBe('Nothing is full here yet.');
  });

  it('goes back to every section once nothing stands outside them all', () => {
    const none = inTables(loose(TOP), shows(NO_SECTION));
    expect(placesShown(none.floor.plan!, none.shows)).toHaveLength(1);
    const lasts: Step[] = [
      loose(TOP, 'garden'),
      { pad: 'save', change: { kind: 'delete', id: TOP } },
    ];
    for (const last of lasts) expect(padPlayed(none, last).shows).toEqual(EVERYWHERE);
    expect(padPlayed(none, loose(table(1)), loose(TOP, 'garden')).shows.section).toBe(NO_SECTION);
  });

  it('goes back to every section when the one chosen is deleted', () => {
    const garden = inTables(shows('garden', 'full'));
    const gone = padPlayed(garden, {
      pad: 'save',
      change: { kind: 'deleteSection', id: 'garden' },
    });
    expect(gone.shows).toEqual({ show: 'full', section: null });
  });

  it.each<[string, Step, object]>([
    [
      'refused',
      { pad: 'save', change: { kind: 'section', id: 'garden', name: 'Lawn', colour: 'rose' } },
      { said: { kind: 'notSaved' } },
    ],
    ['made', { act: 'unseat', guestId: HALIMA }, { failed: null }],
  ])('goes back when somebody else deleted it, once a save is %s', (_, save, floor) => {
    const garden = inTables(shows('garden'));
    const deleted = {
      ...garden,
      floor: elsewhere(garden.floor, (plan) => ({
        ...plan,
        sections: plan.sections.filter(({ id }) => id !== 'garden'),
        tables: plan.tables.map((one) =>
          one.sectionId === 'garden' ? { ...one, sectionId: null } : one,
        ),
      })),
    };
    expect(padPlayed(deleted, save)).toMatchObject({ shows: EVERYWHERE, floor });
  });
});

describe('arranging', () => {
  it('adds a shape where the floor is tapped, and chooses it', () => {
    const placing = padPlayed(room(), { pad: 'add', what: 'round' });
    expect(placing.placing).toBe('round');
    const added = padPlayed(placing, { pad: 'putAt', at: [1200, 1025] });
    expect(added.placing).toBeNull();
    expect(placeAt(added.floor.plan!, added.chosen!)?.one).toMatchObject({
      name: 'Table 11',
      xCm: 1200,
      yCm: 1025,
    });
  });

  it('puts a row and a seat in at once, and says so', () => {
    const row = padPlayed(room(), { pad: 'add', what: 'row' });
    expect(row.floor.said).toEqual({ kind: 'added', tableId: row.chosen });
    expect(placeAt(row.floor.plan!, row.chosen!)?.one).toMatchObject({ label: 'A', seats: 10 });
    const seat = padPlayed(room(), { pad: 'add', what: 'seat' });
    expect(placeAt(seat.floor.plan!, seat.chosen!)?.one).toMatchObject({ name: 'Seat 1' });
  });

  it('says a copy found a free space only where one was free', () => {
    const copy: Step = { pad: 'save', change: { kind: 'duplicate', id: TOP } };
    const turned: Step = {
      pad: 'save',
      change: { kind: 'table', id: TOP, changes: { rotation: 45 } },
    };
    expect(padPlayed(room(), copy).floor.said).toMatchObject({ kind: 'added' });
    const over = padPlayed(room(), turned, copy);
    expect(over.floor.plan?.tables).toHaveLength(12);
    expect(over.floor.said).toBeNull();
  });

  it('says how many go back when a table is deleted or its seats are cleared', () => {
    const deleted = padStartOf('deleted', 'en').pad;
    expect(deleted.floor.said).toMatchObject({
      kind: 'deleted',
      place: { id: table(3) },
      guests: 8,
    });
    expect(deleted).toMatchObject({ ask: null, chosen: null });
    const cleared = padPlayed(room(), tap(table(5)), {
      pad: 'save',
      change: { kind: 'clear', id: table(5) },
    });
    expect(cleared.floor.said).toMatchObject({ kind: 'cleared' });
    expect(seatOf(cleared, HALIMA)).toBeNull();
    expect(seatOf(padPlayed(cleared, { act: 'undo' }), HALIMA)).toEqual(at(5, 1));
  });

  it('keeps a name that is taken in its field, with why', () => {
    const page = padPlayed(room(), tap(table(3)), { pad: 'page', page: 'rename' });
    expect(padPlayed(page, { pad: 'rename', name: ' table 4 ' }).open).toMatchObject({
      page: 'rename',
      problem: { kind: 'nameTaken' },
    });
    expect(padPlayed(page, { pad: 'rename', name: ' ' }).open).toMatchObject({
      problem: { kind: 'blank' },
    });
    const renamed = padPlayed(page, { pad: 'rename', name: 'Aunties' });
    expect(renamed.open).toMatchObject({ page: 'actions', problem: null });
    expect(placeAt(renamed.floor.plan!, table(3))?.one).toMatchObject({ name: 'Aunties' });
  });

  it('refuses a room that cuts tables off, and counts them', () => {
    expect(padStartOf('settings-refused', 'en').pad.settings).toMatchObject({
      refused: { widthCm: 1000, lengthCm: 1500 },
      draft: { width: '10', length: '15' },
    });
  });

  it('marks a chair at a table, in a row and on its own', () => {
    const { pad } = padStartOf('row-and-seat', 'en');
    const marked = (chair: Extract<Step, { pad: 'mark' }>['chair']) =>
      placeAt(padPlayed(pad, { pad: 'mark', chair }).floor.plan!, chair.id)?.one;
    expect(marked(at(3, 9))).toMatchObject({ unusableSeats: [9] });
    expect(marked({ kind: 'row', id: ROW, seat: 5 })).toMatchObject({ unusableSeats: [5] });
    expect(marked({ kind: 'seat', id: SINGLE, seat: 1 })).toMatchObject({ unusable: false });
  });
});

describe('a save on its way', () => {
  it('cannot be cancelled, and nothing else is sent beside it', () => {
    const sending = padActed(padPlayed(room(), TRAY, pick(AMAKA)), tap(table(3)));
    expect(canChange(sending)).toBe(false);
    expect(padActed(sending, { act: 'cancel' })).toBe(sending);
    expect(padActed(sending, { pad: 'save', change: { kind: 'clear', id: TOP } })).toBe(sending);
    expect(seatOf(answers(sending), AMAKA)).toEqual(at(3, 9));
  });

  it('keeps Room settings and a delete’s question open until the answer', () => {
    const { pad } = padStartOf('settings', 'en');
    const saving = padActed(padPlayed(pad, { pad: 'draft', draft: { width: '25' } }), {
      pad: 'saveRoom',
      locale: 'en',
    });
    expect(padActed(saving, { pad: 'settings', draft: null })).toBe(saving);
    expect(answers(saving)).toMatchObject({ settings: null });
    const asked = padActed(padStartOf('delete-ask', 'en').pad, { pad: 'delete' });
    expect(padActed(asked, { pad: 'ask', ask: null })).toBe(asked);
  });
});

describe('a save that did not get through', () => {
  const form = () => {
    const { pad } = padStartOf('settings', 'en');

    return padPlayed(pad, {
      pad: 'section',
      form: { id: null, name: 'Terrace', colour: 'rose' },
    });
  };
  const sends: Step = { pad: 'saveSection' };

  it('is sent again under its own key, so a section is added once', () => {
    const failed = padPlayed(mishap(form(), 'lost'), sends);
    expect(failed.settings?.failed).not.toBeNull();
    const again = padPlayed(failed, sends);
    expect(again.settings).toMatchObject({ failed: null, section: null });
    expect(again.floor.plan?.sections.map((one) => one.name)).toContain('Terrace');
    expect(again.floor.plan?.sections).toHaveLength(4);
  });

  it('is a new save once the form has changed', () => {
    const failed = padPlayed(mishap(form(), 'fails'), sends);
    const changed = padActed(
      padPlayed(failed, { pad: 'draftSection', form: { name: 'Patio' } }),
      sends,
    );
    expect(changed.saving?.key).not.toBe(failed.settings?.failed?.key);
    expect(answers(changed).floor.plan?.sections.at(-1)?.name).toBe('Patio');
  });

  it('leaves the picked guest and the chair, for Try again', () => {
    const { pad } = padStartOf('seat-failed', 'en');
    expect(pad.floor).toMatchObject({ picked: AMAKA, marks: [at(3, 9)], sheet: null });
    expect(seatOf(padPlayed(pad, { act: 'retry' }), AMAKA)).toEqual(at(3, 9));
  });
});

describe('the connection', () => {
  it('stops every change while it is gone, and finds the chair taken when it is back', () => {
    const off = padPlayed(room(), { act: 'online', online: false });
    expect(padPlayed(off, { pad: 'add', what: 'row' })).toEqual(off);
    const { pad } = padStartOf('pick-cleared', 'en');
    expect(pad.floor).toMatchObject({ said: { kind: 'seatGone' }, chair: null, tray: true });
    expect(pad.sight).toEqual({ kind: 'places', ids: [table(3)] });
  });
});

import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type WaitingParty, floorItems } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { sheetChairs } from './seatingActs.ts';
import { type ListRow, listRows, tabRows } from './seatingList.ts';
import {
  LIST_EMPTY,
  chairOffer,
  focusAfter,
  listSeatedWords,
  listShapeWords,
  openAfterView,
  pickBar,
  refusalBy,
  revealBy,
  revealInColumn,
  stillOpen,
  toggledRow,
} from './seatingListOpen.ts';

function guest(id: string, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: id,
    leadId: null,
    position: Number(id.replace(/\D/gu, '')) || 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...over,
  };
}

function table(id: string, seats: number, x: number, unusable: number[] = []) {
  return {
    id,
    name: id,
    sectionId: null,
    shape: 'round' as const,
    seats,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: x,
    yCm: 200,
    unusableSeats: unusable,
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
  };
}

function plan(guests: SeatingGuest[], unusable: number[] = []): SeatingPlan {
  return {
    id: 'p',
    roomName: null,
    widthCm: 2400,
    lengthCm: 1800,
    version: 1,
    changedBy: null,
    sharing: { sharedAt: null, shareBy: null },
    sections: [],
    tables: [table('t1', 2, 300, unusable), table('t2', 2, 700), table('t3', 2, 1100)],
    rows: [],
    singleSeats: [],
    features: [],
    withoutSection: { tables: 3, rows: 0, singleSeats: 0, seats: 6 },
    guests,
    proposal: null,
    counts: { sections: 0, tables: 3, rows: 0, singleSeats: 0, seatedGuests: 0 },
  };
}

const at = (id: string, seat: number) => ({ id, seat, kind: 'table' as const });
const t = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key} ${JSON.stringify(values)}`) as unknown as TFunction;
const ids = (rows: readonly ListRow[]) => rows.map((row) => row.id);
const amaka: WaitingParty = { lead: guest('g9'), companions: [] };

describe('opening a row', () => {
  it('opens a closed row, closes the open one, and opening another closes the first', () => {
    expect(toggledRow(null, 't1')).toBe('t1');
    expect(toggledRow('t1', 't1')).toBeNull();
    expect(toggledRow('t1', 't2')).toBe('t2');
  });

  it('closes the open row when View switches away and back, and keeps it on the same View', () => {
    expect(openAfterView('t6', 'list', 'tables')).toBeNull();
    expect(openAfterView(null, 'tables', 'list')).toBeNull();
    expect(openAfterView('t6', 'list', 'list')).toBe('t6');
  });
});

describe('the pick bar while a party is picked', () => {
  it('stays with a short row’s party line in place, and its Cancel closes that line', () => {
    expect(pickBar({ kind: 'short', inPlace: true })).toEqual({ shown: true, cancelCloses: true });
  });

  it('stays with a tablet’s swap choice in the room, and its Cancel closes it (sc-187723)', () => {
    expect(pickBar({ kind: 'swap', inPlace: true })).toEqual({ shown: true, cancelCloses: true });
  });

  it('shows with nothing open, and its Cancel closes nothing', () => {
    expect(pickBar(null)).toEqual({ shown: true, cancelCloses: false });
  });

  it('gives way to a sheet over the room, the short row’s sheet included', () => {
    expect(pickBar({ kind: 'short' }).shown).toBe(false);
    expect(pickBar({ kind: 'place' }).shown).toBe(false);
    expect(pickBar({ kind: 'move' }).shown).toBe(false);
    expect(pickBar({ kind: 'swap' }).shown).toBe(false);
  });
});

describe('what a chair on an open row offers', () => {
  const offer = (over: Partial<Parameters<typeof chairOffer>[0]>) =>
    chairOffer({
      state: 'empty',
      guestId: null,
      party: null,
      editable: true,
      chosen: false,
      ...over,
    });

  it('with a guest picked: Seat here on an Empty chair, Swap on a Taken one, Being moved on their own', () => {
    expect(offer({ party: amaka }).pill).toBe('seat');
    expect(offer({ party: amaka, state: 'taken', guestId: 'g1' }).pill).toBe('swap');
    expect(offer({ party: amaka, state: 'taken', guestId: 'g9' }).pill).toBe('beingMoved');
    expect(offer({ party: amaka, state: 'unusable' }).pill).toBeNull();
    expect(offer({ party: amaka, state: 'held', guestId: 'g2' }).pill).toBeNull();
    expect(offer({ party: amaka }).choosable).toBe(false);
  });

  it('with nobody picked: a chair is chosen, and once chosen offers the Seats sheet actions', () => {
    expect(offer({}).choosable).toBe(true);
    expect(offer({}).acts).toEqual([]);
    expect(offer({ state: 'taken', guestId: 'g1', chosen: true }).acts).toEqual([
      'unseat',
      'move',
      'mark',
    ]);
    expect(offer({ chosen: true }).acts).toEqual(['mark']);
    expect(offer({ state: 'unusable', chosen: true }).acts).toEqual(['mark']);
    expect(offer({ state: 'held', guestId: 'g2', chosen: true }).acts).toEqual(['mark']);
  });

  it('offline, a picked guest’s Seat here and Swap stay in place, to be drawn off (sc-5034)', () => {
    expect(offer({ party: amaka, editable: false })).toEqual({
      pill: 'seat',
      choosable: false,
      acts: [],
    });
    expect(
      offer({ party: amaka, state: 'taken', guestId: 'g1', editable: false, chosen: true }),
    ).toEqual({ pill: 'swap', choosable: false, acts: [] });
  });

  it('without seating.manage, or offline with nobody picked, a chair is plain text', () => {
    for (const over of [{}, { state: 'taken' as const, chosen: true }])
      expect(offer({ ...over, editable: false })).toEqual({
        pill: null,
        choosable: false,
        acts: [],
      });
  });
});

describe('an open row through a change to the plan', () => {
  const full = plan([guest('g1', { seat: at('t1', 1) }), guest('g2', { seat: at('t1', 2) })]);
  const free = plan([guest('g1', { seat: at('t1', 1) })]);
  const space = (p: SeatingPlan) => ids(tabRows(listRows(p), 'space'));
  const fullTab = (p: SeatingPlan) => ids(tabRows(listRows(p), 'full'));

  it('stays open while its row is still on the tab', () => {
    const before = { tab: 'all' as const, ids: ids(listRows(free)) };

    expect(stillOpen({ open: 't1', before, now: { ...before, ids: ids(listRows(full)) } })).toEqual(
      { open: 't1', focus: null },
    );
  });

  it('closes a row the planner fills on With space, and a screen reader moves to the next row', () => {
    expect(
      stillOpen({
        open: 't1',
        before: { tab: 'space', ids: space(free) },
        now: { tab: 'space', ids: space(full) },
      }),
    ).toEqual({ open: null, focus: 't2' });
  });

  it('closes a row given a free seat on Full; with none left the reader goes to the empty line', () => {
    expect(
      stillOpen({
        open: 't1',
        before: { tab: 'full', ids: fullTab(full) },
        now: { tab: 'full', ids: fullTab(free) },
      }),
    ).toEqual({ open: null, focus: LIST_EMPTY });
  });

  it('closes a row marked unusable full on With space', () => {
    const marked = plan([guest('g1', { seat: at('t1', 1) })], [2]);

    expect(
      stillOpen({
        open: 't1',
        before: { tab: 'space', ids: space(free) },
        now: { tab: 'space', ids: space(marked) },
      }).open,
    ).toBeNull();
  });

  it('an Undo puts the row back on its tab closed', () => {
    const after = stillOpen({
      open: 't1',
      before: { tab: 'space', ids: space(free) },
      now: { tab: 'space', ids: space(full) },
    });

    expect(
      stillOpen({
        open: after.open,
        before: { tab: 'space', ids: space(full) },
        now: { tab: 'space', ids: space(free) },
      }),
    ).toEqual({ open: null, focus: null });
    expect(space(free)).toContain('t1');
  });

  it('closes a row left behind by a tab switch, moving nobody', () => {
    expect(
      stillOpen({
        open: 't1',
        before: { tab: 'full', ids: fullTab(full) },
        now: { tab: 'space', ids: space(full) },
      }),
    ).toEqual({ open: null, focus: null });
  });

  it('closes a deleted row and opens no other in its place', () => {
    expect(
      stillOpen({
        open: 't2',
        before: { tab: 'all', ids: ['t1', 't2', 't3'] },
        now: { tab: 'all', ids: ['t1', 't3'] },
      }),
    ).toEqual({ open: null, focus: 't3' });
  });
});

describe('an open row when the plan is read again', () => {
  const mine = plan([guest('g1', { seat: at('t1', 1) })]);
  const theirs = plan([guest('g1', { seat: at('t1', 1) }), guest('g7', { seat: at('t1', 2) })]);
  const chairsOf = (p: SeatingPlan, id: string) =>
    sheetChairs(p, listRows(p).find((row) => row.id === id) as ListRow).map((chair) => [
      chair.seat,
      chair.state,
      chair.guest?.id ?? null,
    ]);

  it('after a refused action, stays open and its chair shows the colleague’s guest', () => {
    const before = { tab: 'all' as const, ids: ids(listRows(mine)) };

    expect(chairsOf(mine, 't1')).toEqual([
      [1, 'taken', 'g1'],
      [2, 'empty', null],
    ]);
    expect(
      stillOpen({ open: 't1', before, now: { tab: 'all', ids: ids(listRows(theirs)) } }),
    ).toEqual({ open: 't1', focus: null });
    expect(chairsOf(theirs, 't1')).toEqual([
      [1, 'taken', 'g1'],
      [2, 'taken', 'g7'],
    ]);
  });

  it('back online, closes a row the plan read again took off With space, opening no other', () => {
    const space = (p: SeatingPlan) => ids(tabRows(listRows(p), 'space'));

    expect(
      stillOpen({
        open: 't1',
        before: { tab: 'space', ids: space(mine) },
        now: { tab: 'space', ids: space(theirs) },
      }),
    ).toEqual({ open: null, focus: 't2' });
  });

  it('back online, stays open on With space while the row still has a free seat', () => {
    const space = (p: SeatingPlan) => ids(tabRows(listRows(p), 'space'));
    const empty = plan([]);

    expect(
      stillOpen({
        open: 't1',
        before: { tab: 'space', ids: space(empty) },
        now: { tab: 'space', ids: space(mine) },
      }),
    ).toEqual({ open: 't1', focus: null });
  });
});

describe('where a screen reader goes', () => {
  it('to the next row, the one before when it was last, or the empty line', () => {
    expect(focusAfter(['a', 'b', 'c'], ['a', 'c'], 'b')).toBe('c');
    expect(focusAfter(['a', 'b', 'c'], ['a', 'b'], 'c')).toBe('b');
    expect(focusAfter(['a'], [], 'a')).toBe(LIST_EMPTY);
  });
});

describe('the columns in the desk’s words', () => {
  it('names a row by its seats and a table by its shape', () => {
    const rows = listRows(plan([]));
    const item = floorItems(plan([]))[0]!;

    expect(listShapeWords(t, rows[0]!)).toBe('seating.shapeRound');
    expect(
      listShapeWords(t, {
        ...rows[0]!,
        item: { kind: 'row', one: { ...item.one, seats: 6, label: 'A' } } as ListRow['item'],
      }),
    ).toBe('seating.rowOf {"count":6}');
  });

  it('seats two names, then how many more, or Nobody yet', () => {
    const row = listRows(plan([]))[0]!;

    expect(listSeatedWords(t, 'en', row)).toBe('seating.listNobodyYet');
    expect(listSeatedWords(t, 'en', { ...row, seated: ['Ada', 'Ben'] })).toBe('Ada and Ben');
    expect(listSeatedWords(t, 'en', { ...row, seated: ['Ada', 'Ben', 'Cleo'] })).toBe(
      'seating.listAndMore {"names":"Ada, Ben","count":1}',
    );
  });
});

describe('showing what a tap opens under a row', () => {
  const pane = { y: 100, height: 600 };
  const at = (y: number, height = 80, tapped = y - 44) =>
    revealBy({ pane, top: 140, opened: { y, height }, gap: 12, tapped });

  it('does not scroll when it shows whole already', () => {
    expect(at(400)).toBe(0);
  });

  it('scrolls by the least that shows it whole', () => {
    expect(at(650)).toBe(650 + 80 + 12 - 700);
  });

  it('never takes the line tapped under the bar', () => {
    expect(at(320, 500)).toBe(320 - 44 - 240);
  });

  it('measures from the top of the line tapped, however tall it is', () => {
    expect(at(400, 500, 300)).toBe(300 - 240);
  });
});

describe('showing a refused field and its error (sc-214522)', () => {
  const sight = { y: 100, height: 400 };
  const at = (y: number, height = 120) => refusalBy({ sight, field: { y, height }, gap: 12 });

  it('does not scroll when both show already, up to either edge', () => {
    expect(at(100)).toBe(0);
    expect(at(380)).toBe(0);
  });

  it('scrolls up to a field above what is showing, or cut by its top', () => {
    expect(at(-300)).toBe(-412);
    expect(at(90)).toBe(-22);
  });

  it('scrolls down to an error below what is showing', () => {
    expect(at(450)).toBe(450 + 120 + 12 - 500);
  });

  it('keeps both in where little is spare', () => {
    expect(at(150, 390)).toBe(150 + 390 + 5 - 500);
    expect(at(50, 390)).toBe(50 - 5 - 100);
  });

  it('shows the error’s end where both are taller than the room', () => {
    expect(at(120, 450)).toBe(120 + 450 - 500);
    expect(at(-200, 450)).toBe(-250);
  });
});

describe('showing it in a List whose column scrolls too (sc-203931)', () => {
  const column = { y: 100, height: 449 };
  const pane = { y: 240, height: 560 };
  const at = (y: number, tapped = y - 44, from = pane) =>
    revealInColumn({
      column,
      pane: from,
      top: 16,
      opened: { y, height: 80 },
      gap: 12,
      tapped,
    });

  it('scrolls neither when it is on the screen already', () => {
    expect(at(400)).toEqual({ column: 0, pane: 0 });
  });

  it('scrolls the column for what fits the List but is below the screen', () => {
    expect(at(600)).toEqual({ column: 600 + 80 + 12 - 549, pane: 0 });
  });

  it('scrolls the List for the rest once its foot is in the column', () => {
    expect(at(760)).toEqual({ column: 800 - 549, pane: 760 + 80 + 12 - 800 });
  });

  it('never takes the line tapped above the column', () => {
    expect(at(700, 200)).toEqual({ column: 100, pane: 0 });
  });

  it('leaves the column alone when the List’s foot is in it', () => {
    expect(at(500, 456, { y: -20, height: 560 })).toEqual({ column: 0, pane: 500 + 80 + 12 - 540 });
  });
});

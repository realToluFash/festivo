import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type SeatCard,
  acceptableSeatRows,
  clearedSeatRows,
  discardedSeatRow,
  pendingSeatRows,
  seatCardHandled,
  seatCardOf,
  seatChipsOf,
  seatGroupChip,
  seatNamesAt,
  seatPlanLine,
  isAssistantsProposal,
  seatOfferOf,
  settledSeatOutcome,
  settledSeatRows,
  shownSeatRows,
  undoneSeatRows,
  withAssistSeats,
  withSeatRows,
} from './seatProposal.ts';

function guest(id: string, name: string | null, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: name,
    leadId: null,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...over,
  };
}

function plan(guests: SeatingGuest[], proposal: SeatingPlan['proposal'] = null): SeatingPlan {
  return {
    tables: [
      { id: 't4', name: 'Table 4' },
      { id: 't8', name: 'Table 8' },
    ],
    guests,
    proposal,
  } as unknown as SeatingPlan;
}

const DRAFTING = {
  on: true,
  includedLeft: 12,
  includedTotal: 100,
  creditsPerDraft: 13,
  creditsLeft: 240,
  backOn: null,
};

const TOOLS = { tools: ['propose_seats'], drafting: DRAFTING };

const AMAKA = [
  guest('amaka', 'Amaka Eze', { groupName: 'Family' }),
  guest('amaka2', null, { leadId: 'amaka', groupName: 'Family' }),
  guest('amaka3', null, { leadId: 'amaka', groupName: 'Family' }),
];
const FRIENDS = [
  guest('ines', 'Inês Duarte', { groupName: 'Friends' }),
  guest('rui', 'Rui Duarte', { leadId: 'ines', groupName: 'Friends' }),
];
const MARTA = guest('marta', 'Marta Silva');

function say(key: string, args?: Record<string, unknown>): string {
  if (key === 'seatAssist.plusUnnamed') return `${String(args?.names)} + ${String(args?.count)}`;
  if (key === 'seatAssist.guestsOf')
    return `${String(args?.count)} guest${args?.count === 1 ? '' : 's'} of ${String(args?.name)}`;
  if (key === 'seatAssist.guests')
    return `${String(args?.count)} guest${args?.count === 1 ? '' : 's'}`;
  if (key === 'seatAssist.planFor')
    return `A plan for ${String(args?.n)} of ${String(args?.count)}`;
  return key;
}

function refs(ids: string[]) {
  return Object.fromEntries(ids.map((id) => [`g${id}`, { guestId: id, name: id }]));
}

function card(): SeatCard {
  const everyone = [...AMAKA, ...FRIENDS, MARTA];

  return seatCardOf(
    { interactionId: 'i1', references: refs(everyone.map((one) => one.id)) },
    {
      callId: 'c1',
      args: {
        notPlaced: [
          { guests: ['gmarta'], reason: 'No table near an exit.' },
          { guests: ['gines'], reason: 'placed after all' },
        ],
      },
    },
    {
      parts: [
        { tableId: 't8', seat: 5, guest: 'gamaka', why: 'Five free together.', stamp: 's8' },
        { tableId: 't8', seat: 6, guest: 'gamaka2', why: 'Five free together.', stamp: 's8' },
        { tableId: 't4', seat: 1, guest: 'gines', why: 'Two side by side.', stamp: 's4' },
        { tableId: 't8', seat: 7, guest: 'gamaka3', why: 'Five free together.', stamp: 's8' },
        { tableId: 't4', seat: 2, guest: 'grui', why: 'Two side by side.', stamp: 's4' },
      ],
      leftOut: [{ part: { guests: ['gmarta'], tableId: 't4' }, reason: 'they aren’t coming' }],
    },
    plan(everyone),
  );
}

it('includes a seated lead’s unnamed companions in the denominator while they still have proposed seats', () => {
  const seat = { kind: 'table', id: 't8', seat: 1 } as const;
  const guests = AMAKA.map((one) => (one.id === 'amaka' ? { ...one, seat } : one));
  const ids = ['amaka2', 'amaka3'];
  const proposal = seatCardOf(
    { interactionId: 'i1', references: refs(ids) },
    { callId: 'c1', args: {} },
    {
      parts: ids.map((id, index) => ({
        tableId: 't8',
        seat: index + 2,
        guest: `g${id}`,
        why: 'Two free together.',
        stamp: 's8',
      })),
    },
    plan(guests),
  );

  expect(proposal).toMatchObject({ planned: 2, sent: 2 });
  expect(seatPlanLine(say, proposal!)).toBe('A plan for 2 of 2');
  expect(seatOfferOf({ manage: true, tools: TOOLS, plan: plan(guests) })).toBe('chips');
});

describe('the seating offer (sc-3993)', () => {
  it('is Explains only without seating.manage, whatever the plan', () => {
    expect(seatOfferOf({ manage: false, tools: TOOLS, plan: plan(AMAKA) })).toBe('explainsOnly');
  });

  it('gives way to Nobody to seat, an Auto-seat proposal, and Questions only', () => {
    const seated = AMAKA.map((one) => ({
      ...one,
      seat: { kind: 'table', id: 't1', seat: 1 },
    })) as unknown as SeatingGuest[];
    const auto = { by: 'Priya', at: '', tables: [], leftOver: [] };

    expect(seatOfferOf({ manage: true, tools: TOOLS, plan: plan(seated) })).toBe('nobody');
    expect(seatOfferOf({ manage: true, tools: TOOLS, plan: plan(AMAKA, auto) })).toBe('autoHas');
    expect(
      seatOfferOf({
        manage: true,
        tools: { ...TOOLS, drafting: { ...DRAFTING, on: false } },
        plan: plan(AMAKA),
      }),
    ).toBe('questionsOnly');
    expect(seatOfferOf({ manage: true, tools: { ...TOOLS, tools: [] }, plan: plan(AMAKA) })).toBe(
      'questionsOnly',
    );
    expect(seatOfferOf({ manage: true, tools: TOOLS, plan: plan(AMAKA) })).toBe('chips');
  });

  it('names the group with the most coming without a seat, a tie to the first by name', () => {
    expect(seatGroupChip([...AMAKA, ...FRIENDS], 'en')).toBe('Family');
    expect(
      seatGroupChip(
        [
          ...FRIENDS,
          guest('zed', 'Zed', { groupName: 'Work' }),
          guest('x', 'X', { groupName: 'Work', leadId: 'zed' }),
        ],
        'en',
      ),
    ).toBe('Friends');
    expect(seatGroupChip([MARTA], 'en')).toBeNull();
    expect(seatChipsOf(null)).toEqual(['everyone', 'fill']);
    expect(seatChipsOf('Family')).toEqual(['everyone', 'group', 'fill']);
  });
});

describe('the card (sc-3993)', () => {
  it('groups the parts by table in their order, and leaves anyone placed out of Not placed', () => {
    const made = card();

    expect(made.rows.map((row) => [row.tableId, row.people, row.stamp, row.why])).toEqual([
      ['t8', 3, 's8', 'Five free together.'],
      ['t4', 2, 's4', 'Two side by side.'],
    ]);
    expect(made.notPlaced).toEqual([
      { guestIds: ['marta'], names: ['marta'], reason: 'No table near an exit.' },
    ]);
    expect(made.leftOut[0]?.reason).toBe('they aren’t coming');
    expect(made.sent).toBe(6);
    expect(made.over).toBe(false);
  });

  it('seats the companions the answer did not name, by the guests the result names', () => {
    const made = seatCardOf(
      { interactionId: 'i1', references: refs(['amaka']) },
      { callId: 'c1', args: {} },
      {
        parts: [
          { tableId: 't8', seat: 5, guest: 'gamaka', why: 'Family.', stamp: 's8' },
          { tableId: 't8', seat: 6, guest: 'g7', why: 'Family.', stamp: 's8' },
          { tableId: 't8', seat: 7, guest: 'g8', why: 'Family.', stamp: 's8' },
        ],
        leftOut: [],
        about: {
          guests: {
            gamaka: { guestId: 'amaka', name: 'Amaka Eze' },
            g7: { guestId: 'amaka2', name: '' },
            g8: { guestId: 'amaka3', name: '' },
          },
        },
      },
      plan(AMAKA),
    );

    expect(made.rows.map((row) => row.seats.map((one) => one.guestId))).toEqual([
      ['amaka', 'amaka2', 'amaka3'],
    ]);
  });

  it('counts each party’s unnamed companions after the guest they came with', () => {
    const chidi = [
      guest('chidi', 'Chidi Okeke'),
      guest('ngozi', 'Ngozi Okeke', { leadId: 'chidi' }),
      guest('chidi2', null, { leadId: 'chidi' }),
    ];
    const imran = guest('imran', 'Imran Ali');
    const seated = plan([...AMAKA, ...chidi, imran]);
    const namesOf = (ids: string[]) =>
      seatNamesAt(
        say as never,
        'en',
        seated,
        { names: {} } as unknown as SeatCard,
        {
          seats: ids.map((guestId) => ({ guestId })),
        } as never,
      );

    expect(namesOf(['amaka', 'amaka2', 'amaka3', 'imran'])).toBe('Amaka + 2 and Imran');
    expect(namesOf(['imran', 'amaka', 'amaka2', 'amaka3'])).toBe('Imran and Amaka + 2');
    expect(namesOf(['amaka', 'amaka2', 'amaka3', 'chidi', 'ngozi', 'chidi2'])).toBe(
      'Amaka + 2, Chidi + 1 and Ngozi',
    );
  });

  it('counts the unnamed places of a household without its named guest as theirs, by full name (sc-5223)', () => {
    const chief = { leadId: 'chief', household: 'Chief Okonkwo-Williams' };
    const household = plan([
      guest('ifeoma', 'Ifeoma Okonkwo', chief),
      guest('kamsi', 'Kamsi Okonkwo', chief),
      guest('place1', null, chief),
      guest('place2', null, chief),
      guest('imran', 'Imran Ali'),
    ]);
    const namesOf = (ids: string[]) =>
      seatNamesAt(
        say as never,
        'en',
        household,
        { names: {} } as unknown as SeatCard,
        { seats: ids.map((guestId) => ({ guestId })) } as never,
      );

    expect(namesOf(['imran', 'place1', 'place2'])).toBe(
      'Imran and 2 guests of Chief Okonkwo-Williams',
    );
    expect(namesOf(['place1', 'place2'])).toBe('2 guests of Chief Okonkwo-Williams');
    expect(namesOf(['place1', 'ifeoma', 'kamsi', 'imran'])).toBe(
      'Ifeoma, Kamsi, 1 guest of Chief Okonkwo-Williams and Imran',
    );
  });

  it('counts a guest’s companions as theirs, by full name, once that guest is seated elsewhere', () => {
    const seatedAlone = plan([
      { ...AMAKA[0], seat: { kind: 'table', id: 't1', seat: 1 } } as unknown as SeatingGuest,
      ...AMAKA.slice(1),
      guest('lucia', 'Lucía Pérez'),
    ]);

    expect(
      seatNamesAt(
        say as never,
        'en',
        seatedAlone,
        { names: {} } as unknown as SeatCard,
        { seats: ['amaka2', 'amaka3', 'lucia'].map((guestId) => ({ guestId })) } as never,
      ),
    ).toBe('2 guests of Amaka Eze and Lucía');
  });

  it('keeps an accepted row’s companions as their guest’s once the plan no longer lists them, or has not loaded', () => {
    const made = { ...card(), names: { amaka: 'Amaka Eze', amaka2: '', amaka3: '' } };
    const sent = acceptableSeatRows(made, plan([...AMAKA, ...FRIENDS, MARTA]), ['t8']);
    const accepted = settledSeatRows(made, sent, ['t8'], []);
    const row = accepted.rows.find((one) => one.tableId === 't8') as SeatCard['rows'][number];
    const namesIn = (now: SeatingPlan | null) =>
      seatNamesAt(say as never, 'en', now, accepted, row);

    expect(namesIn(plan([...AMAKA.slice(0, 2), ...FRIENDS, MARTA]))).toBe('Amaka + 2');
    expect(namesIn(plan([AMAKA[0] as SeatingGuest, ...FRIENDS, MARTA]))).toBe('Amaka + 2');
    expect(namesIn(null)).toBe('Amaka + 2');
  });

  it('counts companions it cannot place without a name to follow, never “of” nobody', () => {
    const saved = { names: { imran: 'Imran Ali' } } as unknown as SeatCard;

    expect(
      seatNamesAt(say as never, 'en', null, saved, {
        seats: ['imran', 'amaka2', 'amaka3'].map((guestId) => ({ guestId })),
      } as never),
    ).toBe('Imran and 2 guests');
  });

  it('says to ask again for the rest over 500', () => {
    const many = Array.from({ length: 501 }, (_, at) => guest(`m${at}`, `M ${at}`));
    const over = seatCardOf(
      { interactionId: 'i', references: {} },
      { callId: 'c', args: {} },
      { parts: [], leftOut: [] },
      plan(many),
    );

    expect(over.sent).toBe(500);
    expect(over.over).toBe(true);
  });

  it('draws its dashed seats only while the event has no Auto-seat proposal', () => {
    const made = card();
    const drawn = withAssistSeats(plan([...AMAKA, ...FRIENDS, MARTA]), made);

    expect(isAssistantsProposal(drawn.proposal)).toBe(true);
    expect(drawn.proposal?.tables.map((one) => one.seats.length)).toEqual([3, 2]);

    const auto = { by: 'Priya', at: '', tables: [], leftOver: [] };
    expect(withAssistSeats(plan(AMAKA, auto), made).proposal).toBe(auto);
  });

  it('loses a guest seated, removed or no longer coming, and a row left with nobody', () => {
    const made = card();
    const now = plan([
      ...AMAKA.slice(0, 2),
      { ...FRIENDS[0], reply: 'maybe' } as SeatingGuest,
      FRIENDS[1] as SeatingGuest,
      { ...MARTA, seat: { kind: 'table', id: 't1', seat: 1 } } as unknown as SeatingGuest,
    ]);

    expect(shownSeatRows(made, now).map((row) => [row.tableId, row.people])).toEqual([['t8', 2]]);
  });

  it('records accepted, partly accepted, stale-refused or discarded once settled', () => {
    const made = card();
    const live = plan([...AMAKA, ...FRIENDS, MARTA]);
    const at = (t8: SeatCard['rows'][number]['at'], t4: typeof t8, refused = false) =>
      withSeatRows(made, (row) =>
        row.tableId === 't8' ? { ...row, at: t8 } : { ...row, at: t4, refused },
      );

    expect(settledSeatOutcome(made, live)).toBeNull();
    expect(settledSeatOutcome(at('accepted', 'accepted'), live)).toBe('accepted');
    expect(settledSeatOutcome(at('accepted', 'discarded'), live)).toBe('partly_accepted');
    expect(settledSeatOutcome(at('discarded', 'cleared', true), live)).toBe('stale_refused');
    expect(settledSeatOutcome(at('discarded', 'cleared'), live)).toBe('discarded');
    expect(settledSeatOutcome({ ...made, ended: true }, live)).toBe('discarded');
  });
});

describe('Accept, Discard and Undo on the card (sc-3993, sc-147449)', () => {
  const live = plan([...AMAKA, ...FRIENDS, MARTA]);
  const ats = (now: SeatCard) => now.rows.map((row) => [row.tableId, row.at, row.refused ?? false]);

  it('sends one table’s pending row, or every pending row for Accept all, never a refused one', () => {
    const made = card();
    const refused = withSeatRows(made, (row) =>
      row.tableId === 't4' ? { ...row, at: 'stale', refused: true } : row,
    );

    expect(acceptableSeatRows(made, live, ['t4']).map((row) => row.tableId)).toEqual(['t4']);
    expect(acceptableSeatRows(made, live, null).map((row) => row.tableId)).toEqual(['t8', 't4']);
    expect(acceptableSeatRows(refused, live, null).map((row) => row.tableId)).toEqual(['t8']);
    expect(acceptableSeatRows({ ...made, ended: true }, live, null)).toEqual([]);
  });

  it('accepts a row with the seats it was sent, and leaves a refused row on the card as stale', () => {
    const made = card();
    const sent = acceptableSeatRows(made, live, null);
    const settled = settledSeatRows(made, sent, ['t4'], ['t8']);

    expect(ats(settled)).toEqual([
      ['t8', 'stale', true],
      ['t4', 'accepted', false],
    ]);
    expect(settled.rows[1]?.seats).toEqual(sent[1]?.seats);
    expect(pendingSeatRows(settled, live).map((row) => row.tableId)).toEqual(['t8']);
  });

  it('accepts with the seats as sent, not a guest who left the row since the card was made', () => {
    const made = card();
    const now = plan([...AMAKA.slice(0, 2), ...FRIENDS, MARTA]);
    const sent = acceptableSeatRows(made, now, ['t8']);
    const settled = settledSeatRows(made, sent, ['t8'], []);

    expect(settled.rows[0]?.people).toBe(2);
    expect(settled.rows[0]?.seats.map((one) => one.guestId)).toEqual(['amaka', 'amaka2']);
  });

  it('leaves a row it did not send, or one no longer pending, as it was', () => {
    const made = card();
    const sent = acceptableSeatRows(made, live, ['t4']);
    const discarded = discardedSeatRow(made, sent[0] as SeatCard['rows'][number]);

    expect(ats(settledSeatRows(made, sent, ['t8'], []))).toEqual(ats(made));
    expect(ats(settledSeatRows(discarded, sent, ['t4'], []))).toEqual(ats(discarded));
  });

  it('discards one row with the count it showed, and the card’s Discard clears every pending or refused row', () => {
    const made = card();
    const sent = acceptableSeatRows(made, live, null);
    const settled = settledSeatRows(made, sent, ['t4'], []);
    const one = discardedSeatRow(made, { ...(sent[0] as SeatCard['rows'][number]), people: 2 });

    expect(ats(one)).toEqual([
      ['t8', 'discarded', false],
      ['t4', 'pending', false],
    ]);
    expect(one.rows[0]?.people).toBe(2);
    expect(seatCardHandled(made)).toBe(false);
    expect(seatCardHandled(one)).toBe(true);

    const refused = settledSeatRows(made, sent, [], ['t8']);
    const cleared = clearedSeatRows(refused, pendingSeatRows(refused, live), 'Discarded.');
    expect(ats(cleared)).toEqual([
      ['t8', 'cleared', true],
      ['t4', 'cleared', false],
    ]);
    expect(cleared.said).toBe('Discarded.');
    expect(ats(clearedSeatRows(settled, [], 'Rest.'))).toEqual([
      ['t8', 'cleared', false],
      ['t4', 'accepted', false],
    ]);
  });

  it('keeps the first line as the card arrived through a guest seated by a colleague, Accept all, Undo and Discard, while Accept all counts who is still proposed', () => {
    const made = card();
    const colleagueSeated = plan([
      ...AMAKA.slice(0, 2),
      { ...AMAKA[2], seat: { kind: 'table', id: 't1', seat: 2 } } as unknown as SeatingGuest,
      ...FRIENDS,
      MARTA,
    ]);
    const acceptAll = (now: SeatCard) =>
      acceptableSeatRows(now, colleagueSeated, null).reduce((sum, row) => sum + row.people, 0);
    const line = (now: SeatCard) => seatPlanLine(say as never, now);

    expect(line(made)).toBe('A plan for 5 of 6');
    expect(acceptAll(made)).toBe(4);

    const sent = acceptableSeatRows(made, colleagueSeated, null);
    const accepted = settledSeatRows(made, sent, ['t8', 't4'], []);
    expect(line(accepted)).toBe('A plan for 5 of 6');
    expect(acceptAll(accepted)).toBe(0);

    const undone = undoneSeatRows(accepted, ['t8']);
    expect(line(undone)).toBe('A plan for 5 of 6');
    expect(acceptAll(undone)).toBe(2);

    expect(line(clearedSeatRows(undone, pendingSeatRows(undone, colleagueSeated), 'Rest.'))).toBe(
      'A plan for 5 of 6',
    );
    expect(line(discardedSeatRow(made, sent[0] as SeatCard['rows'][number]))).toBe(
      'A plan for 5 of 6',
    );
  });

  it('keeps a guest’s companions proposed, as theirs, once that guest is seated by hand elsewhere, and sends only them', () => {
    const made = card();
    const amakaSeated = plan([
      { ...AMAKA[0], seat: { kind: 'table', id: 't1', seat: 1 } } as unknown as SeatingGuest,
      ...AMAKA.slice(1),
      ...FRIENDS,
      MARTA,
    ]);
    const t8 = shownSeatRows(made, amakaSeated).find((row) => row.tableId === 't8');

    expect(t8?.people).toBe(2);
    expect(seatNamesAt(say as never, 'en', amakaSeated, made, t8 as never)).toBe(
      '2 guests of Amaka Eze',
    );
    expect(
      acceptableSeatRows(made, amakaSeated, ['t8']).flatMap((row) =>
        row.seats.map((one) => one.guestId),
      ),
    ).toEqual(['amaka2', 'amaka3']);
  });

  it('reads a card saved before it kept its count with the guests in its rows', () => {
    const { planned: _, ...saved } = card();

    expect(seatPlanLine(say as never, saved)).toBe('A plan for 5 of 6');
  });

  it('puts the tables an Accept seated back to pending on Undo, and nothing else', () => {
    const made = card();
    const sent = acceptableSeatRows(made, live, null);
    const settled = settledSeatRows(made, sent, ['t4', 't8'], []);
    const undone = undoneSeatRows(settled, ['t4']);

    expect(ats(undone)).toEqual([
      ['t8', 'accepted', false],
      ['t4', 'pending', false],
    ]);
    expect(
      ats(undoneSeatRows(discardedSeatRow(made, sent[1] as SeatCard['rows'][number]), ['t4'])),
    ).toEqual([
      ['t8', 'pending', false],
      ['t4', 'discarded', false],
    ]);
  });
});

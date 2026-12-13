import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  type SeatCard,
  cardOf,
  chipsOf,
  groupChip,
  isAssistants,
  offerOf,
  settledOutcome,
  shownRows,
  withAssistSeats,
  withRows,
} from './seatAssist.ts';
import { backOnWords, costWords } from './assistantParts.ts';

const t = i18next.t.bind(i18next);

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

function refs(ids: string[]) {
  return Object.fromEntries(ids.map((id) => [`g${id}`, { guestId: id, name: id }]));
}

function card(): SeatCard {
  const everyone = [...AMAKA, ...FRIENDS, MARTA];

  return cardOf(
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

describe('the seating offer (sc-3993)', () => {
  it('is Explains only without seating.manage, whatever the plan', () => {
    expect(offerOf({ manage: false, tools: TOOLS, plan: plan(AMAKA) })).toBe('explainsOnly');
  });

  it('gives way to Nobody to seat, an Auto-seat proposal, and Questions only', () => {
    const seated = AMAKA.map((one) => ({
      ...one,
      seat: { kind: 'table', id: 't1', seat: 1 },
    })) as unknown as SeatingGuest[];
    const auto = { by: 'Priya', at: '', tables: [], leftOver: [] };

    expect(offerOf({ manage: true, tools: TOOLS, plan: plan(seated) })).toBe('nobody');
    expect(offerOf({ manage: true, tools: TOOLS, plan: plan(AMAKA, auto) })).toBe('autoHas');
    expect(
      offerOf({
        manage: true,
        tools: { ...TOOLS, drafting: { ...DRAFTING, on: false } },
        plan: plan(AMAKA),
      }),
    ).toBe('questionsOnly');
    expect(offerOf({ manage: true, tools: { ...TOOLS, tools: [] }, plan: plan(AMAKA) })).toBe(
      'questionsOnly',
    );
    expect(offerOf({ manage: true, tools: TOOLS, plan: plan(AMAKA) })).toBe('chips');
  });

  it('names the group with the most coming without a seat, a tie to the first by name', () => {
    expect(groupChip([...AMAKA, ...FRIENDS], 'en')).toBe('Family');
    expect(
      groupChip(
        [
          ...FRIENDS,
          guest('zed', 'Zed', { groupName: 'Work' }),
          guest('x', 'X', { groupName: 'Work', leadId: 'zed' }),
        ],
        'en',
      ),
    ).toBe('Friends');
    expect(groupChip([MARTA], 'en')).toBeNull();
    expect(chipsOf(null)).toEqual(['everyone', 'fill']);
    expect(chipsOf('Family')).toEqual(['everyone', 'group', 'fill']);
  });

  it('shows the cost before the request, included drafts first', () => {
    expect(costWords(t, DRAFTING)).toBe('12 of 100 included drafts left this month');
    expect(costWords(t, { ...DRAFTING, includedLeft: 0 })).toBe(
      'A draft costs 13 credits · 240 credits left',
    );
    expect(costWords(t, { ...DRAFTING, includedTotal: 'unlimited' })).toBeNull();
    expect(backOnWords('2027-01-01', 'en-GB', new Date('2026-12-12'))).toBe('1 January 2027');
    expect(backOnWords('2026-12-31', 'en-GB', new Date('2026-12-12'))).toBe('31 December');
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
    const made = cardOf(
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

  it('says to ask again for the rest over 500', () => {
    const many = Array.from({ length: 501 }, (_, at) => guest(`m${at}`, `M ${at}`));
    const over = cardOf(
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

    expect(isAssistants(drawn.proposal)).toBe(true);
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

    expect(shownRows(made, now).map((row) => [row.tableId, row.people])).toEqual([['t8', 2]]);
  });

  it('records accepted, partly accepted, stale-refused or discarded once settled', () => {
    const made = card();
    const live = plan([...AMAKA, ...FRIENDS, MARTA]);
    const at = (t8: SeatCard['rows'][number]['at'], t4: typeof t8, refused = false) =>
      withRows(made, (row) =>
        row.tableId === 't8' ? { ...row, at: t8 } : { ...row, at: t4, refused },
      );

    expect(settledOutcome(made, live)).toBeNull();
    expect(settledOutcome(at('accepted', 'accepted'), live)).toBe('accepted');
    expect(settledOutcome(at('accepted', 'discarded'), live)).toBe('partly_accepted');
    expect(settledOutcome(at('discarded', 'cleared', true), live)).toBe('stale_refused');
    expect(settledOutcome(at('discarded', 'cleared'), live)).toBe('discarded');
    expect(settledOutcome({ ...made, ended: true }, live)).toBe('discarded');
  });
});

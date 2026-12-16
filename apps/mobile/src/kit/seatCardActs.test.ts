import {
  ApiError,
  ERROR_TYPE_PREFIX,
  type ProposalAccepted,
  type Seating,
  type SeatingGuest,
  type SeatingMoved,
  type SeatingPlan,
} from '@soirely/api-client';
import { seatCardOf } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import { type HeldSeatCard, type SeatCardSaves, seatCardActs } from './seatCardActs.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  values?.count == null ? key : `${key}:${String(values.count)}`) as unknown as TFunction;

function guest(id: string, name: string): SeatingGuest {
  return {
    id,
    fullName: name,
    leadId: null,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
  };
}

const PLAN = {
  tables: [
    { id: 't4', name: 'Table 4' },
    { id: 't8', name: 'Table 8' },
  ],
  guests: [guest('sophie', 'Sophie Laurent'), guest('marc', 'Marc Laurent'), guest('ines', 'Inês')],
  proposal: null,
} as unknown as SeatingPlan;

const SEATING = { plan: PLAN } as unknown as Seating;
const MOVE = { guestId: 'ines' } as unknown as SeatingMoved['moves'][number];

function card(): HeldSeatCard {
  return seatCardOf(
    {
      interactionId: 'i1',
      references: {
        gs: { guestId: 'sophie', name: 'Sophie Laurent' },
        gm: { guestId: 'marc', name: 'Marc Laurent' },
        gi: { guestId: 'ines', name: 'Inês' },
      },
    },
    { callId: 'c1', args: {} },
    {
      parts: [
        { tableId: 't8', seat: 1, guest: 'gs', why: '', stamp: 's8' },
        { tableId: 't8', seat: 2, guest: 'gm', why: '', stamp: 's8' },
        { tableId: 't4', seat: 1, guest: 'gi', why: '', stamp: 's4' },
      ],
      leftOut: [],
    },
    PLAN,
  );
}

function refusedWith(code: string): ApiError {
  return new ApiError({ type: `${ERROR_TYPE_PREFIX}${code}`, title: code, status: 409 });
}

function harness(over: { off?: boolean; saves?: Partial<SeatCardSaves> } = {}) {
  let held = card();
  const said: string[] = [];
  const adopted: Seating[] = [];
  const busy = { current: false };
  const saves: SeatCardSaves = {
    acceptAssistantSeats: vi.fn(async (): Promise<ProposalAccepted> => ({
      seating: SEATING,
      moves: [MOVE],
      apart: false,
      accepted: ['t4'],
      refused: ['t8'],
    })),
    undoSeating: vi.fn(async () => ({ seating: SEATING, moves: [], apart: false })),
    ...over.saves,
  };
  const acts = () =>
    seatCardActs(held, {
      eventId: 'e1',
      off: over.off ?? false,
      busy,
      t,
      locale: 'en',
      saves,
      planNow: () => PLAN,
      update: (callId, change) => {
        expect(callId).toBe('c1');
        held = change(held);
      },
      adopt: (seating) => adopted.push(seating),
      readOut: (words) => said.push(words),
    });
  const ats = () => held.rows.map((row) => [row.tableId, row.at]);
  const settled = () => new Promise((done) => setTimeout(done, 0));

  return { acts, ats, said, adopted, busy, saves, held: () => held, settled };
}

describe('the app’s seat card (sc-147449)', () => {
  it('does nothing offline: no Accept, Discard or Undo is sent or changes the card', async () => {
    const run = harness({ off: true });

    run.acts().accept(null);
    run.acts().accept('t4');
    run.acts().discard('t4');
    run.acts().discard(null);
    await run.settled();

    expect(run.saves.acceptAssistantSeats).not.toHaveBeenCalled();
    expect(run.ats()).toEqual([
      ['t8', 'pending'],
      ['t4', 'pending'],
    ]);
    expect(run.said).toEqual([]);
  });

  it('sends nothing more while an Accept is still out', async () => {
    const run = harness();

    run.acts().accept(null);
    expect(run.busy.current).toBe(true);
    run.acts().accept('t4');
    run.acts().undo();
    await run.settled();

    expect(run.saves.acceptAssistantSeats).toHaveBeenCalledTimes(1);
    expect(run.busy.current).toBe(false);
  });

  it('accepts what the server accepted and leaves what it refused on the card as changed', async () => {
    const run = harness();

    run.acts().accept(null);
    await run.settled();

    expect(run.saves.acceptAssistantSeats).toHaveBeenCalledWith('e1', 'c1', [
      { tableId: 't8', stamp: 's8', seats: expect.any(Array) },
      { tableId: 't4', stamp: 's4', seats: expect.any(Array) },
    ]);
    expect(run.ats()).toEqual([
      ['t8', 'stale'],
      ['t4', 'accepted'],
    ]);
    expect(run.held().rows[0]?.refused).toBe(true);
    expect(run.held().done).toEqual({
      words: 'seatAssist.seatedAll seatAssist.changed:1',
      moves: [MOVE],
      tables: ['t4'],
    });
    expect(run.adopted).toEqual([SEATING]);
    expect(run.said).toEqual(['seatAssist.seatedAll seatAssist.changed:1']);
  });

  it('turns every row it sent stale when the server says the proposal changed', async () => {
    const run = harness({
      saves: {
        acceptAssistantSeats: vi.fn(async () => {
          throw refusedWith('seating_proposal_changed');
        }),
      },
    });

    run.acts().accept('t4');
    await run.settled();

    expect(run.ats()).toEqual([
      ['t8', 'pending'],
      ['t4', 'stale'],
    ]);
    expect(run.said).toEqual(['seatAssist.changed:1']);
    expect(run.busy.current).toBe(false);
  });

  it('says it did not save on any other refusal, and leaves the card as it was', async () => {
    const run = harness({
      saves: {
        acceptAssistantSeats: vi.fn(async () => {
          throw refusedWith('server_error');
        }),
      },
    });

    run.acts().accept(null);
    await run.settled();

    expect(run.ats()).toEqual([
      ['t8', 'pending'],
      ['t4', 'pending'],
    ]);
    expect(run.said).toEqual(['seating.notSaved']);
  });

  it('discards one row, then the rest with the card’s Discard, refused rows included', async () => {
    const run = harness();

    run.acts().accept(null);
    await run.settled();
    run.acts().discard(null);

    expect(run.ats()).toEqual([
      ['t8', 'cleared'],
      ['t4', 'accepted'],
    ]);
    expect(run.said.at(-1)).toBe('seatAssist.discardedRest:2');
    expect(run.held().said).toBe('seatAssist.discardedRest:2');

    const one = harness();
    one.acts().discard('t8');
    expect(one.ats()).toEqual([
      ['t8', 'discarded'],
      ['t4', 'pending'],
    ]);
    expect(one.said).toEqual(['seatAssist.discardedRow:2']);
  });

  it('puts the accepted tables back to pending on Undo, and off once it is done', async () => {
    const run = harness();

    run.acts().accept(null);
    await run.settled();
    run.acts().undo();
    await run.settled();

    expect(run.saves.undoSeating).toHaveBeenCalledWith('e1', [MOVE]);
    expect(run.ats()).toEqual([
      ['t8', 'stale'],
      ['t4', 'pending'],
    ]);
    expect(run.held().done).toBeNull();
    expect(run.said.at(-1)).toBe('seating.undone');

    run.acts().undo();
    expect(run.saves.undoSeating).toHaveBeenCalledTimes(1);
  });

  it('keeps Undo off offline', async () => {
    const run = harness();
    run.acts().accept(null);
    await run.settled();

    seatCardActs(run.held(), {
      eventId: 'e1',
      off: true,
      busy: run.busy,
      t,
      locale: 'en',
      saves: run.saves,
      planNow: () => PLAN,
      update: () => undefined,
      adopt: () => undefined,
      readOut: () => undefined,
    }).undo();

    expect(run.saves.undoSeating).not.toHaveBeenCalled();
  });
});

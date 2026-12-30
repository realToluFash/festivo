import type { Party } from '../seating/SeatingSample.ts';
import { planningOf } from '../seating/SeatingStart.ts';
import {
  type Card,
  type CardWords,
  type Mark,
  type Plan,
  type ReceiptWords,
  SP,
  SP_FR,
  type SeatStart,
  accept,
  colleagueSeats,
  discard,
  endedByAuto,
  proposalFor,
  seatedOn,
} from './seatProposal.ts';

/** Seats that stand on the plan: the card's accepted rows, or a colleague's, each undone as one. */
export interface Seated {
  key: string;
  marks: readonly Mark[];
  parties: readonly Party[];
}

export interface Said {
  words: string;
  key: string | null;
  tables: readonly string[];
}

export interface Held {
  plan: Plan;
  card: Card | null;
  seated: Seated[];
  said: Said | null;
  autoProposal: boolean;
  serial: number;
}

const partiesOf = (plan: Plan, marks: readonly Mark[]): Party[] =>
  plan.tray.filter((party) => marks.some((mark) => mark.party === party.id));

export function opened(start: SeatStart): Held {
  const m = planningOf(start.seating, 'landscape');
  let held: Held = {
    plan: { items: m.items, tray: m.tray },
    card: null,
    seated: [],
    said: null,
    autoProposal: start.autoProposal,
    serial: 0,
  };
  if (start.chip != null) {
    const card = proposalFor(held.plan, start.chip, start.over);
    held = {
      ...held,
      card: start.fr ? { ...card, leftOut: [{ party: 'kwame', reason: 'outOfReach' }] } : card,
    };
  }
  for (const then of start.then) held = step(held, then, start.fr ? SP_FR : SP);
  return held;
}

export function step(
  held: Held,
  then: SeatStart['then'][number],
  said: ReceiptWords & CardWords = SP,
): Held {
  const serial = held.serial + 1;
  if (then.kind === 'colleague') {
    const marks = colleagueSeats(held.plan, then.at);
    return {
      ...held,
      plan: seatedOn(held.plan, marks),
      seated: [
        ...held.seated,
        { key: `colleague-${serial}`, marks, parties: partiesOf(held.plan, marks) },
      ],
      serial,
    };
  }
  if (then.kind === 'auto')
    return {
      ...held,
      card: endedByAuto(held.plan, held.card),
      autoProposal: true,
      said: null,
      serial,
    };
  if (held.card == null) return held;
  if (then.kind === 'discard') {
    const gone = discard(held.plan, held.card, then.table, said);
    return gone == null ? held : { ...held, card: gone.card, said: null, serial };
  }
  const done = accept(held.plan, held.card, then.table, said);
  if (done == null) return held;
  const key = `card-${serial}`;
  const tables = done.card.rows
    .filter(
      (row) =>
        row.at === 'accepted' &&
        held.card?.rows.find((r) => r.table === row.table)?.at === 'pending',
    )
    .map((row) => row.table);
  return {
    ...held,
    card: done.card,
    plan: seatedOn(held.plan, done.seat),
    seated:
      done.seat.length === 0
        ? held.seated
        : [...held.seated, { key, marks: done.seat, parties: partiesOf(held.plan, done.seat) }],
    said: { words: done.words, key: done.seat.length === 0 ? null : key, tables },
    serial,
  };
}

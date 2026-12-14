import type {
  AssistantAnswer,
  AssistantSeatsTable,
  AssistantTools,
  ProposalOutcome,
  SeatProposal,
  SeatingGuest,
  SeatingPlan,
} from '@soirely/api-client';
import { type Translate } from './eventWords.ts';
import { listFormat } from './locales.ts';
import {
  peopleInParty as peopleIn,
  seatingName,
  unseatedComing,
  waitingParties,
} from './seatingGuests.ts';

export const SEATS_TOOL = 'propose_seats';

/** sc-3984's bound on a turn: past it, Guests without a seat sends the first 500 as rows. */
export const SEATS_SENT_MAX = 500;

export const SEATING_RESOURCES = (eventId: string): string[] => [
  `soirely://events/${eventId}/seating-plan`,
  `soirely://events/${eventId}/seating-plan/without-seat`,
];

export type SeatChip = 'everyone' | 'group' | 'fill';

export type SeatOffer =
  'loading' | 'chips' | 'nobody' | 'autoHas' | 'questionsOnly' | 'explainsOnly';

/** `cleared` is a row the card's Discard cleared: it leaves the card, and the card's one line takes its place. */
export type SeatRowAt = 'pending' | 'accepted' | 'stale' | 'discarded' | 'cleared';

export interface SeatAt {
  guestId: string;
  seat: number;
}

export interface SeatRow {
  tableId: string;
  name: string;
  why: string;
  stamp: string;
  seats: readonly SeatAt[];
  at: SeatRowAt;
  people: number;
  refused?: boolean;
}

export interface SeatOut {
  guestIds: readonly string[];
  names: readonly string[];
  reason: string;
}

/** The asker's own proposal, kept in their conversation on this device (Groomed, 10 Dec), never the event's. */
export interface SeatCard {
  interactionId: string;
  callId: string;
  /** The guests in the rows as the server returned them: the card's first line keeps it through every change (Decided, 14 Dec). A card saved before it has none. */
  planned?: number;
  sent: number;
  over: boolean;
  rows: readonly SeatRow[];
  notPlaced: readonly SeatOut[];
  leftOut: readonly SeatOut[];
  said: string | null;
  ended: boolean;
  recorded: ProposalOutcome | null;
  /** Each proposed guest's name as `data.references` gave it, for a guest the plan no longer lists. */
  names: Readonly<Record<string, string>>;
  /** Whose party each proposed guest came in as the plan had it, for a guest the plan no longer lists; a card saved before it has none. */
  parties?: Readonly<Record<string, SeatParty>>;
}

export interface SeatParty {
  leadId: string | null;
  household?: string | null;
}

const fromAssistant = new WeakSet<SeatProposal>();

export function isAssistantsProposal(proposal: SeatProposal | null | undefined): boolean {
  return proposal != null && fromAssistant.has(proposal);
}

export function autoProposalOn(plan: SeatingPlan | null): boolean {
  return plan?.proposal != null && !isAssistantsProposal(plan.proposal);
}

export function seatOfferOf(said: {
  manage: boolean;
  tools: AssistantTools | null;
  plan: SeatingPlan | null;
}): SeatOffer {
  if (!said.manage) return 'explainsOnly';
  if (said.tools == null || said.plan == null) return 'loading';
  if (!said.tools.drafting.on) return 'questionsOnly';
  if (unseatedComing(said.plan.guests).length === 0) return 'nobody';
  if (autoProposalOn(said.plan)) return 'autoHas';
  if (!said.tools.tools.includes(SEATS_TOOL)) return 'questionsOnly';
  return 'chips';
}

export function seatGroupChip(guests: readonly SeatingGuest[], locale: string): string | null {
  const counts = new Map<string, number>();

  for (const party of waitingParties(guests))
    if (party.lead.reply === 'coming' && party.lead.groupName != null)
      counts.set(party.lead.groupName, (counts.get(party.lead.groupName) ?? 0) + peopleIn(party));
  const ranked = [...counts].sort(
    ([a, n], [b, m]) => m - n || a.localeCompare(b, locale, { sensitivity: 'base' }),
  );

  return ranked[0]?.[0] ?? null;
}

export function seatChipsOf(group: string | null): SeatChip[] {
  return group == null ? ['everyone', 'fill'] : ['everyone', 'group', 'fill'];
}

export function seatChipWords(t: Translate, chip: SeatChip, group: string | null): string {
  if (chip === 'group') return t('seatAssist.chipGroup', { group: group ?? '' });
  return t(chip === 'everyone' ? 'seatAssist.chipEveryone' : 'seatAssist.chipFill');
}

interface Part {
  tableId: string;
  seat: number;
  guest: string;
  why: string;
  stamp: string;
}

function record(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
}

function list(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

function strings(raw: unknown): string[] {
  return list(raw).filter((one): one is string => typeof one === 'string');
}

function partOf(raw: unknown): Part | null {
  const { tableId, seat, guest, why, stamp } = record(raw);

  return typeof tableId === 'string' &&
    typeof seat === 'number' &&
    typeof guest === 'string' &&
    typeof stamp === 'string'
    ? { tableId, seat, guest, why: typeof why === 'string' ? why : '', stamp }
    : null;
}

/** The server names every guest its parts seat, unnamed companions the answer's references leave out among them. */
function guestsIn(raw: unknown): Record<string, { guestId: string; name: string }> {
  return Object.fromEntries(
    Object.entries(record(raw)).flatMap(([ref, one]) => {
      const { guestId, name } = record(one);

      return typeof guestId === 'string'
        ? [[ref, { guestId, name: typeof name === 'string' ? name : '' }]]
        : [];
    }),
  );
}

export function seatCardOf(
  answer: Pick<AssistantAnswer, 'interactionId' | 'references'>,
  call: { callId: string; args: Readonly<Record<string, unknown>> },
  result: unknown,
  plan: SeatingPlan | null,
): SeatCard {
  const refs = { ...answer.references, ...guestsIn(record(record(result).about).guests) };
  const guestOf = (ref: string) => refs[ref]?.guestId ?? null;
  const parts = list(record(result).parts).flatMap((raw) => partOf(raw) ?? []);
  const rows: SeatRow[] = [];

  for (const part of parts) {
    const guestId = guestOf(part.guest);
    if (guestId == null) continue;
    let row = rows.find((one) => one.tableId === part.tableId);
    if (row == null) {
      row = {
        tableId: part.tableId,
        name: plan?.tables.find((one) => one.id === part.tableId)?.name ?? '',
        why: part.why,
        stamp: part.stamp,
        seats: [],
        at: 'pending',
        people: 0,
      };
      rows.push(row);
    }
    row.seats = [...row.seats, { guestId, seat: part.seat }];
    row.people = row.seats.length;
  }
  const placed = new Set(rows.flatMap((row) => row.seats.map((one) => one.guestId)));
  const named = (refList: readonly string[]) => {
    const ids = refList.flatMap((ref) => guestOf(ref) ?? []);

    return { guestIds: ids, names: refList.map((ref) => refs[ref]?.name ?? '') };
  };
  const notPlaced = list(call.args.notPlaced).flatMap((raw) => {
    const one = record(raw);
    const left = strings(one.guests).filter((ref) => {
      const id = guestOf(ref);

      return id == null || !placed.has(id);
    });

    return left.length === 0
      ? []
      : [{ ...named(left), reason: typeof one.reason === 'string' ? one.reason : '' }];
  });
  const leftOut = list(record(result).leftOut).flatMap((raw) => {
    const one = record(raw);
    const reason = typeof one.reason === 'string' ? one.reason : '';

    return reason === '' ? [] : [{ ...named(strings(record(one.part).guests)), reason }];
  });
  const without = plan == null ? 0 : unseatedComing(plan.guests).length;

  return {
    interactionId: answer.interactionId,
    callId: call.callId,
    planned: placed.size,
    sent: Math.min(without, SEATS_SENT_MAX),
    over: without > SEATS_SENT_MAX,
    rows,
    notPlaced,
    leftOut,
    said: null,
    ended: false,
    recorded: null,
    names: Object.fromEntries(Object.values(refs).map((one) => [one.guestId, one.name])),
    parties: Object.fromEntries(
      (plan?.guests ?? [])
        .filter((guest) => placed.has(guest.id))
        .map((guest) => [guest.id, { leadId: guest.leadId, household: guest.household ?? null }]),
    ),
  };
}

function open(row: SeatRow): boolean {
  return row.at === 'pending' || row.at === 'stale';
}

/** Each guest on their own, as the server's Accept judges them: still listed, without a seat, and coming by their own guest's reply, or their own when that guest is not listed. */
function waitingForSeat(plan: SeatingPlan): Set<string> {
  const byId = new Map(plan.guests.map((guest) => [guest.id, guest]));

  return new Set(
    plan.guests
      .filter(
        (guest) =>
          guest.seat == null &&
          ((guest.leadId == null ? null : byId.get(guest.leadId)) ?? guest).reply === 'coming',
      )
      .map((guest) => guest.id),
  );
}

/** A pending or refused row as the plan has it now: a guest seated since, removed or no longer coming has left it, and their companions stay (AC, A guest who leaves the proposal). */
export function liveSeatRow(plan: SeatingPlan | null, row: SeatRow): SeatRow {
  if (!open(row) || plan == null) return row;
  const waiting = waitingForSeat(plan);
  const seats = row.seats.filter((one) => waiting.has(one.guestId));

  return { ...row, seats, people: seats.length };
}

export function shownSeatRows(card: SeatCard, plan: SeatingPlan | null): SeatRow[] {
  return card.rows
    .map((row) => liveSeatRow(plan, row))
    .filter((row) => row.at !== 'cleared' && !(open(row) && row.people === 0));
}

export function pendingSeatRows(card: SeatCard | null, plan: SeatingPlan | null): SeatRow[] {
  return card == null || card.ended ? [] : shownSeatRows(card, plan).filter(open);
}

/** The asker's dashed seats drawn as sc-4019's Proposed look, while the event has no Auto-seat proposal of its own. */
export function withAssistSeats(plan: SeatingPlan, card: SeatCard | null): SeatingPlan {
  const rows = pendingSeatRows(card, plan);

  if (plan.proposal != null || rows.length === 0) return plan;
  const proposal: SeatProposal = {
    by: '',
    at: '',
    tables: rows.map((row) => ({
      tableId: row.tableId,
      changed: row.at === 'stale',
      seats: row.seats.map((one) => ({ ...one })),
    })),
    leftOver: [],
  };
  fromAssistant.add(proposal);

  return { ...plan, proposal };
}

export function acceptedTables(rows: readonly SeatRow[]): AssistantSeatsTable[] {
  return rows.map((row) => ({ tableId: row.tableId, stamp: row.stamp, seats: row.seats }));
}

export function withSeatRows(card: SeatCard, change: (row: SeatRow) => SeatRow): SeatCard {
  return { ...card, rows: card.rows.map(change) };
}

/** What an Accept sends: the pending rows as the plan has them now, one table's or, with null, every one (Accept all). A refused row is not sent again. */
export function acceptableSeatRows(
  card: SeatCard,
  plan: SeatingPlan | null,
  tableIds: readonly string[] | null,
): SeatRow[] {
  return pendingSeatRows(card, plan).filter(
    (row) => row.at === 'pending' && (tableIds == null || tableIds.includes(row.tableId)),
  );
}

/** The server's answer to an Accept: an accepted row keeps the seats it was sent with, a refused one turns stale and stays on the card with its Discard. */
export function settledSeatRows(
  card: SeatCard,
  sent: readonly SeatRow[],
  accepted: readonly string[],
  refused: readonly string[],
): SeatCard {
  return withSeatRows(card, (row) => {
    const one = sent.find((each) => each.tableId === row.tableId);
    if (one == null || row.at !== 'pending') return row;
    if (accepted.includes(row.tableId))
      return { ...row, at: 'accepted', seats: one.seats, people: one.people };
    return refused.includes(row.tableId) ? { ...row, at: 'stale', refused: true } : row;
  });
}

/** A row's own Discard, keeping the count it was shown with. */
export function discardedSeatRow(card: SeatCard, shown: SeatRow): SeatCard {
  return withSeatRows(card, (row) =>
    row.tableId === shown.tableId ? { ...row, at: 'discarded', people: shown.people } : row,
  );
}

/** The card's Discard: every pending or refused row leaves the card, and its one line takes their place. */
export function clearedSeatRows(card: SeatCard, shown: readonly SeatRow[], said: string): SeatCard {
  return {
    ...withSeatRows(card, (row) =>
      open(row)
        ? {
            ...row,
            at: 'cleared',
            people: shown.find((one) => one.tableId === row.tableId)?.people ?? 0,
          }
        : row,
    ),
    said,
  };
}

/** Whether the card's Discard clears the rest of a card that was partly handled, or the whole card. */
export function seatCardHandled(card: SeatCard): boolean {
  return card.rows.some((row) => row.at === 'accepted' || row.at === 'discarded');
}

/** Undo after an Accept: the tables it seated are pending again. */
export function undoneSeatRows(card: SeatCard, tables: readonly string[]): SeatCard {
  return withSeatRows(card, (row) =>
    tables.includes(row.tableId) && row.at === 'accepted' ? { ...row, at: 'pending' } : row,
  );
}

export function settledSeatOutcome(
  card: SeatCard,
  plan: SeatingPlan | null,
): ProposalOutcome | null {
  if (!card.ended && pendingSeatRows(card, plan).length > 0) return null;
  const accepted = card.rows.filter((row) => row.at === 'accepted').length;
  const refused = card.rows.some((row) => row.refused === true);
  const rest = card.rows.filter(
    (row) => row.at === 'discarded' || row.at === 'cleared' || (card.ended && open(row)),
  ).length;

  if (accepted > 0) return rest === 0 && !refused ? 'accepted' : 'partly_accepted';
  if (refused) return 'stale_refused';
  if (rest === 0) return null;
  return 'discarded';
}

export function guestFirstName(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? name;
}

/** One name in a proposed table's line: a guest with the unnamed companions they came with, or the unnamed companions of a guest who is not at the table, counted as that guest's by full name. */
export type SeatNamePart =
  { kind: 'guest'; name: string; unnamed: number } | { kind: 'theirs'; of: string; count: number };

/** In the order given, each count after the guest it belongs to; companions of a guest not at the table follow the last of their party named there (Design, 14 Dec). */
export function seatNameParts(
  plan: SeatingPlan | null,
  card: Pick<SeatCard, 'names' | 'parties'>,
  guestIds: readonly string[],
): SeatNamePart[] {
  const listed = (id: string) => plan?.guests.find((each) => each.id === id) ?? null;
  const guestOf = (id: string): SeatParty | null => listed(id) ?? card.parties?.[id] ?? null;
  const nameOf = (id: string) => {
    const guest = listed(id);

    return ((guest == null ? card.names[id] : guest.fullName) ?? '').trim();
  };
  const here = new Set(guestIds.filter((id) => nameOf(id) !== ''));
  const parts: { part: SeatNamePart; party: string | null }[] = [];
  const guests = new Map<string, { kind: 'guest'; name: string; unnamed: number }>();
  const theirs = new Map<string, { kind: 'theirs'; of: string; count: number }>();

  for (const id of guestIds) {
    const guest = guestOf(id);
    const name = nameOf(id);
    if (name !== '') {
      const part = { kind: 'guest' as const, name: guestFirstName(name), unnamed: 0 };
      guests.set(id, part);
      parts.push({ part, party: guest?.leadId ?? null });
      continue;
    }
    const leadId = guest?.leadId ?? null;
    if (leadId != null && here.has(leadId)) continue;
    const of = (leadId == null ? '' : nameOf(leadId)) || (guest?.household ?? '');
    const party = leadId ?? (of === '' ? '' : id);
    const known = theirs.get(party);
    if (known != null) known.count += 1;
    else {
      const part = { kind: 'theirs' as const, of, count: 1 };
      theirs.set(party, part);
      parts.push({ part, party: null });
    }
  }
  for (const id of guestIds) {
    const leadId = guestOf(id)?.leadId ?? null;
    const lead = leadId == null ? undefined : guests.get(leadId);
    if (nameOf(id) === '' && lead != null) lead.unnamed += 1;
  }
  for (const [party, part] of theirs) {
    const last = parts.map((one) => one.party).lastIndexOf(party);
    if (last === -1) continue;
    const from = parts.findIndex((one) => one.part === part);
    if (from > last) continue;
    parts.splice(last, 0, ...parts.splice(from, 1));
  }

  return parts.map((one) => one.part);
}

export function seatNamePartWords(t: Translate, part: SeatNamePart): string {
  if (part.kind === 'theirs')
    return part.of === ''
      ? t('seatAssist.guests', { count: part.count })
      : t('seatAssist.guestsOf', { name: part.of, count: part.count });
  return part.unnamed === 0
    ? part.name
    : t('seatAssist.plusUnnamed', { names: part.name, count: part.unnamed });
}

export function seatNamesAt(
  t: Translate,
  locale: string,
  plan: SeatingPlan | null,
  card: SeatCard,
  row: SeatRow,
): string {
  const parts = seatNameParts(
    plan,
    card,
    row.seats.map((one) => one.guestId),
  );

  return listFormat(locale, { type: 'conjunction' }).format(
    parts.map((part) => seatNamePartWords(t, part)),
  );
}

export function seatOutNames(
  t: Translate,
  locale: string,
  plan: SeatingPlan | null,
  out: SeatOut,
): string {
  const guests = out.guestIds.flatMap((id) => plan?.guests.find((guest) => guest.id === id) ?? []);
  const ids = new Set(guests.map((guest) => guest.id));
  const leads = guests.filter((guest) => guest.leadId == null || !ids.has(guest.leadId));
  const titles =
    leads.length === 0
      ? out.names.filter((name) => name !== '')
      : leads.map((lead) => {
          const companions = guests.filter((guest) => guest.leadId === lead.id).length;
          const name = seatingName(t, lead);

          return companions === 0 ? name : t('seating.partyTitle', { name, count: companions });
        });

  return listFormat(locale, { type: 'conjunction' }).format(titles);
}

export function seatChangedLine(t: Translate, locale: string, names: readonly string[]): string {
  const tables = listFormat(locale, { type: 'conjunction' }).format(names);

  return t('seatAssist.changed', { table: tables, count: names.length });
}

export function seatPlanLine(t: Translate, card: SeatCard): string {
  const planned = card.planned ?? card.rows.reduce((sum, row) => sum + row.seats.length, 0);

  return t('seatAssist.planFor', { n: planned, count: card.sent });
}

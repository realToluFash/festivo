import type {
  AssistantAnswer,
  AssistantDrafting,
  AssistantSeatsTable,
  AssistantTools,
  ProposalOutcome,
  SeatProposal,
  SeatingGuest,
  SeatingPlan,
} from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { peopleIn, unseatedComing, waitingParties } from './seatingGuests.ts';

export const SEATS_TOOL = 'propose_seats';

/** sc-3984's bound on a turn: past it, Guests without a seat sends the first 500 as rows. */
export const SENT_MAX = 500;

export const SEATING_RESOURCES = (eventId: string): string[] => [
  `soirely://events/${eventId}/seating-plan`,
  `soirely://events/${eventId}/seating-plan/without-seat`,
];

export type Chip = 'everyone' | 'group' | 'fill';

export type Offer = 'loading' | 'chips' | 'nobody' | 'autoHas' | 'questionsOnly' | 'explainsOnly';

/** `cleared` is a row the card's Discard cleared: it leaves the card, and the card's one line takes its place. */
export type RowAt = 'pending' | 'accepted' | 'stale' | 'discarded' | 'cleared';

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
  at: RowAt;
  people: number;
  refused?: boolean;
}

export interface NamedOut {
  guestIds: readonly string[];
  names: readonly string[];
  reason: string;
}

/** The asker's own proposal, kept in their conversation on this device (Groomed, 10 Dec), never the event's. */
export interface SeatCard {
  interactionId: string;
  callId: string;
  sent: number;
  over: boolean;
  rows: readonly SeatRow[];
  notPlaced: readonly NamedOut[];
  leftOut: readonly NamedOut[];
  said: string | null;
  ended: boolean;
  recorded: ProposalOutcome | null;
  /** Each proposed guest's name as `data.references` gave it, for a guest the plan no longer lists. */
  names: Readonly<Record<string, string>>;
}

const fromAssistant = new WeakSet<SeatProposal>();

export function isAssistants(proposal: SeatProposal | null | undefined): boolean {
  return proposal != null && fromAssistant.has(proposal);
}

export function autoProposalOn(plan: SeatingPlan | null): boolean {
  return plan?.proposal != null && !isAssistants(plan.proposal);
}

export function offerOf(said: {
  manage: boolean;
  tools: AssistantTools | null;
  plan: SeatingPlan | null;
}): Offer {
  if (!said.manage) return 'explainsOnly';
  if (said.tools == null || said.plan == null) return 'loading';
  if (!said.tools.drafting.on) return 'questionsOnly';
  if (unseatedComing(said.plan.guests).length === 0) return 'nobody';
  if (autoProposalOn(said.plan)) return 'autoHas';
  if (!said.tools.tools.includes(SEATS_TOOL)) return 'questionsOnly';
  return 'chips';
}

export function groupChip(guests: readonly SeatingGuest[], locale: string): string | null {
  const counts = new Map<string, number>();

  for (const party of waitingParties(guests))
    if (party.lead.reply === 'coming' && party.lead.groupName != null)
      counts.set(party.lead.groupName, (counts.get(party.lead.groupName) ?? 0) + peopleIn(party));
  const ranked = [...counts].sort(
    ([a, n], [b, m]) => m - n || a.localeCompare(b, locale, { sensitivity: 'base' }),
  );

  return ranked[0]?.[0] ?? null;
}

export function chipsOf(group: string | null): Chip[] {
  return group == null ? ['everyone', 'fill'] : ['everyone', 'group', 'fill'];
}

export function chipWords(t: TFunction, chip: Chip, group: string | null): string {
  if (chip === 'group') return t('seatAssist.chipGroup', { group: group ?? '' });
  return t(chip === 'everyone' ? 'seatAssist.chipEveryone' : 'seatAssist.chipFill');
}

export function costWords(t: TFunction, drafting: AssistantDrafting): string | null {
  const { includedLeft, includedTotal } = drafting;

  if (includedTotal === 'unlimited' || includedLeft === 'unlimited') return null;
  if (includedLeft > 0)
    return t('assistant.draftsLeft', { left: includedLeft, count: includedTotal });

  return t('assistant.draftCosts', {
    cost: t('assistant.credits', { count: drafting.creditsPerDraft }),
    balance: t('assistant.creditsLeft', { count: drafting.creditsLeft }),
  });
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

export function cardOf(
  answer: Pick<AssistantAnswer, 'interactionId' | 'references'>,
  call: { callId: string; args: Readonly<Record<string, unknown>> },
  result: unknown,
  plan: SeatingPlan | null,
): SeatCard {
  const refs = answer.references;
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
    sent: Math.min(without, SENT_MAX),
    over: without > SENT_MAX,
    rows,
    notPlaced,
    leftOut,
    said: null,
    ended: false,
    recorded: null,
    names: Object.fromEntries(Object.values(refs).map((one) => [one.guestId, one.name])),
  };
}

function open(row: SeatRow): boolean {
  return row.at === 'pending' || row.at === 'stale';
}

/** A pending or refused row as the plan has it now: a guest seated since, removed or no longer coming has left it (AC, A guest who leaves the proposal). */
export function liveRow(plan: SeatingPlan | null, row: SeatRow): SeatRow {
  if (!open(row) || plan == null) return row;
  const waiting = new Set(unseatedComing(plan.guests).map((guest) => guest.id));
  const seats = row.seats.filter((one) => waiting.has(one.guestId));

  return { ...row, seats, people: seats.length };
}

export function shownRows(card: SeatCard, plan: SeatingPlan | null): SeatRow[] {
  return card.rows
    .map((row) => liveRow(plan, row))
    .filter((row) => row.at !== 'cleared' && !(open(row) && row.people === 0));
}

export function pendingRows(card: SeatCard | null, plan: SeatingPlan | null): SeatRow[] {
  return card == null || card.ended ? [] : shownRows(card, plan).filter(open);
}

/** The asker's dashed seats drawn as sc-4019's Proposed look, while the event has no Auto-seat proposal of its own. */
export function withAssistSeats(plan: SeatingPlan, card: SeatCard | null): SeatingPlan {
  const rows = pendingRows(card, plan);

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

export function withRows(card: SeatCard, change: (row: SeatRow) => SeatRow): SeatCard {
  return { ...card, rows: card.rows.map(change) };
}

export function settledOutcome(card: SeatCard, plan: SeatingPlan | null): ProposalOutcome | null {
  if (!card.ended && pendingRows(card, plan).length > 0) return null;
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

export function firstName(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? name;
}

export function namesAt(
  t: TFunction,
  locale: string,
  plan: SeatingPlan | null,
  card: SeatCard,
  row: SeatRow,
): string {
  const named: string[] = [];
  let unnamed = 0;

  for (const one of row.seats) {
    const guest = plan?.guests.find((each) => each.id === one.guestId);
    const name = guest == null ? (card.names[one.guestId] ?? null) : guest.fullName;
    if (name == null || name.trim() === '') unnamed += 1;
    else named.push(firstName(name));
  }
  const names = listFormat(locale, { type: 'conjunction' }).format(named);

  if (unnamed === 0) return names;
  return t('seatAssist.plusUnnamed', { names, count: unnamed });
}

export function outNames(
  t: TFunction,
  locale: string,
  plan: SeatingPlan | null,
  out: NamedOut,
): string {
  const guests = out.guestIds.flatMap((id) => plan?.guests.find((guest) => guest.id === id) ?? []);
  const ids = new Set(guests.map((guest) => guest.id));
  const leads = guests.filter((guest) => guest.leadId == null || !ids.has(guest.leadId));
  const titles =
    leads.length === 0
      ? out.names.filter((name) => name !== '')
      : leads.map((lead) => {
          const companions = guests.filter((guest) => guest.leadId === lead.id).length;
          const name = lead.fullName ?? '';

          return companions === 0 ? name : t('seating.partyTitle', { name, count: companions });
        });

  return listFormat(locale, { type: 'conjunction' }).format(titles);
}

export function changedLine(t: TFunction, locale: string, names: readonly string[]): string {
  const tables = listFormat(locale, { type: 'conjunction' }).format(names);

  return t('seatAssist.changed', { table: tables, count: names.length });
}

export function planLine(t: TFunction, card: SeatCard): string {
  const planned = card.rows.reduce((sum, row) => sum + row.seats.length, 0);

  return t('seatAssist.planFor', { n: planned, count: card.sent });
}

export function backOnWords(backOn: string, locale: string, today: Date = new Date()): string {
  const day = new Date(`${backOn}T00:00:00Z`);

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(day.getUTCFullYear() === today.getUTCFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(day);
}

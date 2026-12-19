import fr from '../../i18n/locales/fr.json';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { ALLOWANCE, type Allowance } from '../enquiries/AssistantDraftModel.ts';
import type { SeatingState } from '../seating/SeatingModel.ts';
import type { Chair, Item, Party } from '../seating/SeatingSample.ts';

/** sc-3993's words, as the web's seatAssist.ts has them (PR #6403); the bar's two lines are sc-147449's, for [en] to reword. */
export const SP = {
  chipEveryone: 'Seat everyone without a seat',
  chipGroup: (group: string) => `Seat the ${group}`,
  chipFill: 'Fill the tables with space',
  planFor: (n: number, m: number) => `A plan for ${n} of ${m} guests without a seat.`,
  askRest: 'Ask again for the rest once you’ve accepted these.',
  people: (n: number) => (n === 1 ? '1 person' : `${n} people`),
  why: 'Why:',
  accept: 'Accept',
  discard: 'Discard',
  acceptAt: (table: string) => `Accept ${table}`,
  discardAt: (table: string) => `Discard ${table}`,
  acceptAll: (n: number) => (n === 1 ? 'Accept all (1 guest)' : `Accept all (${n} guests)`),
  notPlaced: 'Not placed',
  notPlacedLine: 'Not placed:',
  leftOut: 'Left out',
  leftOutLine: 'Left out:',
  seatedRow: (n: number) => (n === 1 ? 'Seated · 1 person' : `Seated · ${n} people`),
  seatedAt: (n: number, table: string) =>
    `${n} seated at ${table}. Guests aren’t told until you message them.`,
  seatedAll: (guests: number, tables: number) =>
    `${guests === 1 ? '1 guest' : `${guests} guests`} seated at ${
      tables === 1 ? '1 table' : `${tables} tables`
    }.`,
  changed: (table: string) => `${table} changed since this was proposed. Ask again for ${table}.`,
  discardedRow: (table: string, n: number) =>
    n === 1
      ? `${table}’s proposal discarded. That 1 is back under Without a seat.`
      : `${table}’s proposal discarded. Those ${n} are back under Without a seat.`,
  discardedCard: (n: number) =>
    n === 1
      ? 'This proposal is discarded. That 1 is back under Without a seat.'
      : `This proposal is discarded. Those ${n} are back under Without a seat.`,
  discardedAll: (n: number) =>
    n === 1
      ? 'The rest of this proposal is discarded. That 1 is back under Without a seat.'
      : `The rest of this proposal is discarded. Those ${n} are back under Without a seat.`,
  nobody: 'Everyone who is coming has a seat.',
  autoHas:
    'Auto-seat by group has a proposal on this plan. Accept or discard it, then ask me to seat guests.',
  autoEnded:
    'Auto-seat by group proposed since this. Ask again once that proposal is accepted or discarded.',
  banner: 'Dashed seats are proposed, not seated. Nobody is messaged until you accept.',
  bar: (n: number) =>
    n === 1 ? 'Assistant has a plan for 1 person' : `Assistant has a plan for ${n} people`,
  barLine: 'Dashed seats are proposed, not seated.',
  review: 'Review',
  withProposal: 'Assistant · proposal',
  proposed: 'Proposed',
  proposedChair: (name: string) => `Proposed: ${name}`,
  proposedHeld: 'Proposed: held for a companion',
  proposedHeldMany: (n: number) => `Proposed: held for ${n} companions`,
  tableProposed: (k: number) => `, ${k} proposed`,
  undo: 'Undo',
  offline: 'Seating changes need a connection.',
  lookedPlan: (n: number) =>
    n === 1 ? 'the seating plan: 1 table' : `the seating plan: ${n} tables`,
  lookedWithout: (n: number) => (n === 1 ? '1 guest without a seat' : `${n} guests without a seat`),
  lookedOver: (sent: number, total: number) => `${sent} of ${total} guests without a seat`,
  plusUnnamed: (names: string, n: number) => `${names} + ${n}`,
  guestsOf: (n: number, name: string) =>
    n === 1 ? `1 guest of ${name}` : `${n} guests of ${name}`,
  demoTitle: 'Demo only: what happens meanwhile',
  demoColleague: 'A colleague seats Inês Duarte and Rui at Table 7',
  demoTable8: 'A colleague seats Marta Silva at Table 8',
  demoAuto: 'Someone runs Auto-seat by group',
  demoRefreshTitle: 'Demo only: the plan reloads',
  demoRefresh: 'Refresh Seating',
} as const;

export const LEFT_OUT = {
  overCapacity: 'it puts more people at a table than it seats',
  unusable: 'it uses a seat marked unusable',
  split: 'it splits a party across tables',
  partly: 'it seats only part of a party',
  apart: 'it seats them with someone from their Apart note',
  nearExit: 'they need a seat near an exit, and that table isn’t near one',
  wheelchair: 'they need a wheelchair space, and that table has none free',
  seated: 'they already have a seat',
  notComing: 'they aren’t coming',
  incomplete: 'it was incomplete',
  outOfReach: 'it names something you can’t see here',
} as const;

export type LeftOutReason = keyof typeof LEFT_OUT;

const FA = fr.seatAssist;

const filled = (words: string, values: Record<string, string | number>): string =>
  words.replace(/\{\{(\w+)(?:, number)?\}\}/gu, (_, key: string) => String(values[key]));

/** The fr words for the closed bar, the banner and the whole card, its buttons included, as the app's fr.json has them, for the fr states (qa3's #193697). */
export const SP_FR = {
  planFor: (n: number, m: number) =>
    filled(m <= 1 ? FA.planFor_one : FA.planFor_other, { n, count: m }),
  askRest: FA.askRest,
  accept: FA.accept,
  discard: FA.discard,
  acceptAt: (table: string) => filled(FA.acceptAt, { table }),
  discardAt: (table: string) => filled(FA.discardAt, { table }),
  acceptAll: (n: number) => filled(n <= 1 ? FA.acceptAll_one : FA.acceptAll_other, { count: n }),
  notPlaced: FA.notPlaced,
  notPlacedLine: FA.notPlacedLine,
  leftOut: FA.leftOut,
  banner: FA.banner,
  withProposal: FA.withProposal,
  offline: fr.seating.changesNeedConnection,
  people: (n: number) => (n === 1 ? '1 personne' : `${n} personnes`),
  proposed: 'Proposition',
  seatedRow: (n: number) => (n === 1 ? 'Placés · 1 personne' : `Placés · ${n} personnes`),
  why: 'Motif :',
  bar: (n: number) =>
    n === 1 ? 'L’assistant a un plan pour 1 personne' : `L’assistant a un plan pour ${n} personnes`,
  barLine: 'Les places en pointillés sont proposées, pas attribuées.',
  review: 'Examiner',
  seatedAt: (n: number, table: string) =>
    `Placés à ${table}\u00a0: ${n}. Les invités ne sont prévenus que lorsque vous leur écrivez.`,
  seatedAll: (guests: number, tables: number) =>
    `Placés\u00a0: ${guests === 1 ? '1 invité' : `${guests} invités`} à ${
      tables === 1 ? '1 table' : `${tables} tables`
    }.`,
  changed: (table: string) =>
    `${table} a changé depuis la proposition. Redemandez-moi pour ${table}.`,
  discardedRow: (table: string, n: number) =>
    filled(n <= 1 ? FA.discardedRow_one : FA.discardedRow_other, { table, count: n }),
  discardedCard: (n: number) =>
    filled(n <= 1 ? FA.discardedCard_one : FA.discardedCard_other, { count: n }),
  discardedAll: (n: number) =>
    filled(n <= 1 ? FA.discardedRest_one : FA.discardedRest_other, { count: n }),
  autoEnded: FA.autoEnded,
  undo: 'Annuler',
} as const;

/** The words the card, its buttons and the banner take, in en or fr. */
export interface CardWords {
  planFor: (n: number, m: number) => string;
  askRest: string;
  accept: string;
  discard: string;
  acceptAt: (table: string) => string;
  discardAt: (table: string) => string;
  acceptAll: (n: number) => string;
  notPlaced: string;
  notPlacedLine: string;
  leftOut: string;
  banner: string;
  withProposal: string;
  offline: string;
  people: (n: number) => string;
  proposed: string;
  seatedRow: (n: number) => string;
  why: string;
  changed: (table: string) => string;
  discardedRow: (table: string, n: number) => string;
  discardedCard: (n: number) => string;
  discardedAll: (n: number) => string;
  autoEnded: string;
}

/** Accept all and Discard sit side by side only where the card itself is 600 pt or wider and the text is below the accessibility sizes: the tablet's upright sheet. In the 372 pt panel, on a phone and from fontScale 1.7 they stack full width at 48 pt, in every locale (qa3's #193697). */
export const SIDE_BY_SIDE_FROM = 600;

export function sideBySide(cardWidth: number, fontScale: number): boolean {
  return cardWidth >= SIDE_BY_SIDE_FROM && !atAccessibilitySizes(fontScale);
}

export interface ReceiptWords {
  seatedAt: (n: number, table: string) => string;
  seatedAll: (guests: number, tables: number) => string;
  changed: (table: string) => string;
  undo: string;
}

export const LEFT_OUT_FR = {
  label: fr.seatAssist.leftOutLine,
  outOfReach: 'concerne un élément que vous ne voyez pas ici',
} as const;

export type Chip = 'everyone' | 'group' | 'fill' | 'typed';
export type Offer = 'chips' | 'nobody' | 'autoHas' | 'questionsOnly' | 'explainsOnly';

export interface OfferIn {
  manage: boolean;
  draftingOn: boolean;
  without: number;
  autoProposal: boolean;
}

export function offerOf(said: OfferIn): Offer {
  if (!said.manage) return 'explainsOnly';
  if (!said.draftingOn) return 'questionsOnly';
  if (said.without === 0) return 'nobody';
  if (said.autoProposal) return 'autoHas';
  return 'chips';
}

export const membersOf = (party: Party): string[] => [party.lead, ...party.companions];
export const peopleIn = (party: Party): number => 1 + party.companions.length;
const coming = (party: Party): boolean => party.reply == null;

export function comingWithout(tray: readonly Party[]): number {
  return tray.filter(coming).reduce((sum, party) => sum + peopleIn(party), 0);
}

export function groupChip(tray: readonly Party[]): string | null {
  const counts = new Map<string, number>();
  for (const party of tray.filter(coming))
    counts.set(party.group, (counts.get(party.group) ?? 0) + peopleIn(party));
  const ranked = [...counts].sort(
    ([a, n], [b, m]) => m - n || a.localeCompare(b, 'en-GB', { sensitivity: 'base' }),
  );
  return ranked[0]?.[0] ?? null;
}

export function chipsOf(tray: readonly Party[]): Chip[] {
  return groupChip(tray) == null ? ['everyone', 'fill'] : ['everyone', 'group', 'fill'];
}

export function chipWords(chip: Chip, tray: readonly Party[], typed: string | null): string {
  if (chip === 'group') return SP.chipGroup(groupChip(tray) ?? '');
  if (chip === 'typed') return typed ?? '';
  return chip === 'everyone' ? SP.chipEveryone : SP.chipFill;
}

const SEAT_ASK = /\b(seat|seats|seating|place|table|tables)\b/iu;

export function seatAsked(words: string): boolean {
  return SEAT_ASK.test(words);
}

interface PlanTable {
  table: string;
  seats: readonly { party: string; chairs: readonly number[] }[];
  why: string;
}

export interface Answer {
  tables: readonly PlanTable[];
  notPlaced: readonly { party: string; why: string }[];
  leftOut: readonly { party: string; reason: LeftOutReason }[];
}

const MARTA = {
  party: 'marta',
  why: 'Her need asks for a seat near an exit, and Tables 1 and 5, by the doors, are full; seat her by hand.',
};

/** The web demo's answers, chair for chair, so both demos draw the same card; the words are the model's, so they are sample, never spec. */
const EVERYONE: Answer = {
  tables: [
    {
      table: 't4',
      seats: [{ party: 'sophie', chairs: [8, 9] }],
      why: 'Two chairs free side by side, exactly enough for Sophie and Marc Laurent.',
    },
    {
      table: 't8',
      seats: [{ party: 'amaka', chairs: [5, 6, 7] }],
      why: 'Five chairs free together, so Amaka Eze’s party of 3 sits as one, with Adaeze’s family.',
    },
    {
      table: 't10',
      seats: [
        { party: 'ines', chairs: [0, 1] },
        { party: 'lucia', chairs: [2] },
        { party: 'tomas', chairs: [3] },
      ],
      why: 'The empty table, so the Friends sit together, Lucía and Tomás side by side as their Together note asks.',
    },
  ],
  notPlaced: [MARTA],
  leftOut: [{ party: 'kwame', reason: 'apart' }],
};

export const ANSWERS: Readonly<Record<Chip, Answer>> = {
  everyone: EVERYONE,
  typed: EVERYONE,
  group: {
    tables: [
      {
        table: 't10',
        seats: [
          { party: 'kwame', chairs: [0, 1] },
          { party: 'ines', chairs: [2, 3] },
          { party: 'lucia', chairs: [4] },
          { party: 'tomas', chairs: [5] },
        ],
        why: 'The empty table seats all 6 Friends together, Lucía and Tomás side by side as their note asks.',
      },
    ],
    notPlaced: [],
    leftOut: [],
  },
  fill: {
    tables: [
      {
        table: 't4',
        seats: [{ party: 'sophie', chairs: [8, 9] }],
        why: 'Its last two chairs, side by side, for Sophie and Marc Laurent.',
      },
      {
        table: 't8',
        seats: [
          { party: 'amaka', chairs: [5, 6, 7] },
          { party: 'lucia', chairs: [8] },
          { party: 'tomas', chairs: [9] },
        ],
        why: 'Five chairs free together: Amaka Eze’s party of 3, then Lucía and Tomás side by side.',
      },
    ],
    notPlaced: [MARTA],
    leftOut: [{ party: 'kwame', reason: 'apart' }],
  },
};

export interface Mark {
  table: string;
  chair: number;
  who: string;
  party: string;
}

export type RowAt = 'pending' | 'accepted' | 'stale' | 'discarded' | 'cleared';

export interface Row {
  table: string;
  name: string;
  why: string;
  at: RowAt;
  marks: readonly Mark[];
  people: number;
}

export interface Card {
  phase: 'card' | 'ended';
  asked: Chip;
  rows: readonly Row[];
  notPlaced: Answer['notPlaced'];
  leftOut: Answer['leftOut'];
  over: { sent: number; total: number } | null;
  sent: number;
  planned: number;
  stamps: Readonly<Record<string, string>>;
  parties: Readonly<Record<string, Party>>;
  said: string | null;
}

export interface Plan {
  items: readonly Item[];
  tray: readonly Party[];
}

/** A chair as the plan has it, the proposal aside: what a changed table is told by. */
export function stampOf(item: Item): string {
  return item.chairs.map((chair) => `${chair.state}:${chair.who ?? ''}`).join('|');
}

export const isProposed = (chair: Chair | undefined): boolean =>
  chair?.state === 'empty' && chair.proposed != null;

export function proposedIn(item: Item): number {
  return item.chairs.filter(isProposed).length;
}

export function firstName(who: string): string {
  return who.startsWith('Guest of ') ? who : (who.split(/\s+/u)[0] ?? who);
}

export function proposalFor(plan: Plan, asked: Chip, over: Card['over'] = null): Card {
  const answer = ANSWERS[asked];
  const parties = new Map(plan.tray.map((party) => [party.id, party]));
  const rows: Row[] = [];
  for (const item of plan.items) {
    const one = answer.tables.find((table) => table.table === item.id);
    if (one == null) continue;
    const marks = one.seats.flatMap((seat) => {
      const party = parties.get(seat.party);
      if (party == null) return [];
      return membersOf(party).flatMap((who, k) => {
        const chair = seat.chairs[k];
        return chair == null || item.chairs[chair]?.state !== 'empty'
          ? []
          : [{ table: item.id, chair, who, party: party.id }];
      });
    });
    rows.push({ table: item.id, name: item.name, why: one.why, at: 'pending', marks, people: 0 });
  }

  return {
    phase: 'card',
    asked,
    rows: rows.map((row) => ({ ...row, people: row.marks.length })),
    planned: rows.reduce((sum, row) => sum + row.marks.length, 0),
    notPlaced: answer.notPlaced,
    leftOut: answer.leftOut,
    over,
    sent: over?.sent ?? comingWithout(plan.tray),
    stamps: Object.fromEntries(
      plan.items
        .filter((item) => rows.some((row) => row.table === item.id))
        .map((item) => [item.id, stampOf(item)]),
    ),
    parties: Object.fromEntries(
      [
        ...answer.tables.flatMap((t) => t.seats.map((s) => s.party)),
        ...answer.leftOut.map((l) => l.party),
        ...answer.notPlaced.map((n) => n.party),
      ].flatMap((id) => {
        const party = parties.get(id);
        return party == null ? [] : [[id, party] as const];
      }),
    ),
    said: null,
  };
}

const open = (row: Row): boolean => row.at === 'pending' || row.at === 'stale';

/** The party a tray party was split from: seating part of a party by hand leaves the rest waiting as `<id>-rest-<n>`. */
const rootOf = (id: string): string => id.replace(/(?:-rest-\d+)+$/u, '');

/** A row's chairs that still stand, each under the tray party that now holds its guest: a guest seated by hand or no longer waiting has left it, their companions stay (sc-3993, A guest seated by hand after the proposal), and a chair someone took has gone. */
export function liveMarks(plan: Plan, row: Row): Mark[] {
  if (!open(row)) return [];
  const waiting = new Map<string, string[]>();
  for (const party of plan.tray.filter(coming))
    for (const who of membersOf(party)) {
      const key = `${rootOf(party.id)}|${who}`;
      waiting.set(key, [...(waiting.get(key) ?? []), party.id]);
    }
  return row.marks.flatMap((mark) => {
    const chair = plan.items.find((item) => item.id === mark.table)?.chairs[mark.chair];
    if (chair?.state !== 'empty') return [];
    const party = waiting.get(`${rootOf(mark.party)}|${mark.who}`)?.shift();
    return party == null ? [] : [{ ...mark, party }];
  });
}

export function pendingRows(card: Card | null): Row[] {
  return card?.phase !== 'card' ? [] : card.rows.filter(open);
}

export function pendingMarks(plan: Plan, card: Card | null): Mark[] {
  return pendingRows(card).flatMap((row) => liveMarks(plan, row));
}

export function pendingPeople(plan: Plan, card: Card | null): number {
  return pendingMarks(plan, card).length;
}

export function hasPending(plan: Plan, card: Card | null): boolean {
  return pendingRows(card).some((row) => liveMarks(plan, row).length > 0);
}

export function acceptable(plan: Plan, card: Card): number {
  return card.rows
    .filter((row) => row.at === 'pending')
    .reduce((sum, row) => sum + liveMarks(plan, row).length, 0);
}

export function planLine(card: Card, words: CardWords = SP): string {
  return words.planFor(card.planned, card.sent);
}

const GUEST_OF = 'Guest of ';

export const isUnnamed = (who: string): boolean => who.startsWith(GUEST_OF);

/** Who a row's marks or a table's proposed chairs name, in order: a companion with no name of their own is counted after the guest they came with ("Amaka + 2"), or, with that guest not among them, by the guest's full name, as the tray says it ("2 guests of Amaka Eze"); sc-3993, as the web's card does. */
export function whoParts(whos: readonly string[]): string[] {
  const guests = new Set(whos.filter((who) => !isUnnamed(who)));
  const theirs = new Map<string, number>();
  for (const who of whos.filter(isUnnamed)) {
    const guest = who.slice(GUEST_OF.length);
    theirs.set(guest, (theirs.get(guest) ?? 0) + 1);
  }
  const counted = new Set<string>();

  return whos.flatMap((who) => {
    if (!isUnnamed(who)) {
      const n = theirs.get(who) ?? 0;
      return [n === 0 ? firstName(who) : SP.plusUnnamed(firstName(who), n)];
    }
    const guest = who.slice(GUEST_OF.length);
    if (guests.has(guest) || counted.has(guest)) return [];
    counted.add(guest);
    return [SP.guestsOf(theirs.get(guest) ?? 0, guest)];
  });
}

export function namesOf(marks: readonly Mark[]): string {
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    whoParts(marks.map((mark) => mark.who)),
  );
}

export function partyName(card: Card, id: string): string {
  return card.parties[id]?.lead ?? id;
}

export interface Done {
  card: Card;
  seat: Mark[];
  words: string;
  refused: string | null;
}

export function accept(
  plan: Plan,
  card: Card,
  table: string | null,
  said: ReceiptWords = SP,
): Done | null {
  if (card.phase !== 'card') return null;
  const asked = card.rows.filter(
    (row) =>
      row.at === 'pending' &&
      (table == null || row.table === table) &&
      liveMarks(plan, row).length > 0,
  );
  if (asked.length === 0) return null;
  const changed = asked.filter((row) => {
    const item = plan.items.find((one) => one.id === row.table);
    return item == null || stampOf(item) !== card.stamps[row.table];
  });
  const ok = asked.filter((row) => !changed.includes(row));
  const seat = ok.flatMap((row) => liveMarks(plan, row));
  const refused =
    changed.length === 0 ? null : changed.map((row) => said.changed(row.name)).join(' ');
  const rows = card.rows.map((row) => {
    if (changed.includes(row)) return { ...row, at: 'stale' as const };
    if (!ok.includes(row)) return row;
    const marks = liveMarks(plan, row);
    return { ...row, at: 'accepted' as const, marks, people: marks.length };
  });
  const words =
    ok.length === 0
      ? (refused ?? '')
      : table != null && ok.length === 1
        ? said.seatedAt(seat.length, ok[0]?.name ?? '')
        : [said.seatedAll(seat.length, ok.length), refused].filter((one) => one != null).join(' ');

  return { card: { ...card, rows }, seat, words, refused };
}

export function discard(
  plan: Plan,
  card: Card,
  table: string | null,
  said: Pick<CardWords, 'discardedRow' | 'discardedCard' | 'discardedAll'> = SP,
): { card: Card; words: string } | null {
  if (card.phase !== 'card') return null;
  const gone = pendingRows(card).filter((row) => table == null || row.table === table);
  if (gone.length === 0) return null;
  const people = new Map(gone.map((row) => [row.table, liveMarks(plan, row).length]));
  const n = [...people.values()].reduce((sum, one) => sum + one, 0);
  const handled = card.rows.some((row) => row.at === 'accepted' || row.at === 'discarded');
  const words =
    table != null
      ? said.discardedRow(gone[0]?.name ?? '', n)
      : handled
        ? said.discardedAll(n)
        : said.discardedCard(n);
  const rows = card.rows.map((row) =>
    gone.includes(row)
      ? {
          ...row,
          at: table == null ? ('cleared' as const) : ('discarded' as const),
          people: people.get(row.table) ?? 0,
        }
      : row,
  );

  return { card: { ...card, rows, said: table == null ? words : card.said }, words };
}

export function undone(card: Card, tables: readonly string[]): Card {
  return {
    ...card,
    rows: card.rows.map((row) =>
      tables.includes(row.table) && row.at === 'accepted' ? { ...row, at: 'pending' } : row,
    ),
  };
}

export function endedByAuto(plan: Plan, card: Card | null): Card | null {
  if (card == null || !hasPending(plan, card)) return card;
  return { ...card, phase: 'ended' };
}

export function lookedAt(plan: Plan, card: Card): string[] {
  return [
    SP.lookedPlan(
      plan.items.filter((item) => item.kind !== 'row' && item.kind !== 'single').length,
    ),
    card.over == null
      ? SP.lookedWithout(card.sent)
      : SP.lookedOver(card.over.sent, card.over.total),
  ];
}

/** A proposed chair in words: the guest's first name, or, for a companion with no name of their own, held for them (sc-3993, as Auto-seat's List says it). */
export function proposedWord(who: string): string {
  return isUnnamed(who) ? SP.proposedHeld : SP.proposedChair(firstName(who));
}

/** A table's proposed chairs in one line, each companion counted as `whoParts` says; with only companions, held for them. */
export function proposedLine(proposed: readonly string[]): string | null {
  if (proposed.some((who) => !isUnnamed(who)))
    return SP.proposedChair(whoParts(proposed).join(', '));
  if (proposed.length === 0) return null;
  return proposed.length === 1 ? SP.proposedHeld : SP.proposedHeldMany(proposed.length);
}

export function proposedName(seat: number, who: string, table: string | null): string {
  const said = `Seat ${seat}, ${proposedWord(who)}`;
  return table == null ? said : `${table}, ${said}`;
}

export interface SeatStart {
  name: string;
  manage: boolean;
  draftingOn: boolean;
  canBuy: boolean;
  asked: boolean;
  allowance: Allowance;
  autoProposal: boolean;
  seating: SeatingState;
  open: boolean;
  chip: Chip | null;
  typed: string;
  over: Card['over'];
  fr: boolean;
  then: readonly Then[];
  /** sc-3983 #187603: a control that shows Refreshing… beside Back for a while, then idles, to check Back stays put. */
  refreshes: boolean;
  /** sc-3983, Clarified 18 Dec: ‹ reads Overview and opens the event's Overview, as the product does today. */
  overviewBack: boolean;
}

export type Then =
  | { kind: 'accept'; table: string | null }
  | { kind: 'discard'; table: string | null }
  | { kind: 'colleague'; at: 't7' | 't8' }
  | { kind: 'auto' };

const begin = (name: string, over: Partial<SeatStart> = {}): SeatStart => ({
  name,
  manage: true,
  draftingOn: true,
  canBuy: false,
  asked: false,
  allowance: ALLOWANCE.included,
  autoProposal: false,
  seating: 'plan',
  open: true,
  chip: null,
  typed: '',
  over: null,
  fr: false,
  then: [],
  refreshes: false,
  overviewBack: false,
  ...over,
});

const carded = (name: string, over: Partial<SeatStart> = {}): SeatStart =>
  begin(name, { chip: 'everyone', ...over });

const SEAT_STATES = {
  seatEmpty: () => begin('Empty: the three chips, and 12 of 100 included drafts left this month'),
  seatEmptyCredits: () =>
    begin('Empty: the chips, and A draft costs 13 credits · 240 credits left', {
      allowance: ALLOWANCE.credits,
    }),
  seatTyped: () =>
    begin('Empty: an ask typed in the input, which gets the same card', {
      typed: 'Seat everyone, families together, Adaeze near a door',
    }),
  seatProposed: () =>
    carded('The card: three tables with Why, Not placed and Left out; dashed seats'),
  seatAccepted: () =>
    carded('Table 8 accepted: seated, the message with Undo', {
      then: [{ kind: 'accept', table: 't8' }],
    }),
  seatStale: () =>
    carded('Table 8’s Accept refused: a colleague seated someone there since', {
      then: [
        { kind: 'colleague', at: 't8' },
        { kind: 'accept', table: 't8' },
      ],
    }),
  seatAllOneRefused: () =>
    carded('Accept all with Table 8 changed: two tables seated, one refused, Undo', {
      then: [
        { kind: 'colleague', at: 't8' },
        { kind: 'accept', table: null },
      ],
    }),
  seatRowDiscarded: () =>
    carded('Table 4’s row discarded, its two back under Without a seat', {
      then: [{ kind: 'discard', table: 't4' }],
    }),
  seatCardDiscarded: () =>
    carded('The card’s Discard with nothing handled: This proposal is discarded', {
      then: [{ kind: 'discard', table: null }],
    }),
  seatCardDiscardedRest: () =>
    carded('The card’s Discard after Table 8 was accepted: The rest of this proposal', {
      then: [
        { kind: 'accept', table: 't8' },
        { kind: 'discard', table: null },
      ],
    }),
  seatLeftLive: () =>
    carded('A colleague seats Inês and Rui live: Table 10’s row drops to 2', {
      then: [{ kind: 'colleague', at: 't7' }],
    }),
  seatAutoEnded: () =>
    carded('The card ended by an Auto-seat proposal', { then: [{ kind: 'auto' }] }),
  seatNobody: () => begin('Nobody to seat: no chips, the line', { seating: 'everyoneSeated' }),
  seatAutoHas: () =>
    begin('Auto-seat by group has a proposal: no chips, the line', { autoProposal: true }),
  seatQuestionsOnly: () =>
    begin('Questions only, billing.manage: Credits cannot be added in the app.', {
      draftingOn: false,
      canBuy: true,
    }),
  seatQuestionsOnlyAsk: () =>
    begin('Questions only, anyone else: Ask an owner', { draftingOn: false }),
  seatExplainsOnly: () => begin('Explains only, without seating.manage', { manage: false }),
  seatOver500: () =>
    carded('Over 500 without a seat: 500 of 640 sent, Ask again for the rest', {
      over: { sent: 500, total: 640 },
    }),
  seatOffline: () =>
    carded('Offline: the card’s buttons off, Seating changes need a connection.', {
      seating: 'offline',
    }),
  seatClosed: () =>
    carded('Closed with rows pending: the bar, or Assistant · proposal and the banner', {
      open: false,
      refreshes: true,
    }),
  seatLeftOutFr: () => carded('fr: the longest Left out reason, whole', { fr: true }),
  seatClosedFr: () =>
    carded('fr: closed with rows pending, the bar in French', {
      open: false,
      fr: true,
      refreshes: true,
    }),
  seatClosedOverview: () =>
    carded('Closed, ‹ Overview as the product has it today, opening Overview', {
      open: false,
      refreshes: true,
      overviewBack: true,
    }),
  seatClosedOverviewFr: () =>
    carded('fr: closed, ‹ Aperçu as the product has it today, opening Aperçu', {
      open: false,
      fr: true,
      refreshes: true,
      overviewBack: true,
    }),
  seatAcceptedFr: () =>
    carded('fr: Table 8 accepted, the message in French beside Annuler', {
      fr: true,
      then: [{ kind: 'accept', table: 't8' }],
    }),
  seatAllOneRefusedFr: () =>
    carded('fr: Accept all with Table 8 changed, the message in French beside Annuler', {
      fr: true,
      then: [
        { kind: 'colleague', at: 't8' },
        { kind: 'accept', table: null },
      ],
    }),
} satisfies Record<string, () => SeatStart>;

export type SeatStateName = keyof typeof SEAT_STATES;

export const SEAT_STATE_NAMES = Object.keys(SEAT_STATES) as SeatStateName[];

export function seatStateOf(raw: string | null | undefined): SeatStateName {
  return raw != null && Object.hasOwn(SEAT_STATES, raw) ? (raw as SeatStateName) : 'seatEmpty';
}

export function seatStart(state: SeatStateName): SeatStart {
  return SEAT_STATES[state]();
}

/** Where the demo's Refresh Seating is while the plan reloads: in its place, or aside where the stacked bar leaves room only for the heading and Refreshing… (qa3's #194481). */
export function seatRefreshPlace(refreshing: boolean, barStacked: boolean): 'shown' | 'aside' {
  return refreshing && barStacked ? 'aside' : 'shown';
}

export function seatHref(state: SeatStateName): string {
  return `/demo/assistant-seating?state=${state}`;
}

export const COLLEAGUE: Readonly<
  Record<'t7' | 't8', { party: string; chairs: readonly number[] }>
> = {
  t7: { party: 'ines', chairs: [8, 9] },
  t8: { party: 'marta', chairs: [9] },
};

export function colleagueSeats(plan: Plan, at: 't7' | 't8'): Mark[] {
  const one = COLLEAGUE[at];
  const party = plan.tray.find((p) => p.id === one.party);
  const item = plan.items.find((it) => it.id === at);
  if (party == null || item == null) return [];
  return membersOf(party).flatMap((who, k) => {
    const chair = one.chairs[k];
    return chair == null || item.chairs[chair]?.state !== 'empty'
      ? []
      : [{ table: at, chair, who, party: party.id }];
  });
}

export function seatedOn(plan: Plan, marks: readonly Mark[]): { items: Item[]; tray: Party[] } {
  const gone = new Set(marks.map((mark) => mark.party));
  return {
    items: plan.items.map((item) => ({
      ...item,
      chairs: item.chairs.map((chair, index) => {
        const mark = marks.find((one) => one.table === item.id && one.chair === index);
        return mark == null || chair.state !== 'empty'
          ? chair
          : { state: 'taken' as const, who: mark.who };
      }),
    })),
    tray: plan.tray.filter((party) => !gone.has(party.id)),
  };
}

export function unseatedOn(
  plan: Plan,
  marks: readonly Mark[],
  parties: readonly Party[],
): { items: Item[]; tray: Party[] } {
  const back = parties.filter((party) => !plan.tray.some((one) => one.id === party.id));
  return {
    items: plan.items.map((item) => ({
      ...item,
      chairs: item.chairs.map((chair, index) => {
        const mark = marks.find((one) => one.table === item.id && one.chair === index);
        return mark == null || chair.state !== 'taken' || chair.who !== mark.who
          ? chair
          : { state: 'empty' as const, who: null };
      }),
    })),
    tray: [...plan.tray, ...back],
  };
}

export function markedOn(items: readonly Item[], marks: readonly Mark[]): Item[] {
  return items.map((item) => {
    const mine = marks.filter((mark) => mark.table === item.id);
    if (mine.length === 0 && !item.chairs.some((chair) => chair.proposed != null)) return item;
    return {
      ...item,
      chairs: item.chairs.map((chair, index) => {
        const mark = mine.find((one) => one.chair === index);
        const plain: Chair = chair.proposed == null ? chair : { ...chair, proposed: undefined };
        return mark == null || chair.state !== 'empty' ? plain : { ...chair, proposed: mark.who };
      }),
    };
  });
}

export function marksKey(marks: readonly Mark[]): string {
  return marks.map((mark) => `${mark.table}.${mark.chair}.${mark.who}`).join('|');
}

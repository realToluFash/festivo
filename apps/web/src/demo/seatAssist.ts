import {
  NO_PROPOSAL,
  accepted,
  isChanged,
  proposedParties,
  stampOf,
  withoutProposal,
} from './autoSeat.ts';
import { demoWords } from './demoWords.ts';
import {
  type Item,
  type Party,
  type Plan,
  membersOf,
  peopleIn,
  planSummary,
  readingOrder,
  SW,
} from './seating.ts';
import type { Ui } from './seatingSeed.ts';

export const SEAT_WORDS = {
  chipEveryone: 'Seat everyone without a seat',
  chipGroup: 'Seat the {{group}}',
  chipFill: 'Fill the tables with space',
  typedAsk: 'Seat everyone, families together, Adaeze near a door',
  planFor: 'A plan for {{n}} of {{m}} guests without a seat.',
  askRest: 'Ask again for the rest once you’ve accepted these.',
  people_one: '1 person',
  people_other: '{{count}} people',
  why: 'Why:',
  tableProposed: ', seats proposed by the assistant',
  accept: 'Accept',
  discard: 'Discard',
  acceptAt: 'Accept {{table}}',
  discardAt: 'Discard {{table}}',
  acceptAll_one: 'Accept all (1 guest)',
  acceptAll_other: 'Accept all ({{count}} guests)',
  notPlaced: 'Not placed',
  notPlacedLine: 'Not placed:',
  leftOut: 'Left out',
  leftOutLine: 'Left out:',
  seatedRow_one: 'Seated · 1 person',
  seatedRow_other: 'Seated · {{count}} people',
  seatedAt: '{{n}} seated at {{table}}. Guests aren’t told until you message them.',
  seatedAll: '{{guests}} seated at {{tables}}.',
  guests_one: '1 guest',
  guests_other: '{{count}} guests',
  tables_one: '1 table',
  tables_other: '{{count}} tables',
  changed: '{{table}} changed since this was proposed. Ask again for {{table}}.',
  discardedRow_one: '{{table}}’s proposal discarded. That 1 is back under Without a seat.',
  discardedRow_other:
    '{{table}}’s proposal discarded. Those {{count}} are back under Without a seat.',
  discardedCard_one: 'This proposal is discarded. That 1 is back under Without a seat.',
  discardedCard_other: 'This proposal is discarded. Those {{count}} are back under Without a seat.',
  discardedAll_one: 'The rest of this proposal is discarded. That 1 is back under Without a seat.',
  discardedAll_other:
    'The rest of this proposal is discarded. Those {{count}} are back under Without a seat.',
  nobody: 'Everyone who is coming has a seat.',
  autoHas:
    'Auto-seat by group has a proposal on this plan. Accept or discard it, then ask me to seat guests.',
  autoEnded:
    'Auto-seat by group proposed since this. Ask again once that proposal is accepted or discarded.',
  banner: 'Dashed seats are proposed, not seated. Nobody is messaged until you accept.',
  lookedPlan_one: 'the seating plan: 1 table',
  lookedPlan_other: 'the seating plan: {{count}} tables',
  lookedWithout_one: '1 guest without a seat',
  lookedWithout_other: '{{count}} guests without a seat',
  lookedOver: '{{sent}} of {{count}} guests without a seat',
  plusUnnamed: '{{names}} + {{n}}',
  guestsOf_one: '1 guest of {{name}}',
  guestsOf_other: '{{count}} guests of {{name}}',
} as const;

export const SA = SEAT_WORDS;
const { filled: say, many, listed } = demoWords(SA, { locale: 'en-GB' });

export { many as seatMany, say as seatSay };

/** The server's reasons (`assistant.left_out.…`): the checks this story adds, and sc-3985's two. */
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

export const LEFT_OUT_FR = {
  label: 'Hors proposition :',
  outOfReach: 'concerne un élément que vous ne voyez pas ici',
} as const;

export const SEAT_STATES = [
  'seatAskEmpty',
  'seatAskCredits',
  'seatAskTyped',
  'seatProposed',
  'seatProposedList',
  'seatAccepted',
  'seatStale',
  'seatAllOneRefused',
  'seatRowDiscarded',
  'seatCardDiscarded',
  'seatCardDiscardedRest',
  'seatNobody',
  'seatAutoHas',
  'seatAutoEnded',
  'seatQuestionsOnly',
  'seatQuestionsOnlyAsk',
  'seatExplainsOnly',
  'seatOver500',
  'seatLeftOutFr',
] as const;

export type SeatState = (typeof SEAT_STATES)[number];

export function seatStateOf(raw: string | null): SeatState | null {
  return SEAT_STATES.find((one) => one === raw) ?? null;
}

export const SEAT_STATE_NAMES: Record<SeatState, string> = {
  seatAskEmpty: 'Empty: the three chips, and 12 of 100 included drafts left this month',
  seatAskCredits: 'Empty: the chips, and A draft costs 13 credits · 240 credits left',
  seatAskTyped: 'Empty: an ask with instructions typed in the input',
  seatProposed: 'The card: three tables with Why, Not placed and Left out; dashed seats',
  seatProposedList: 'The card beside the List, the banner over it',
  seatAccepted: 'Table 8 accepted: seated, the message with Undo',
  seatStale: 'Table 8’s Accept refused: it changed since the proposal',
  seatAllOneRefused: 'Accept all with Table 8 changed: two tables seated, one refused, Undo',
  seatRowDiscarded: 'Table 4’s row discarded, its two back under Without a seat',
  seatCardDiscarded: 'The card’s Discard with nothing handled: This proposal is discarded',
  seatCardDiscardedRest: 'The card’s Discard after Table 8 was accepted: The rest of this proposal',
  seatNobody: 'Nobody to seat: no chips, the line',
  seatAutoHas: 'Auto-seat by group has a proposal: no chips, the line',
  seatAutoEnded: 'The card ended by an Auto-seat proposal',
  seatQuestionsOnly: 'Questions only, with Add credits (billing.manage)',
  seatQuestionsOnlyAsk: 'Questions only, with Ask an owner',
  seatExplainsOnly: 'Explains only, without seating.manage',
  seatOver500: 'Over 500 without a seat: 500 of 640 sent, Ask again for the rest',
  seatLeftOutFr: 'fr at 320 CSS px: the longest Left out reason, whole',
};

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

export function groupChip(tray: readonly Party[], locale: string): string | null {
  const counts = new Map<string, number>();

  for (const party of tray)
    if (party.reply === 'coming' && party.group != null && peopleIn(party) > 0)
      counts.set(party.group, (counts.get(party.group) ?? 0) + peopleIn(party));
  const ranked = [...counts].sort(
    ([a, n], [b, m]) => m - n || a.localeCompare(b, locale, { sensitivity: 'base' }),
  );

  return ranked[0]?.[0] ?? null;
}

export function chipWords(chip: Chip, group: string | null): string {
  if (chip === 'group') return say(SA.chipGroup, { group: group ?? '' });
  return chip === 'everyone' ? SA.chipEveryone : chip === 'fill' ? SA.chipFill : SA.typedAsk;
}

export function chipsOf(tray: readonly Party[], locale: string): Chip[] {
  return groupChip(tray, locale) == null ? ['everyone', 'fill'] : ['everyone', 'group', 'fill'];
}

export function comingWithout(tray: readonly Party[]): number {
  return tray
    .filter((party) => party.reply === 'coming')
    .reduce((sum, party) => sum + peopleIn(party), 0);
}

export interface PlanTable {
  table: string;
  seats: readonly { party: string; chairs: readonly number[] }[];
  why: string;
}

export interface Proposal {
  tables: readonly PlanTable[];
  notPlaced: readonly { party: string; why: string }[];
  leftOut: readonly { party: string; reason: LeftOutReason }[];
}

const MARTA = {
  party: 'marta',
  why: 'Her need asks for a seat near an exit, and Tables 1 and 5, by the doors, are full; seat her by hand.',
};

const EVERYONE: Proposal = {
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

/** The sample answers, one per ask; their words are the model's, so they are sample, never spec. */
export const PROPOSALS: Readonly<Record<Chip, Proposal>> = {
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
        table: 't7',
        seats: [{ party: 'ines', chairs: [8, 9] }],
        why: 'Its two free chairs sit together, for Inês and Rui Duarte.',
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

/** `cleared` is a row the card's Discard cleared: it leaves the card, and the card's one line takes its place. */
export type RowAt = 'pending' | 'accepted' | 'stale' | 'discarded' | 'cleared';

export interface SeatRow {
  table: string;
  name: string;
  why: string;
  at: RowAt;
  parties: readonly string[];
  people: number;
  /** An accepted row's guests, kept here because accepting takes them out of the tray. */
  seated?: readonly Party[];
}

/** The asker's own proposal, in their conversation (Groomed, 10 Dec), never the event's. Its chairs are marked on the plan and stamped as Auto-seat stamps them, so a changed table is refused the same way. */
export interface SeatAssist {
  phase: 'card' | 'ended';
  asked: Chip;
  rows: readonly SeatRow[];
  /** Each with its guest, kept because seating them by hand takes them out of the tray. */
  notPlaced: readonly (Proposal['notPlaced'][number] & { guest?: Party | undefined })[];
  leftOut: readonly (Proposal['leftOut'][number] & { guest?: Party | undefined })[];
  /** Without a seat over sc-3984's bound: the first `sent` of `total` went as rows. */
  over: { sent: number; total: number } | null;
  /** Everyone sent with the ask, fixed when the card arrives: the m of "A plan for n of m". */
  sent: number;
  /** The guests in its rows when the card arrives: the n of "A plan for n of m", fixed too (Decided, 14 Dec). */
  planned: number;
  said: string | null;
}

function markedWith(item: Item, party: Party, chairs: readonly number[]): Item {
  const who = membersOf(party);

  return {
    ...item,
    chairs: item.chairs.map((chair, index) => {
      const k = chairs.indexOf(index);

      return k < 0 || who[k] == null || chair.state !== 'empty'
        ? chair
        : { ...chair, proposed: who[k], proposedParty: party.id };
    }),
  };
}

/** A party keeps its place only while every chair proposed for it is still empty, so no row splits a party or counts a guest with no dashed chair. */
function fits(item: Item, chairs: readonly number[]): boolean {
  return chairs.every((index) => item.chairs[index]?.state === 'empty');
}

function inTray<T extends { party: string }>(
  ones: readonly T[],
  parties: ReadonlyMap<string, Party>,
): (T & { guest: Party })[] {
  return ones.flatMap((one) => {
    const guest = parties.get(one.party);

    return guest == null ? [] : [{ ...one, guest }];
  });
}

export function proposedOn(ui: Ui, asked: Chip, over: SeatAssist['over'] = null): Ui {
  const proposal = PROPOSALS[asked];
  const parties = new Map(ui.tray.map((party) => [party.id, party]));
  const cleared: Plan = withoutProposal(ui.plan);
  const placed = new Map(
    proposal.tables.map((one) => {
      const item = cleared.items.find((each) => each.id === one.table);

      return [
        one.table,
        one.seats.flatMap((seat) => {
          const party = parties.get(seat.party);

          return party == null || item == null || !fits(item, seat.chairs)
            ? []
            : [{ party, chairs: seat.chairs }];
        }),
      ] as const;
    }),
  );
  const plan: Plan = {
    ...cleared,
    items: cleared.items.map((item) =>
      (placed.get(item.id) ?? []).reduce(
        (now, seat) => markedWith(now, seat.party, seat.chairs),
        item,
      ),
    ),
  };
  const rows: SeatRow[] = readingOrder(
    plan.items.filter((item) => proposal.tables.some((one) => one.table === item.id)),
  )
    .map((item) => {
      const one = proposal.tables.find((table) => table.table === item.id);
      const held = (placed.get(item.id) ?? []).map((seat) => seat.party);

      return {
        table: item.id,
        name: item.name,
        why: one?.why ?? '',
        at: 'pending' as const,
        parties: held.map((party) => party.id),
        people: held.reduce((sum, party) => sum + peopleIn(party), 0),
      };
    })
    .filter((row) => row.parties.length > 0);

  return {
    ...ui,
    plan,
    auto: {
      ...NO_PROPOSAL,
      stamps: Object.fromEntries(
        plan.items
          .filter((item) => rows.some((row) => row.table === item.id))
          .map((item) => [item.id, stampOf(item)]),
      ),
    },
    assist: {
      phase: 'card',
      asked,
      rows,
      notPlaced: inTray(proposal.notPlaced, parties),
      leftOut: inTray(proposal.leftOut, parties),
      over,
      sent: over?.sent ?? comingWithout(ui.tray),
      planned: rows.reduce((sum, row) => sum + row.people, 0),
      said: null,
    },
  };
}

/** A pending or refused row as the plan has it now: a guest seated by hand or no longer coming has left it (AC, A guest who leaves the proposal). */
export function liveRow(plan: Plan, row: SeatRow): SeatRow {
  if (row.at !== 'pending' && row.at !== 'stale') return row;
  const item = plan.items.find((one) => one.id === row.table);

  return {
    ...row,
    parties: item == null ? [] : proposedParties(item),
    people: item == null ? 0 : item.chairs.filter((chair) => chair.proposed != null).length,
  };
}

export function pendingRows(assist: SeatAssist | null | undefined): SeatRow[] {
  return assist?.phase !== 'card'
    ? []
    : assist.rows.filter((row) => row.at === 'pending' || row.at === 'stale');
}

/** A row still holding a guest as the plan has it now; a row emptied since the card arrived has nobody to accept or to end. */
export function hasPending(plan: Plan, assist: SeatAssist | null | undefined): boolean {
  return pendingRows(assist).some((row) => liveRow(plan, row).people > 0);
}

export function assistPending(ui: Pick<Ui, 'assist' | 'plan'>): boolean {
  return hasPending(ui.plan, ui.assist);
}

export function tableProposedWords(ui: Pick<Ui, 'assist' | 'auto' | 'plan'>): string {
  return ui.auto.by == null && assistPending(ui) ? SA.tableProposed : SW.tableProposed;
}

export function acceptable(assist: SeatAssist): number {
  return assist.rows
    .filter((row) => row.at === 'pending')
    .reduce((sum, row) => sum + row.people, 0);
}

function withRows(assist: SeatAssist, change: (row: SeatRow) => SeatRow): SeatAssist {
  return { ...assist, rows: assist.rows.map(change) };
}

function seatedRow(now: Ui, row: SeatRow): SeatRow {
  const live = liveRow(now.plan, row);

  return {
    ...live,
    at: 'accepted',
    seated: live.parties
      .map((id) => now.tray.find((party) => party.id === id))
      .filter((party): party is Party => party != null),
  };
}

export function acceptSeats(now: Ui, ids: readonly string[] | null): Ui {
  const assist = now.assist;
  if (assist?.phase !== 'card') return now;
  const asked = assist.rows.filter(
    (row) =>
      row.at === 'pending' &&
      (ids == null || ids.includes(row.table)) &&
      liveRow(now.plan, row).people > 0,
  );
  if (asked.length === 0) return now;
  const changed = asked.filter((row) => {
    const item = now.plan.items.find((one) => one.id === row.table);

    return item == null || isChanged(item, now.auto);
  });
  const ok = asked.filter((row) => !changed.includes(row));
  const refusal = changed.map((row) => say(SA.changed, { table: row.name })).join(' ');
  const next = withRows(assist, (row) =>
    changed.includes(row) ? { ...row, at: 'stale' } : ok.includes(row) ? seatedRow(now, row) : row,
  );

  if (ok.length === 0) return { ...now, assist: next, bar: null, undo: null, spoken: refusal };
  const done = accepted(
    now.plan,
    now.tray,
    ok.map((row) => row.table),
  );
  const words =
    ids != null && ok.length === 1 && changed.length === 0
      ? say(SA.seatedAt, { n: done.guests, table: ok[0]?.name ?? '' })
      : [
          say(SA.seatedAll, {
            guests: many('guests', done.guests),
            tables: many('tables', ok.length),
          }),
          refusal,
        ]
          .filter((one) => one !== '')
          .join(' ');

  return {
    ...now,
    plan: done.plan,
    tray: done.tray,
    auto: {
      ...now.auto,
      stamps: Object.fromEntries(
        Object.entries(now.auto.stamps).filter(([id]) => !ok.some((row) => row.table === id)),
      ),
    },
    assist: next,
    undo: {
      plan: now.plan,
      tray: now.tray,
      auto: now.auto,
      assist: withRows(assist, (row) => (changed.includes(row) ? { ...row, at: 'stale' } : row)),
    },
    bar: { kind: 'undo', words, does: 'undo' },
    save: 'saving',
    spoken: words,
  };
}

export function discardSeats(now: Ui, id: string | null): Ui {
  const assist = now.assist;
  if (assist?.phase !== 'card') return now;
  const gone = pendingRows(assist).filter((row) => id == null || row.table === id);
  const live = new Map(gone.map((row) => [row, liveRow(now.plan, row).people]));
  const people = [...live.values()].reduce((sum, n) => sum + n, 0);
  const handled = assist.rows.some((row) => row.at === 'accepted' || row.at === 'discarded');
  const words =
    id != null
      ? many('discardedRow', people, { table: gone[0]?.name ?? '' })
      : many(handled ? 'discardedAll' : 'discardedCard', people);
  let plan = now.plan;

  for (const row of gone) plan = withoutProposal(plan, row.table);

  return {
    ...now,
    plan,
    auto: {
      ...now.auto,
      stamps: Object.fromEntries(
        Object.entries(now.auto.stamps).filter(([key]) => !gone.some((row) => row.table === key)),
      ),
    },
    assist: {
      ...withRows(assist, (row) =>
        gone.includes(row)
          ? { ...row, at: id == null ? 'cleared' : 'discarded', people: live.get(row) ?? 0 }
          : row,
      ),
      said: id == null ? words : assist.said,
    },
    bar: null,
    undo: null,
    spoken: words,
  };
}

/** `before` is the plan as it was until Auto-seat's proposal replaced it, so the rows are read without Auto-seat's own chairs. A card with no row left holding a guest stays, its open rows cleared so they never read Auto-seat's chairs as their own. */
export function endedByAuto(now: Ui, before: Plan = now.plan): Ui {
  const assist = now.assist;
  if (assist?.phase !== 'card') return now;
  if (hasPending(before, assist))
    return { ...now, assist: { ...assist, phase: 'ended' }, spoken: SA.autoEnded };

  return {
    ...now,
    assist: withRows(assist, (row) =>
      row.at === 'pending' || row.at === 'stale' ? { ...row, at: 'cleared', people: 0 } : row,
    ),
  };
}

export function firstName(name: string): string {
  return name.split(/\s+/u)[0] ?? name;
}

/** First names, as the client resolves them from data.references; a companion with no name of their own is counted after the guest they came with ("Amaka + 2 and Imran"), or, with that guest seated elsewhere or not coming, by their full name, as the tray does ("2 guests of Amaka Eze"). */
export function namesOf(parties: readonly Party[]): string {
  const named: string[] = [];

  for (const party of parties) {
    const who = membersOf(party);
    const unnamed = who.filter((one) => one.startsWith('Guest of ')).length;
    const [lead, ...rest] = who.filter((one) => !one.startsWith('Guest of ')).map(firstName);

    const theirs = party.without ?? (party.behind === true ? party.name : null);

    if (theirs != null) {
      named.push(...(lead == null ? [] : [lead]), ...rest);
      if (unnamed > 0) named.push(many('guestsOf', unnamed, { name: theirs }));
    } else if (lead != null)
      named.push(unnamed === 0 ? lead : say(SA.plusUnnamed, { names: lead, n: unnamed }), ...rest);
  }

  return listed(named);
}

export function lookedAtSeats(
  plan: Plan,
  tray: readonly Party[],
  over: SeatAssist['over'],
): string[] {
  return [
    many('lookedPlan', planSummary(plan, tray).tables),
    over == null
      ? many('lookedWithout', comingWithout(tray))
      : say(SA.lookedOver, { sent: over.sent, count: over.total }),
  ];
}

export function planLine(assist: SeatAssist): string {
  return say(SA.planFor, { n: assist.planned, m: assist.sent });
}

import { ALLOWANCE, type Allowance, charged } from './assistantDraft.ts';
import {
  type Item,
  type Reader,
  EARLIEST,
  LASTS_MAX,
  LATEST,
  MAIN,
  MOST_ITEMS,
  OWNER_MAX,
  ROLE_MAX,
  RW,
  TITLE_MAX,
  atLimit,
  dayName,
  sampleItems,
  startsCell,
  timeOf,
} from './schedule.ts';

/** sc-3995: the assistant drafts a running order beside Schedule; each line is accepted or discarded on its own. */
export const RO = {
  draftChip: 'Draft a running order',
  speechChip: 'Fit a 30-minute speech before dinner',
  changes: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} for the schedule`,
  nothingToAccept: 'Nothing to accept',
  allDiscarded: 'Every line was discarded. Nothing changed.',
  restDiscarded: 'The rest of this draft was discarded.',
  notCharged: 'Every line was left out, so this draft was not charged.',
  newItem: 'New item',
  change: 'Change',
  starts: RW.starts,
  lasts: RW.lasts,
  to: 'to',
  accept: 'Accept',
  discard: 'Discard',
  acceptAll: 'Accept all',
  acceptAt: (title: string, time: string) => `Accept ${title}, ${time}`,
  discardAt: (title: string, time: string) => `Discard ${title}, ${time}`,
  added: 'Added',
  saved: 'Saved',
  changedSince: 'Changed since this was proposed',
  deletedSince: 'Deleted since this was proposed',
  limit: RW.limit,
  notBack: (title: string) => `${title} was not put back.`,
  discarded: (title: string) => `${title} discarded.`,
  savedAll: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} saved.`,
  undoneAll: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} undone.`,
  leftOut: 'Left out',
  leftOutLine: 'Left out:',
  details: 'the event’s details',
  items: (n: number, locale: string) =>
    n === 0
      ? 'no schedule items'
      : `${n.toLocaleString(locale)} ${n === 1 ? 'schedule item' : 'schedule items'}`,
  nothing:
    'This schedule has no dinner, so there is nothing to fit the speech before. Nothing was proposed. Say when the speech should start, or add dinner to the schedule first.',
} as const;

export type LeftReason = 'outside' | 'limits' | 'fixed' | 'over' | 'incomplete' | 'outOfReach';

export const LEFT_REASON: Record<LeftReason, string> = {
  outside: 'it starts outside the event’s times',
  limits: 'it breaks the schedule’s limits',
  fixed: 'it moves an item with a fixed time',
  over: 'the schedule would pass 200 items',
  incomplete: 'it was incomplete',
  outOfReach: 'it names something you can’t see here',
};

export const LEFT_FR = {
  label: 'Hors proposition :',
  outOfReach: 'concerne un élément que vous ne voyez pas ici',
  outside: 'cela commence en dehors des horaires de l’événement',
  limits: 'cela dépasse les limites du programme',
} as const;

export type Chip = 'draft' | 'speech';

export type LineAt = 'open' | 'added' | 'saved' | 'changed' | 'deleted' | 'limit';

/** A line of the proposal. A change carries the item as the proposal read it, so Accept can tell whether it has moved on since (412) or gone (404). */
export interface Line {
  key: string;
  kind: 'new' | 'change';
  itemId: string | null;
  starts: string;
  lasts: number | null;
  title: string;
  place: string | null;
  owner: string | null;
  role: string | null;
  from: Item | null;
  at: LineAt;
  saved: Item | null;
  notBack: boolean;
}

export interface LeftLine {
  key: string;
  reason: LeftReason;
  /** The line as proposed, for the schedule's own rules; none for sc-3985's two, which may name what the person cannot see. */
  shown: { starts: string; title: string } | null;
}

export interface Proposal {
  chip: Chip;
  lines: Line[];
  leftOut: LeftLine[];
  looked: number;
  discarded: 'all' | 'rest' | null;
}

const byId = (items: readonly Item[], id: string): Item | undefined =>
  items.find((one) => one.id === id);

function added(
  key: string,
  starts: string,
  lasts: number,
  title: string,
  place: string | null,
  role: string | null,
  owner: string | null,
): Line {
  return {
    key,
    kind: 'new',
    itemId: null,
    starts,
    lasts,
    title,
    place,
    owner,
    role,
    from: null,
    at: 'open',
    saved: null,
    notBack: false,
  };
}

function moved(key: string, from: Item | undefined, starts: string, lasts: number | null): Line[] {
  if (from == null) return [];

  return [
    {
      key,
      kind: 'change',
      itemId: from.id,
      starts,
      lasts,
      title: from.title,
      place: from.place,
      owner: from.owner,
      role: from.role,
      from,
      at: 'open',
      saved: null,
      notBack: false,
    },
  ];
}

export function draftLines(items: readonly Item[]): Line[] {
  return inTimeOrder([
    added(
      'signing',
      '2026-11-06T14:45',
      15,
      'Signing the register',
      null,
      'Officiant',
      'Father Okafor',
    ),
    ...moved('photos', byId(items, 'photos'), '2026-11-06T15:05', 55),
    added('cake', '2026-11-06T19:00', 10, 'Cake cutting', 'Ballroom', 'MC', 'Kemi Adebayo'),
    ...moved('speeches', byId(items, 'speeches'), '2026-11-06T19:10', 40),
    added('sendoff', '2026-11-07T00:45', 15, 'Send-off', 'Garden', 'Venue', 'Ebele Nwosu'),
  ]);
}

export function speechLines(items: readonly Item[]): Line[] {
  return inTimeOrder([
    added('speech', '2026-11-06T17:15', 30, 'Speech', 'Ballroom', null, null),
    ...moved('dinner', byId(items, 'dinner'), '2026-11-06T17:45', 75),
  ]);
}

export function inTimeOrder(lines: readonly Line[]): Line[] {
  return [...lines].sort((a, b) => a.starts.localeCompare(b.starts) || a.key.localeCompare(b.key));
}

/** The schedule's own rules, for any item a planner did not type: a draft's (sc-3995) or an earlier schedule's (sc-206154). */
export function ruleBrokenBy(
  one: Pick<Item, 'starts' | 'title' | 'lasts' | 'owner' | 'role'>,
): 'outside' | 'limits' | null {
  if (one.starts < EARLIEST || one.starts > LATEST) return 'outside';
  const broken =
    one.title.trim() === '' ||
    one.title.length > TITLE_MAX ||
    (one.lasts != null && (one.lasts < 0 || one.lasts > LASTS_MAX)) ||
    (one.owner?.length ?? 0) > OWNER_MAX ||
    (one.role?.length ?? 0) > ROLE_MAX;

  return broken ? 'limits' : null;
}

export function leftOutBy(line: Line): LeftReason | null {
  const broken = ruleBrokenBy(line);
  if (broken != null) return broken;
  if (line.kind === 'change' && line.from?.fixed === true) return 'fixed';

  return null;
}

/** New items count towards 200 in time order, so the earliest are kept. */
export function heldTo200(lines: readonly Line[], count: number): { kept: Line[]; over: Line[] } {
  let room = MOST_ITEMS - count;
  const kept: Line[] = [];
  const over: Line[] = [];
  inTimeOrder(lines).forEach((line) => {
    if (line.kind === 'change') return kept.push(line);
    if (room > 0) {
      room -= 1;
      return kept.push(line);
    }

    return over.push(line);
  });

  return { kept, over };
}

export function checked(
  chip: Chip,
  lines: readonly Line[],
  items: readonly Item[],
  extra: readonly LeftLine[] = [],
): Proposal {
  const ruled = lines.map((line) => ({ line, reason: leftOutBy(line) }));
  const { kept, over } = heldTo200(
    ruled.filter((one) => one.reason == null).map((one) => one.line),
    items.length,
  );
  const ruledOut = [
    ...ruled
      .filter((one): one is { line: Line; reason: LeftReason } => one.reason != null)
      .map(({ line, reason }) => ({
        key: line.key,
        reason,
        shown: { starts: line.starts, title: line.title },
      })),
    ...over.map((line) => ({
      key: line.key,
      reason: 'over' as const,
      shown: { starts: line.starts, title: line.title },
    })),
  ].sort((a, b) => a.shown.starts.localeCompare(b.shown.starts));

  return {
    chip,
    lines: kept,
    leftOut: [...ruledOut, ...extra],
    looked: items.length,
    discarded: null,
  };
}

export function proposalFor(chip: Chip, items: readonly Item[]): Proposal | null {
  if (chip === 'speech' && !items.some((one) => one.id === 'dinner')) return null;

  return checked(chip, chip === 'speech' ? speechLines(items) : draftLines(items), items);
}

export function everyReason(items: readonly Item[]): Proposal {
  const outside = added(
    'walk',
    '2026-11-05T05:30',
    30,
    'Venue walk-through',
    null,
    'Venue',
    'Ebele Nwosu',
  );
  const long = added(
    'soundcheck',
    '2026-11-06T10:00',
    800,
    'Band sound check',
    'Ballroom',
    'DJ',
    'Femi Ade',
  );
  const fixed = moved('ceremony', byId(items, 'ceremony'), '2026-11-06T14:15', 45);

  return checked('draft', [...draftLines(items), outside, long, ...fixed], items, [
    { key: 'incomplete', reason: 'incomplete', shown: null },
    { key: 'reach', reason: 'outOfReach', shown: null },
  ]);
}

export function allLeftOut(items: readonly Item[]): Proposal {
  const outside = added(
    'walk',
    '2026-11-05T05:30',
    30,
    'Venue walk-through',
    null,
    'Venue',
    'Ebele Nwosu',
  );
  const fixed = moved('ceremony', byId(items, 'ceremony'), '2026-11-06T14:15', 45);

  return checked('draft', [outside, ...fixed], items, [
    { key: 'reach', reason: 'outOfReach', shown: null },
  ]);
}

export const isOpen = (line: Line): boolean => line.at === 'open';

const same = (a: Item | null | undefined, b: Item | null | undefined): boolean =>
  a != null && b != null && JSON.stringify(a) === JSON.stringify(b);

/** The item a line saves: a new item with Fixed time and Show to guests off and no note or course; a change moves Starts and Lasts only. */
export function itemFor(line: Line, id: string): Item {
  if (line.kind === 'change' && line.from != null)
    return { ...line.from, starts: line.starts, lasts: line.lasts };

  return {
    id,
    title: line.title,
    starts: line.starts,
    lasts: line.lasts,
    place: line.place,
    owner: line.owner,
    role: line.role,
    note: null,
    fixed: false,
    guests: false,
    course: null,
  };
}

/** One Accept against the schedule as it is now: 404, 412 and 409 refuse the line alone. */
export function acceptOne(
  items: readonly Item[],
  line: Line,
  newId: string,
): { items: Item[]; line: Line } {
  if (!isOpen(line)) return { items: [...items], line };
  if (line.kind === 'change') {
    const now = items.find((one) => one.id === line.itemId);
    if (now == null) return { items: [...items], line: { ...line, at: 'deleted' } };
    if (!same(now, line.from)) return { items: [...items], line: { ...line, at: 'changed' } };
    const saved = itemFor(line, now.id);

    return {
      items: items.map((one) => (one.id === now.id ? saved : one)),
      line: { ...line, at: 'saved', saved },
    };
  }
  if (items.length >= MOST_ITEMS) return { items: [...items], line: { ...line, at: 'limit' } };
  const saved = itemFor(line, newId);

  return { items: [...items, saved], line: { ...line, itemId: newId, at: 'added', saved } };
}

export function acceptAll(
  items: readonly Item[],
  lines: readonly Line[],
  idOf: (line: Line) => string,
): { items: Item[]; lines: Line[] } {
  let now = [...items];
  const done = inTimeOrder(lines).map((line) => {
    const one = acceptOne(now, line, idOf(line));
    now = one.items;
    return one.line;
  });

  return { items: now, lines: done };
}

/** Undo: an added item comes off and a changed one gets its before back, and each line is open again; one someone changed or deleted since stays Added or Saved. */
export function undoLines(
  items: readonly Item[],
  lines: readonly Line[],
  keys: readonly string[],
): { items: Item[]; lines: Line[]; notBack: string[]; opened: string[] } {
  let now = [...items];
  const notBack: string[] = [];
  const opened: string[] = [];
  const next = lines.map((line) => {
    if (!keys.includes(line.key) || line.saved == null) return line;
    const there = now.find((one) => one.id === line.saved?.id);
    if (!same(there, line.saved)) {
      notBack.push(line.title);
      return { ...line, notBack: true };
    }
    now =
      line.kind === 'new'
        ? now.filter((one) => one.id !== line.saved?.id)
        : now.map((one) => (one.id === line.saved?.id ? (line.from as Item) : one));
    opened.push(line.key);

    return {
      ...line,
      itemId: line.kind === 'new' ? null : line.itemId,
      at: 'open' as const,
      saved: null,
      notBack: false,
    };
  });

  return { items: now, lines: next, notBack, opened };
}

export function discardRest(proposal: Proposal): Proposal {
  const kept = proposal.lines.filter((line) => line.saved != null);

  return { ...proposal, lines: kept, discarded: kept.length === 0 ? 'all' : 'rest' };
}

export function discardLine(proposal: Proposal, key: string): Proposal {
  const lines = proposal.lines.filter((line) => line.key !== key);

  return { ...proposal, lines, discarded: lines.length === 0 ? 'all' : proposal.discarded };
}

export function discardedWords(proposal: Proposal): string | null {
  if (proposal.discarded === 'all') return RO.allDiscarded;
  if (proposal.discarded === 'rest') return RO.restDiscarded;

  return null;
}

export function whenOf(line: { starts: string }, day: string, reader: Reader): string {
  return startsCell({ starts: line.starts } as Item, day, reader);
}

export function lengthOf(lasts: number | null): string {
  return lasts == null ? RW.noLength : RW.minutes(lasts);
}

export function whoOf(line: Line): string {
  return [line.place ?? MAIN, line.role, line.owner ?? RW.noOwner]
    .filter((one): one is string => one != null && one !== '')
    .join(' · ');
}

export function cardDay(proposal: Proposal): string {
  return (
    proposal.lines[0]?.starts ??
    proposal.leftOut.find((one) => one.shown != null)?.shown?.starts ??
    '2026-11-06'
  ).slice(0, 10);
}

export function dayLine(proposal: Proposal, reader: Reader): string {
  return dayName(cardDay(proposal), reader);
}

export function acceptName(line: Line, day: string, reader: Reader): string {
  return RO.acceptAt(line.title, whenOf(line, day, reader));
}

export function discardName(line: Line, day: string, reader: Reader): string {
  return RO.discardAt(line.title, whenOf(line, day, reader));
}

export function leftShown(one: LeftLine, reader: Reader): string | null {
  if (one.shown == null) return null;

  return `${dayName(one.shown.starts.slice(0, 10), reader)}, ${timeOf(one.shown.starts, reader)} · ${one.shown.title}`;
}

export function lookedAtRun(count: number, locale: string): string[] {
  return [RO.details, RO.items(count, locale)];
}

/** An all-left-out draft is not charged (sc-3989); the cost line reads the numbers again after each draft. */
export function afterDraft(allowance: Allowance, proposal: Proposal | null): Allowance {
  return proposal == null || proposal.lines.length === 0 ? allowance : charged(allowance);
}

export interface RunStart {
  name: string;
  items: Item[];
  manage: boolean;
  draftingOn: boolean;
  canBuy: boolean;
  allowance: Allowance;
  asked: Chip | null;
  proposal: Proposal | null;
  fr: boolean;
  toast: { words: string; keys: string[] } | null;
}

function begin(over: Partial<RunStart> & { name: string }): RunStart {
  return {
    items: sampleItems(),
    manage: true,
    draftingOn: true,
    canBuy: false,
    allowance: ALLOWANCE.included,
    asked: null,
    proposal: null,
    fr: false,
    toast: null,
    ...over,
  };
}

const withLines = (proposal: Proposal, lines: Line[]): Proposal => ({ ...proposal, lines });

function drafted(name: string, over: Partial<RunStart> = {}): RunStart {
  const items = over.items ?? sampleItems();

  return begin({
    name,
    asked: 'draft',
    proposal: over.proposal === undefined ? proposalFor('draft', items) : over.proposal,
    allowance: charged(ALLOWANCE.included),
    ...over,
    items,
  });
}

function photosMoved(items: readonly Item[]): Item[] {
  return items.map((one) => (one.id === 'photos' ? { ...one, starts: '2026-11-06T15:20' } : one));
}

const ids = (line: Line): string => `assistant-${line.key}`;

const RUN_STATES = {
  runEmpty: () =>
    begin({ name: 'runEmpty: both chips, “12 of 100 included drafts left this month”' }),
  runEmptyCredits: () =>
    begin({
      name: 'runEmptyCredits: both chips, “A draft costs 13 credits · 240 credits left”',
      allowance: ALLOWANCE.credits,
    }),
  runProposed: () =>
    drafted('runProposed: the card, two new items and two moves, then one after midnight'),
  runLeftOut: () => {
    const items = atLimit().slice(0, MOST_ITEMS - 2);

    return begin({
      name: 'runLeftOut: one line per reason, the schedule at 198 items',
      items,
      asked: 'draft',
      proposal: everyReason(items),
      allowance: charged(ALLOWANCE.included),
    });
  },
  runLeftOutFr: () => {
    const items = atLimit().slice(0, MOST_ITEMS - 2);

    return begin({
      name: 'runLeftOutFr: the left-out lines with fr’s label and sc-3985’s out_of_reach, for 320 px',
      items,
      asked: 'draft',
      proposal: everyReason(items),
      fr: true,
      allowance: charged(ALLOWANCE.included),
    });
  },
  runAllLeftOut: () =>
    begin({
      name: 'runAllLeftOut: reasons only, nothing to accept, not charged',
      asked: 'draft',
      proposal: allLeftOut(sampleItems()),
    }),
  runChanged: () => {
    const base = sampleItems();
    const proposal = proposalFor('draft', base) as Proposal;

    return drafted('runChanged: Photos changed since, no Accept on its line', {
      items: photosMoved(base),
      proposal: withLines(
        proposal,
        proposal.lines.map((line) => (line.key === 'photos' ? { ...line, at: 'changed' } : line)),
      ),
    });
  },
  runDeleted: () => {
    const base = sampleItems();
    const proposal = proposalFor('draft', base) as Proposal;

    return drafted('runDeleted: Speeches deleted since, no Accept on its line', {
      items: base.filter((one) => one.id !== 'speeches'),
      proposal: withLines(
        proposal,
        proposal.lines.map((line) => (line.key === 'speeches' ? { ...line, at: 'deleted' } : line)),
      ),
    });
  },
  runLimit: () => {
    const before = atLimit().slice(0, MOST_ITEMS - 3);
    const proposal = proposalFor('draft', before) as Proposal;

    return drafted('runLimit: the schedule reached 200 since, Cake cutting refused at Accept', {
      items: atLimit(),
      proposal: withLines(
        proposal,
        proposal.lines.map((line) => (line.key === 'cake' ? { ...line, at: 'limit' } : line)),
      ),
    });
  },
  runAllOneRefused: () => {
    const base = sampleItems();
    const proposal = proposalFor('draft', base) as Proposal;
    const done = acceptAll(photosMoved(base), proposal.lines, ids);
    const saved = done.lines.filter((line) => line.saved != null);

    return drafted('runAllOneRefused: Accept all, Photos refused and kept, four saved', {
      items: done.items,
      proposal: withLines(proposal, done.lines),
      toast: { words: RO.savedAll(saved.length), keys: saved.map((line) => line.key) },
    });
  },
  runUndo: () => {
    const base = sampleItems();
    const proposal = proposalFor('draft', base) as Proposal;
    const first = acceptAll(
      base,
      proposal.lines.filter((line) => line.key === 'signing'),
      ids,
    );
    const lines = proposal.lines.map((one) => first.lines.find((d) => d.key === one.key) ?? one);
    const rest = lines.filter((line) => line.at === 'open');
    const done = acceptAll(first.items, rest, ids);
    const all = lines.map((one) => done.lines.find((d) => d.key === one.key) ?? one);
    const back = undoLines(
      done.items,
      all,
      rest.map((line) => line.key),
    );

    return drafted(
      'runUndo: Signing added first, then Accept all and Undo; the other four open again',
      { items: back.items, proposal: withLines(proposal, back.lines) },
    );
  },
  runUndoRefused: () => {
    const base = sampleItems();
    const proposal = proposalFor('draft', base) as Proposal;
    const done = acceptAll(base, proposal.lines, ids);
    const touched = done.items.map((one) =>
      one.id === 'speeches' ? { ...one, starts: '2026-11-06T19:20' } : one,
    );
    const back = undoLines(
      touched,
      done.lines,
      done.lines.map((line) => line.key),
    );

    return drafted(
      'runUndoRefused: Undo after Accept all, Speeches changed since, Saved and not put back',
      {
        items: back.items,
        proposal: withLines(proposal, back.lines),
      },
    );
  },
  runDiscarded: () => {
    const proposal = proposalFor('draft', sampleItems()) as Proposal;

    return drafted('runDiscarded: the card’s Discard with nothing saved, nothing changed', {
      proposal: discardRest(proposal),
    });
  },
  runDiscardedAfterSave: () => {
    const base = sampleItems();
    const proposal = proposalFor('draft', base) as Proposal;
    const line = proposal.lines.find((one) => one.key === 'cake') as Line;
    const done = acceptOne(base, line, ids(line));

    return drafted('runDiscardedAfterSave: Cake cutting added, then the card’s Discard', {
      items: done.items,
      proposal: discardRest(
        withLines(
          proposal,
          proposal.lines.map((one) => (one.key === line.key ? done.line : one)),
        ),
      ),
    });
  },
  runNothing: () =>
    begin({
      name: 'runNothing: no dinner, so the speech has nowhere to go; words, no card',
      items: sampleItems().filter((one) => one.id !== 'dinner'),
      asked: 'speech',
    }),
  runQuestionsOnly: () =>
    begin({ name: 'runQuestionsOnly: drafting off, no chips, Ask an owner', draftingOn: false }),
  runQuestionsOnlyOwner: () =>
    begin({
      name: 'runQuestionsOnlyOwner: drafting off, no chips, Add credits for an owner',
      draftingOn: false,
      canBuy: true,
    }),
  runExplainsOnly: () =>
    begin({
      name: 'runExplainsOnly: run_of_show.read without manage, no chips, no cost line, no card',
      manage: false,
    }),
} as const satisfies Record<string, () => RunStart>;

export type RunStateName = keyof typeof RUN_STATES;

export const RUN_STATE_NAMES = Object.keys(RUN_STATES) as RunStateName[];

export function runStateOf(raw: string | null): RunStateName | null {
  return raw != null && Object.hasOwn(RUN_STATES, raw) ? (raw as RunStateName) : null;
}

export function runStart(state: RunStateName): RunStart {
  return RUN_STATES[state]();
}

export function runAt(state: RunStateName): string {
  return `/demo/events/evt-wed-4/schedule?assistant=${state}`;
}

export const RUNNING_ORDER_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'The assistant drafts a running order beside Schedule (sc-3995) · 1280 × 800',
    states: RUN_STATE_NAMES.map((state) => ({ to: runAt(state), name: runStart(state).name })),
  },
];

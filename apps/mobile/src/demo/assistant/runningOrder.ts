import fr from '../../i18n/locales/fr.json';
import { writtenTime } from '../clock.ts';
import { ALLOWANCE, type Allowance, charged } from '../enquiries/AssistantDraftModel.ts';

/** sc-3995 in the app, as the web's runningOrder.ts draws it beside Schedule (PR #6053). */
export const EARLIEST = '2026-11-05T06:00';
export const LATEST = '2026-11-07T15:00';
export const MAIN = 'Main';
export const MOST_ITEMS = 200;
export const TITLE_MAX = 120;
export const OWNER_MAX = 120;
export const ROLE_MAX = 40;
export const LASTS_MAX = 720;

export interface Item {
  id: string;
  title: string;
  /** Wall-clock time in the event's zone, `YYYY-MM-DDTHH:mm`. */
  starts: string;
  lasts: number | null;
  place: string | null;
  owner: string | null;
  role: string | null;
  note: string | null;
  fixed: boolean;
  guests: boolean;
  course: string | null;
}

export const RO = {
  draftChip: 'Draft a running order',
  speechChip: 'Fit a 30-minute speech before dinner',
  changes: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} for the schedule`,
  bar: (n: number) => `Assistant has ${n} ${n === 1 ? 'change' : 'changes'} for the schedule`,
  review: 'Review',
  nothingToAccept: 'Nothing to accept',
  allDiscarded: 'Every line was discarded. Nothing changed.',
  restDiscarded: 'The rest of this draft was discarded.',
  notCharged: 'Every line was left out, so this draft was not charged.',
  newItem: 'New item',
  change: 'Change',
  starts: 'Starts',
  lasts: 'Lasts',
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
  limit: `This schedule has ${MOST_ITEMS} items, the most an event can hold. Delete one to add another. Nothing was saved.`,
  notBack: (title: string) => `${title} was not put back.`,
  discarded: (title: string) => `${title} discarded.`,
  addedOne: (title: string) => `${title} added.`,
  savedOne: (title: string) => `${title} saved.`,
  savedAll: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} saved.`,
  undoneAll: (n: number) => `${n} ${n === 1 ? 'change' : 'changes'} undone.`,
  undo: 'Undo',
  leftOut: 'Left out',
  leftOutLine: 'Left out:',
  noOwner: 'No owner',
  noLength: 'No length',
  minutes: (n: number) => `${n} min`,
  details: 'the event’s details',
  items: (n: number, locale: string) =>
    n === 0
      ? 'no schedule items'
      : `${n.toLocaleString(locale)} ${n === 1 ? 'schedule item' : 'schedule items'}`,
  nothing:
    'This schedule has no dinner, so there is nothing to fit the speech before. Nothing was proposed. Say when the speech should start, or add dinner to the schedule first.',
  demoTitle: 'Demo only: what someone else does meanwhile',
  demoPhotos: 'Moves Photos to 15:20',
  demoSpeeches: 'Moves Speeches to 19:20',
  demoDelete: 'Deletes Speeches',
  demoFill: 'Fills the schedule to 200',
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
  label: fr.runningOrder.leftOutLine,
  outOfReach: 'concerne un élément que vous ne voyez pas ici',
} as const;

export type Chip = 'draft' | 'speech';

export const CHIP_WORDS: Record<Chip, string> = { draft: RO.draftChip, speech: RO.speechChip };

const DRAFT_ASK = /\b(draft|running order|order|fit|schedule|speech)\b/iu;

export function chipAsked(words: string): Chip | null {
  if (!DRAFT_ASK.test(words)) return null;
  return /speech/iu.test(words) ? 'speech' : 'draft';
}

export type LineAt = 'open' | 'added' | 'saved' | 'changed' | 'deleted' | 'limit';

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
  /** None for sc-3985's two reasons, which may name what the person cannot see. */
  shown: { starts: string; title: string } | null;
}

export interface Proposal {
  chip: Chip;
  lines: Line[];
  leftOut: LeftLine[];
  looked: number;
  discarded: 'all' | 'rest' | null;
}

const item = (
  id: string,
  title: string,
  starts: string,
  lasts: number | null,
  place: string | null,
  owner: string | null = null,
  role: string | null = null,
  extra: Partial<Item> = {},
): Item => ({
  id,
  title,
  starts,
  lasts,
  place,
  owner,
  role,
  note: null,
  fixed: false,
  guests: false,
  course: null,
  ...extra,
});

/** The web demo's Schedule for evt-wed-4, item for item, so both demos draft the same card. */
export function sampleItems(): Item[] {
  return [
    item('drinks', 'Welcome drinks', '2026-11-05T18:00', 120, null, 'Ebele Nwosu', 'Venue', {
      guests: true,
    }),
    item('families', 'The families meet', '2026-11-05T20:00', 60, null, 'Ngozi Obi', 'Aunt'),
    item(
      'seated',
      'Guests seated',
      '2026-11-06T13:30',
      30,
      null,
      'Chief Mrs Folasade Okonkwo-Williams',
      'Aunt',
    ),
    item('ceremony', 'Ceremony', '2026-11-06T14:00', 45, null, 'Father Okafor', 'Officiant', {
      fixed: true,
      guests: true,
    }),
    item('photos', 'Photos', '2026-11-06T15:00', 60, 'Garden', 'Dayo Bello', 'Photographer'),
    item(
      'reception',
      'Drinks reception',
      '2026-11-06T15:00',
      90,
      'Garden',
      'Ebele Nwosu',
      'Venue',
      {
        guests: true,
      },
    ),
    item('entrance', 'Grand entrance', '2026-11-06T17:00', 15, 'Ballroom', 'Kemi Adebayo', 'MC', {
      fixed: true,
      guests: true,
    }),
    item('dinner', 'Dinner', '2026-11-06T17:30', 90, 'Ballroom', 'Amara Eze', 'Kitchen', {
      guests: true,
    }),
    item('speeches', 'Speeches', '2026-11-06T19:15', 30, 'Ballroom', 'Kemi Adebayo', 'MC', {
      note: 'Father of the bride first, then the best man. Keep each to five minutes.',
    }),
    item('dance', 'First dance', '2026-11-06T20:00', 10, 'Ballroom', null, null, {
      fixed: true,
      guests: true,
    }),
    item('dancing', 'Dancing', '2026-11-06T20:15', 240, 'Ballroom', 'Femi Ade', 'DJ'),
    item('late', 'Late food', '2026-11-07T00:30', 30, 'Ballroom', 'Amara Eze', 'Kitchen'),
  ];
}

export function atLimit(): Item[] {
  const items = sampleItems();
  const padded = Array.from({ length: MOST_ITEMS - items.length }, (_, at) => {
    const minutes = 6 * 60 + at * 5;
    const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
    const mm = String(minutes % 60).padStart(2, '0');
    return item(
      `pad-${at + 1}`,
      `Run-through ${at + 1}`,
      `2026-11-06T${hh}:${mm}`,
      5,
      'Rehearsal room',
    );
  });

  return [...items, ...padded];
}

const asUtc = (wall: string): Date =>
  new Date(
    Date.UTC(
      Number(wall.slice(0, 4)),
      Number(wall.slice(5, 7)) - 1,
      Number(wall.slice(8, 10)),
      Number(wall.slice(11, 13)),
      Number(wall.slice(14, 16)),
    ),
  );

export function timeOf(wall: string, locale: string): string {
  return writtenTime(wall, locale);
}

export function dayName(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(asUtc(`${day}T12:00`));
}

export function whenOf(line: { starts: string }, day: string, locale: string): string {
  if (line.starts.slice(0, 10) === day) return timeOf(line.starts, locale);
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'short' }).format(
    asUtc(line.starts),
  );

  return `${weekday} ${timeOf(line.starts, locale)}`;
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

export function inTimeOrder(lines: readonly Line[]): Line[] {
  return [...lines].sort((a, b) => a.starts.localeCompare(b.starts) || a.key.localeCompare(b.key));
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

export function leftOutBy(line: Line): LeftReason | null {
  if (line.starts < EARLIEST || line.starts > LATEST) return 'outside';
  if (
    line.title.trim() === '' ||
    line.title.length > TITLE_MAX ||
    (line.lasts != null && (line.lasts < 0 || line.lasts > LASTS_MAX)) ||
    (line.owner?.length ?? 0) > OWNER_MAX ||
    (line.role?.length ?? 0) > ROLE_MAX
  )
    return 'limits';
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
  const shown = (line: Line) => ({ starts: line.starts, title: line.title });
  const ruledOut = [
    ...ruled.flatMap(({ line, reason }) =>
      reason == null ? [] : [{ key: line.key, reason, shown: shown(line) }],
    ),
    ...over.map((line) => ({ key: line.key, reason: 'over' as const, shown: shown(line) })),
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

const walk = () =>
  added('walk', '2026-11-05T05:30', 30, 'Venue walk-through', null, 'Venue', 'Ebele Nwosu');

export function everyReason(items: readonly Item[]): Proposal {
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

  return checked('draft', [...draftLines(items), walk(), long, ...fixed], items, [
    { key: 'incomplete', reason: 'incomplete', shown: null },
    { key: 'reach', reason: 'outOfReach', shown: null },
  ]);
}

export function allLeftOut(items: readonly Item[]): Proposal {
  const fixed = moved('ceremony', byId(items, 'ceremony'), '2026-11-06T14:15', 45);

  return checked('draft', [walk(), ...fixed], items, [
    { key: 'reach', reason: 'outOfReach', shown: null },
  ]);
}

export const isOpen = (line: Line): boolean => line.at === 'open';

export const isRefused = (line: Line): boolean =>
  line.at === 'changed' || line.at === 'deleted' || line.at === 'limit';

const same = (a: Item | null | undefined, b: Item | null | undefined): boolean =>
  a != null && b != null && JSON.stringify(a) === JSON.stringify(b);

/** A new item is saved with Fixed time and Show to guests off and no note or course; a change moves Starts and Lasts only. */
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

/** Each line Undo reverses is open again; one someone changed or deleted since stays Added or Saved. */
export function undoLines(
  items: readonly Item[],
  lines: readonly Line[],
  keys: readonly string[],
): { items: Item[]; lines: Line[]; notBack: string[]; opened: string[] } {
  let now = [...items];
  const notBack: string[] = [];
  const opened: string[] = [];
  const next = lines.map((line) => {
    const saved = line.saved;
    if (!keys.includes(line.key) || saved == null) return line;
    if (
      !same(
        now.find((one) => one.id === saved.id),
        saved,
      )
    ) {
      notBack.push(line.title);
      return { ...line, notBack: true };
    }
    now =
      line.kind === 'new' || line.from == null
        ? now.filter((one) => one.id !== saved.id)
        : now.map((one) => (one.id === saved.id ? (line.from ?? one) : one));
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

export function refusedWords(line: Line): string | null {
  if (line.at === 'changed') return RO.changedSince;
  if (line.at === 'deleted') return RO.deletedSince;
  if (line.at === 'limit') return RO.limit;
  return null;
}

export function lengthOf(lasts: number | null): string {
  return lasts == null ? RO.noLength : RO.minutes(lasts);
}

export function whoOf(line: Line): string {
  return [line.place ?? MAIN, line.role, line.owner ?? RO.noOwner]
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

export function acceptName(line: Line, day: string, locale: string): string {
  return RO.acceptAt(line.title, whenOf(line, day, locale));
}

export function discardName(line: Line, day: string, locale: string): string {
  return RO.discardAt(line.title, whenOf(line, day, locale));
}

export function leftShown(one: LeftLine, locale: string): string | null {
  if (one.shown == null) return null;

  return `${dayName(one.shown.starts.slice(0, 10), locale)}, ${timeOf(one.shown.starts, locale)} · ${one.shown.title}`;
}

export function lookedAtRun(count: number, locale: string): string[] {
  return [RO.details, RO.items(count, locale)];
}

/** An all-left-out draft and nothing to place are not charged (sc-3989, pm 11 Dec). */
export function afterDraft(allowance: Allowance, proposal: Proposal | null): Allowance {
  return proposal == null || proposal.lines.length === 0 ? allowance : charged(allowance);
}

export function openCount(proposal: Proposal | null): number {
  return proposal?.lines.filter(isOpen).length ?? 0;
}

export interface Toast {
  words: string;
  keys: string[];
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
  toast: Toast | null;
  open: boolean;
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
    open: true,
    ...over,
  };
}

const withLines = (proposal: Proposal, lines: Line[]): Proposal => ({ ...proposal, lines });

const drafted0 = (): { base: Item[]; proposal: Proposal } => {
  const base = sampleItems();
  return { base, proposal: proposalFor('draft', base) as Proposal };
};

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

export function photosMoved(items: readonly Item[]): Item[] {
  return items.map((one) => (one.id === 'photos' ? { ...one, starts: '2026-11-06T15:20' } : one));
}

export function speechesMoved(items: readonly Item[]): Item[] {
  return items.map((one) => (one.id === 'speeches' ? { ...one, starts: '2026-11-06T19:20' } : one));
}

export function filledTo200(items: readonly Item[]): Item[] {
  return [
    ...items,
    ...atLimit()
      .filter((one) => one.id.startsWith('pad-'))
      .slice(0, Math.max(0, MOST_ITEMS - items.length)),
  ];
}

const ids = (line: Line): string => `assistant-${line.key}`;

const marked = (proposal: Proposal, key: string, at: LineAt): Proposal =>
  withLines(
    proposal,
    proposal.lines.map((line) => (line.key === key ? { ...line, at } : line)),
  );

const RUN_STATES = {
  runEmpty: () => begin({ name: 'Empty: both chips, 12 of 100 included drafts left' }),
  runEmptyCredits: () =>
    begin({ name: 'Empty, on credits: A draft costs 13 credits', allowance: ALLOWANCE.credits }),
  runProposed: () => drafted('A proposal: two new items, two moves, one after midnight'),
  runBar: () => drafted('Tablet portrait, sheet closed: the bar with Review', { open: false }),
  runLeftOut: () => {
    const items = atLimit().slice(0, MOST_ITEMS - 2);
    return drafted('Left out: one line per reason, the schedule at 198', {
      items,
      proposal: everyReason(items),
    });
  },
  runLeftOutFr: () => {
    const items = atLimit().slice(0, MOST_ITEMS - 2);
    return drafted('Left out in fr: the longest reason whole', {
      items,
      proposal: everyReason(items),
      fr: true,
    });
  },
  runAllLeftOut: () =>
    begin({
      name: 'Every line left out: nothing to accept, not charged',
      asked: 'draft',
      proposal: allLeftOut(sampleItems()),
    }),
  runChanged: () => {
    const { base, proposal } = drafted0();
    return drafted('Changed since: Photos, no Accept on its line', {
      items: photosMoved(base),
      proposal: marked(proposal, 'photos', 'changed'),
    });
  },
  runDeleted: () => {
    const { base, proposal } = drafted0();
    return drafted('Deleted since: Speeches, no Accept on its line', {
      items: base.filter((one) => one.id !== 'speeches'),
      proposal: marked(proposal, 'speeches', 'deleted'),
    });
  },
  runLimit: () => {
    const before = atLimit().slice(0, MOST_ITEMS - 3);
    return drafted('The limit at Accept: Cake cutting refused at 200', {
      items: atLimit(),
      proposal: marked(proposalFor('draft', before) as Proposal, 'cake', 'limit'),
    });
  },
  runAllOneRefused: () => {
    const { base, proposal } = drafted0();
    const done = acceptAll(photosMoved(base), proposal.lines, ids);
    const saved = done.lines.filter((line) => line.saved != null);
    return drafted('Accept all, one refused: Photos kept, four saved', {
      items: done.items,
      proposal: withLines(proposal, done.lines),
      toast: { words: RO.savedAll(saved.length), keys: saved.map((line) => line.key) },
    });
  },
  runUndo: () => {
    const { base, proposal } = drafted0();
    const first = acceptAll(
      base,
      proposal.lines.filter((line) => line.key === 'signing'),
      ids,
    );
    const lines = proposal.lines.map((one) => first.lines.find((d) => d.key === one.key) ?? one);
    const rest = lines.filter(isOpen);
    const done = acceptAll(first.items, rest, ids);
    const all = lines.map((one) => done.lines.find((d) => d.key === one.key) ?? one);
    const back = undoLines(
      done.items,
      all,
      rest.map((line) => line.key),
    );
    return drafted('Undo: Signing added first, the other four open again', {
      items: back.items,
      proposal: withLines(proposal, back.lines),
    });
  },
  runUndoRefused: () => {
    const { base, proposal } = drafted0();
    const done = acceptAll(base, proposal.lines, ids);
    const back = undoLines(
      speechesMoved(done.items),
      done.lines,
      done.lines.map((line) => line.key),
    );
    return drafted('An undo refused: Speeches changed since, not put back', {
      items: back.items,
      proposal: withLines(proposal, back.lines),
    });
  },
  runDiscarded: () => {
    const { proposal } = drafted0();
    return drafted('The card’s Discard, nothing saved', { proposal: discardRest(proposal) });
  },
  runDiscardedAfterSave: () => {
    const { base, proposal } = drafted0();
    const line = proposal.lines.find((one) => one.key === 'cake') as Line;
    const done = acceptOne(base, line, ids(line));
    return drafted('The card’s Discard after Cake cutting was added', {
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
      name: 'Nothing to place: no dinner, words and no card, not charged',
      items: sampleItems().filter((one) => one.id !== 'dinner'),
      asked: 'speech',
    }),
  runQuestionsOnly: () =>
    begin({ name: 'Questions only: no chips, Ask an owner', draftingOn: false }),
  runQuestionsOnlyOwner: () =>
    begin({
      name: 'Questions only, billing.manage: Credits cannot be added in the app',
      draftingOn: false,
      canBuy: true,
    }),
  runExplainsOnly: () =>
    begin({ name: 'Explains only: run_of_show.read, no chips, no cost line', manage: false }),
} as const satisfies Record<string, () => RunStart>;

export type RunStateName = keyof typeof RUN_STATES;

export const RUN_STATE_NAMES = Object.keys(RUN_STATES) as RunStateName[];

export function runStateOf(raw: string | null | undefined): RunStateName {
  return raw != null && Object.hasOwn(RUN_STATES, raw) ? (raw as RunStateName) : 'runEmpty';
}

export function runStart(state: RunStateName): RunStart {
  return RUN_STATES[state]();
}

export function runHref(state: RunStateName): string {
  return `/demo/assistant-running-order?state=${state}`;
}

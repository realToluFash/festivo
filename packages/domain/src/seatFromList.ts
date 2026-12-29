import { nameKey } from './nameKey.ts';
import { readPastedGuestRows, withoutHeader, withoutLineStart } from './pastedGuestList.ts';

export type ListReply = 'coming' | 'notSure' | 'noReply' | 'held' | 'notComing';

export interface ListTable {
  id: string;
  name: string;
  chairs: number;
  unusable: number;
}

export interface ListPerson {
  id: string;
  name: string;
  host: string | null;
  /** The table, row or single seat they sit at now, and which of its chairs, from 0. */
  seat: string | null;
  chair: number | null;
  party: string | null;
  reply: ListReply;
  unnamed: boolean;
}

export interface ListWorld {
  tables: readonly ListTable[];
  people: readonly ListPerson[];
  /** Every table, row and single seat by id, as its name reads. */
  places: Readonly<Record<string, string>>;
  /** The country a phone number on a line is read in. */
  country: string;
}

export interface HeadLine {
  kind: 'head';
  key: string;
  written: string;
  tables: readonly string[];
  no: number;
  header: boolean;
}

export interface NameLine {
  kind: 'name';
  id: string;
  written: string;
  people: readonly string[];
  no: number;
  head: string | null;
  header: boolean;
}

export interface ListRead {
  columns: number;
  mode: 'list' | 'columns';
  lines: readonly (HeadLine | NameLine)[];
  people: number;
  header: string | null;
}

export type ListBoxWrong =
  { why: 'nothing' } | { why: 'tooMany'; count: number } | { why: 'columns'; count: number };

export const LIST_MOST_PEOPLE = 1000;
const MOST_COLUMNS = 2;
export const LIST_OUT = 'out';
export const LIST_BEFORE = 'before';

/** Two names on a list are the same when this is: case, accents and the kind of apostrophe apart. */
export function listNameKey(text: string): string {
  return nameKey(text.replace(/’/gu, "'"));
}

type Find = (text: string) => readonly string[];

function finder(all: readonly { id: string; name: string }[]): Find {
  const byName = new Map<string, string[]>();

  for (const { id, name } of all) {
    const key = listNameKey(name);
    byName.set(key, [...(byName.get(key) ?? []), id]);
  }
  return (text) => byName.get(listNameKey(text)) ?? [];
}

const headKey = (written: string): string => `c:${listNameKey(written)}`;

/** Which of two columns is the tables: exact table names less exact guest names, the higher; the second on a tie. */
function tableColumn(rows: readonly (readonly string[])[], tablesOf: Find, peopleOf: Find): 0 | 1 {
  const score = (column: 0 | 1): number => {
    const matching = (find: Find) =>
      rows.filter((row) => (row[column] ?? '') !== '' && find(row[column] ?? '').length > 0).length;

    return matching(tablesOf) - matching(peopleOf);
  };

  return score(0) > score(1) ? 0 : 1;
}

interface NameAt {
  part?: number;
  under?: string | null;
  header?: boolean;
}

export function readList(text: string, world: ListWorld): ListRead {
  const clean = (words: string): string => readPastedGuestRows(words, world.country)[0]?.name ?? '';
  const tablesOf = finder(world.tables);
  const peopleOf = finder(world.people.filter((person) => !person.unnamed));
  const written = text.split(/\r\n|[\n\r\u2028\u2029]/u).map(withoutHeader);
  const lines: (HeadLine | NameLine)[] = [];
  const head = (words: string, no: number, header = false) =>
    lines.push({
      kind: 'head',
      key: headKey(words),
      written: words.trim(),
      tables: tablesOf(words),
      no,
      header,
    });
  /** The id holds a choice across a reread, so it comes from the line's place in the text and never from how many were read before it. */
  const name = (
    words: string,
    no: number,
    { part = 0, under = null, header = false }: NameAt = {},
  ) => {
    const cleaned = clean(words);

    if (cleaned !== '')
      lines.push({
        kind: 'name',
        id: part === 0 ? `l${no}` : `l${no}-${part}`,
        written: cleaned,
        people: peopleOf(cleaned),
        no,
        head: under,
        header,
      });
  };
  const result = (more: Partial<ListRead>): ListRead => ({
    columns: 0,
    mode: 'list',
    lines,
    people: lines.filter((line) => line.kind === 'name' && !line.header).length,
    header: null,
    ...more,
  });

  if (written.some((line) => line.includes('\t'))) {
    const rows = written
      .map((line, at) => ({ cells: line.split('\t').map((cell) => cell.trim()), no: at + 1 }))
      .filter((row) => row.cells.some((cell) => cell !== ''));
    const columns = Math.max(0, ...rows.map((row) => row.cells.length));

    if (columns > MOST_COLUMNS) return result({ mode: 'columns', columns });
    const tableAt = tableColumn(
      rows.map((row) => row.cells),
      tablesOf,
      peopleOf,
    );
    const whereOf = (row: (typeof rows)[number]) => row.cells[tableAt] ?? '';
    const seen = new Set<string>();
    let header: string | null = null;

    rows.forEach((row, at) => {
      const who = row.cells[1 - tableAt] ?? '';
      const where = whereOf(row);
      const first =
        at === 0 &&
        who !== '' &&
        where !== '' &&
        peopleOf(clean(who)).length === 0 &&
        tablesOf(where).length === 0 &&
        !rows.some((other) => other !== row && listNameKey(whereOf(other)) === listNameKey(where));

      if (first) header = row.cells.join(' · ');
      if (where !== '' && !seen.has(headKey(where))) {
        seen.add(headKey(where));
        head(where, row.no, first);
      }
      name(who, row.no, { under: where === '' ? null : headKey(where), header: first });
    });
    return result({ mode: 'columns', header });
  }

  let fresh = true;

  written.forEach((raw, at) => {
    const no = at + 1;

    if (raw.trim() === '') {
      fresh = true;
      return;
    }
    const starts = fresh;
    fresh = false;
    const whole = raw.trim().replace(/:$/u, '');

    if (tablesOf(whole).length > 0) {
      head(whole, no);
      return;
    }
    const body = clean(raw);

    if (body === '') return;
    const line = withoutLineStart(raw);
    const colon = line.indexOf(':');
    const heading = clean(line.slice(0, colon + 1)).replace(/:$/u, '');
    const after = line.slice(colon + 1);
    /** Split before cleaning: taking two numbers off a whole line takes the comma between them too. */
    const parts = after.split(/[,;]/u);
    const headsNames = after.trim() === '' || parts.some((part) => clean(part) !== '');

    if (
      heading !== '' &&
      headsNames &&
      (tablesOf(heading).length > 0 || peopleOf(heading).length === 0)
    ) {
      head(heading, no);
      parts.forEach((part, index) => name(part, no, { part: index + 1 }));
      return;
    }
    if (
      tablesOf(body).length > 0 ||
      (starts && peopleOf(body.split(':', 1)[0] ?? '').length === 0)
    ) {
      head(body, no);
      return;
    }
    name(body.replace(/:$/u, ''), no);
  });
  return result({});
}

export function listBoxWrong(read: ListRead): ListBoxWrong | null {
  if (read.columns > MOST_COLUMNS) return { why: 'columns', count: read.columns };
  if (!read.lines.some((line) => line.kind === 'name')) return { why: 'nothing' };
  return read.people > LIST_MOST_PEOPLE ? { why: 'tooMany', count: read.people } : null;
}

interface Off {
  /** The full tables they were taken off, first to last; empty when they only stay where they are. */
  from: readonly string[];
  given: string | null;
}

export interface ListChoices {
  person: Readonly<Record<string, string>>;
  head: Readonly<Record<string, string>>;
  twice: Readonly<Record<string, string>>;
  out: Readonly<Record<string, Off>>;
  move: Readonly<Record<string, Off & { to: string }>>;
  asHead: Readonly<Record<string, true>>;
  header: 'out' | 'person' | null;
}

export const NO_LIST_CHOICES: ListChoices = {
  person: {},
  head: {},
  twice: {},
  out: {},
  move: {},
  asHead: {},
  header: null,
};

export function listChoicesMade(choices: ListChoices): number {
  const { header, ...rest } = choices;

  return (
    Object.values(rest).reduce((sum, part) => sum + Object.keys(part).length, 0) +
    (header == null ? 0 : 1)
  );
}

export function withoutKeys<T>(part: Readonly<Record<string, T>>, keys: readonly string[]) {
  return Object.fromEntries(Object.entries(part).filter(([key]) => !keys.includes(key)));
}

export interface ListNamed {
  line: NameLine;
  key: string;
  pid: string | null;
}

export interface ListHeading {
  key: string;
  written: string;
  tables: readonly string[];
  no: number;
  names: ListNamed[];
  from: string | null;
}

interface Base {
  id: string;
  no: number;
  open: boolean;
}

export type HeadingIssue = Base & { kind: 'heading' | 'same' | 'before'; head: ListHeading };
export type NameIssue = Base & { kind: 'nobody' | 'shared'; name: ListNamed };
export type TwiceIssue = Base & { kind: 'twice'; pid: string; tables: readonly string[] };
export type OverIssue = Base & { kind: 'over'; table: string; over: number };
export type HeaderIssue = Base & { kind: 'header'; line: NameLine };
export type ListIssue = HeaderIssue | HeadingIssue | NameIssue | TwiceIssue | OverIssue;

export interface ListLeftOut {
  key: string;
  name: string;
  why: 'group' | 'line' | 'notComing' | 'twice' | 'person' | 'header';
  pid: string | null;
  head: string | null;
  lines: readonly string[];
  stays: string | null;
}

export interface ListPlace {
  to: string;
  follows: string | null;
}

export interface RoomAt {
  cap: number;
  need: number;
  stay: number;
  held: number;
}

export interface ListSplit {
  id: string;
  spots: readonly { at: string; names: readonly string[] }[];
}

export interface ListCheck {
  people: ReadonlyMap<string, ListPerson>;
  tables: ReadonlyMap<string, ListTable>;
  heads: ReadonlyMap<string, ListHeading>;
  places: ReadonlyMap<string, ListPlace>;
  changed: readonly string[];
  room: ReadonlyMap<string, RoomAt>;
  issues: readonly ListIssue[];
  open: number;
  left: readonly ListLeftOut[];
  splits: readonly ListSplit[];
  listed: ReadonlySet<string>;
  /** People written only under headings that have no table yet. */
  unplaced: ReadonlySet<string>;
  /** The table the list gives each person, before any move off a full one; null while two are written. Someone who only follows their guest has `with` before it. */
  given: ReadonlyMap<string, string | null>;
  usedTables: readonly string[];
}

const samePerson = (pid: string | null, written: string): string =>
  pid == null ? `n:${listNameKey(written)}` : `p:${pid}`;

export function peopleUnder(head: ListHeading): readonly ListNamed[] {
  const once = new Map(
    [...head.names].reverse().map((one) => [samePerson(one.pid, one.line.written), one] as const),
  );

  return head.names.filter((one) => once.get(samePerson(one.pid, one.line.written)) === one);
}

/** Lines left out count people, not lines: a left-out heading adds only those under it, each once, and nobody the list seats elsewhere. */
function countedOnce(
  left: readonly ListLeftOut[],
  listed: ReadonlySet<string>,
): readonly ListLeftOut[] {
  const once = new Map<string, ListLeftOut>();

  for (const one of left) {
    if (one.why === 'group' && one.pid != null && listed.has(one.pid)) continue;
    const key = samePerson(one.pid, one.name);
    const was = once.get(key);

    if (was == null) once.set(key, one);
    else once.set(key, { ...was, lines: [...was.lines, ...one.lines] });
  }
  return [...once.values()];
}

export function checkList(read: ListRead, choices: ListChoices, world: ListWorld): ListCheck {
  const people = new Map(world.people.map((person) => [person.id, person]));
  const tables = new Map(world.tables.map((table) => [table.id, table]));
  const companionsOf = new Map<string, ListPerson[]>();
  for (const one of world.people)
    if (one.host != null) companionsOf.set(one.host, [...(companionsOf.get(one.host) ?? []), one]);
  const heads = new Map<string, ListHeading>();
  const names: ListNamed[] = [];
  const order: ({ head: ListHeading } | { name: ListNamed } | { header: NameLine })[] = [];
  const headAt = (key: string, make: () => Omit<ListHeading, 'key' | 'names'>): ListHeading => {
    const was = heads.get(key);

    if (was != null) return was;
    const made: ListHeading = { ...make(), key, names: [] };
    heads.set(key, made);
    order.push({ head: made });
    return made;
  };
  let current: string | null = null;

  for (const line of read.lines) {
    if (line.header && line.kind === 'name') order.unshift({ header: line });
    if (line.header && choices.header !== 'person') continue;
    if (line.kind === 'head' || choices.asHead[line.id] === true) {
      const key = line.kind === 'head' ? line.key : headKey(line.written);

      if (read.mode === 'list') current = key;
      headAt(key, () => ({
        written: line.written,
        tables: line.kind === 'head' ? line.tables : [],
        no: line.no,
        from: line.kind === 'head' ? null : line.id,
      }));
      continue;
    }
    const key: string = (read.mode === 'list' ? current : line.head) ?? LIST_BEFORE;
    const picked = choices.person[line.id];
    const only = line.people.length === 1 ? (line.people[0] ?? null) : null;
    const name: ListNamed = {
      line,
      key,
      pid: picked != null && people.has(picked) ? picked : only,
    };

    headAt(key, () => ({ written: '', tables: [], no: line.no, from: null })).names.push(name);
    names.push(name);
    order.push({ name });
  }

  const chosenFor = (key: string): string | null => {
    const chosen = choices.head[key];

    return chosen != null && (chosen === LIST_OUT || tables.has(chosen)) ? chosen : null;
  };
  const goes = (key: string): string | null => {
    const own = heads.get(key)?.tables ?? [];

    return own.length === 1 ? (own[0] ?? null) : chosenFor(key);
  };
  const nameOf = (pid: string): string => people.get(pid)?.name ?? '';
  const left: ListLeftOut[] = [];
  const leave = (one: Pick<ListLeftOut, 'key' | 'name' | 'why'> & Partial<ListLeftOut>) =>
    left.push({ pid: null, head: null, lines: [], stays: null, ...one });
  const at = new Map<string, string[]>();
  const named = new Set<string>();
  const waiting = new Set<string>();

  for (const { line, key, pid } of names) {
    const to = goes(key);

    if (pid != null) named.add(pid);
    if (to === LIST_OUT) {
      const name = pid == null ? line.written : nameOf(pid);
      leave({ key: line.id, pid, name, why: 'group', head: key });
    } else if (choices.person[line.id] === LIST_OUT) {
      leave({ key: line.id, name: line.written, why: 'line', lines: [line.id] });
    } else if (pid == null) {
      continue;
    } else if (people.get(pid)?.reply === 'notComing') {
      leave({ key: line.id, pid, name: nameOf(pid), why: 'notComing' });
    } else if (to != null) {
      const was = at.get(pid) ?? [];
      if (!was.includes(to)) at.set(pid, [...was, to]);
    } else waiting.add(pid);
  }

  const places = new Map<string, ListPlace>();
  const pickedOf = (pid: string): string | null => {
    const picked = choices.twice[pid];

    return picked != null && (picked === LIST_OUT || at.get(pid)?.includes(picked) === true)
      ? picked
      : null;
  };

  const given = new Map<string, string | null>(
    [...at].map(([pid, to]) => [pid, to.length > 1 ? pickedOf(pid) : (to[0] ?? null)] as const),
  );

  const follows = new Map<string, string | null>();

  for (const { id, host, seat } of world.people) {
    const to = host == null || seat != null || named.has(id) ? undefined : given.get(host);
    if (to !== undefined) follows.set(id, to === null ? null : `with ${to}`);
  }

  for (const [pid, one] of given) {
    const name = nameOf(pid);
    const move = choices.move[pid]?.to;

    if (one === LIST_OUT) leave({ key: `two-${pid}`, pid, name, why: 'twice' });
    else if (choices.out[pid] != null)
      leave({ key: `out-${pid}`, pid, name, why: 'person', stays: people.get(pid)?.seat ?? null });
    else if (move != null && tables.has(move)) places.set(pid, { to: move, follows: null });
    else if (one != null) places.set(pid, { to: one, follows: null });
  }
  for (const [pid, place] of [...places]) {
    if (people.get(pid)?.host != null) continue;
    for (const companion of companionsOf.get(pid) ?? [])
      if (companion.seat == null && !named.has(companion.id) && companion.reply !== 'notComing') {
        const { id, name } = companion;
        const move = choices.move[id]?.to;

        if (choices.out[id] != null) leave({ key: `out-${id}`, pid: id, name, why: 'person' });
        else if (move != null && tables.has(move)) places.set(id, { to: move, follows: null });
        else places.set(id, { to: place.to, follows: pid });
      }
  }

  const listed = new Set(at.keys());
  const leftOnce = [
    ...(read.header != null && choices.header === LIST_OUT
      ? [
          {
            key: 'header',
            name: read.header,
            why: 'header' as const,
            pid: null,
            head: null,
            lines: [],
            stays: null,
          },
        ]
      : []),
    ...countedOnce(left, listed),
  ];

  const after = new Map<string, string>();
  for (const person of world.people) {
    const seat = places.get(person.id)?.to ?? person.seat;
    if (seat != null) after.set(person.id, seat);
  }
  const changed = [...places].flatMap(([pid, place]) =>
    people.get(pid)?.seat === place.to ? [] : [pid],
  );
  const moved = new Set(changed);
  const thereAfter = new Map<string, ListPerson[]>(world.tables.map((table) => [table.id, []]));
  for (const person of world.people) thereAfter.get(after.get(person.id) ?? '')?.push(person);
  const room = new Map(
    world.tables.map((table): [string, RoomAt] => {
      const there = thereAfter.get(table.id) ?? [];

      return [
        table.id,
        {
          cap: table.chairs - table.unusable,
          need: there.length,
          stay: there.filter((person) => !moved.has(person.id)).length,
          held: there.filter((person) => person.reply === 'held').length,
        },
      ];
    }),
  );

  const issues: ListIssue[] = [];
  const asked = new Set<string>();

  for (const one of order) {
    if ('header' in one) {
      const { header: line } = one;
      issues.push({
        kind: 'header',
        id: 'header',
        no: line.no,
        open: choices.header == null,
        line,
      });
    } else if ('head' in one) {
      const { head } = one;
      if (head.tables.length === 1) continue;
      issues.push({
        kind: head.key === LIST_BEFORE ? 'before' : head.tables.length > 1 ? 'same' : 'heading',
        id: `h${head.no}`,
        no: head.no,
        open: chosenFor(head.key) == null,
        head,
      });
    } else {
      const { line, pid, key } = one.name;
      if (goes(key) === LIST_OUT) continue;
      if (line.people.length !== 1)
        issues.push({
          kind: line.people.length === 0 ? 'nobody' : 'shared',
          id: line.id,
          no: line.no,
          open: pid == null && choices.person[line.id] !== LIST_OUT,
          name: one.name,
        });
      const both = pid == null ? [] : (at.get(pid) ?? []);
      if (pid != null && both.length > 1 && !asked.has(pid)) {
        asked.add(pid);
        issues.push({
          kind: 'twice',
          id: `two${pid}`,
          no: line.no,
          open: pickedOf(pid) == null,
          pid,
          tables: both,
        });
      }
    }
  }
  const takenOff = new Set([
    ...Object.values(choices.out).flatMap((one) => one.from),
    ...Object.values(choices.move).flatMap((one) => one.from.filter((id) => id !== one.to)),
  ]);
  for (const table of world.tables) {
    const { need, cap } = room.get(table.id) ?? { need: 0, cap: 0 };
    const adds = changed.some((pid) => places.get(pid)?.to === table.id);

    if ((need > cap && adds) || takenOff.has(table.id))
      issues.push({
        kind: 'over',
        id: `over${table.id}`,
        no: 0,
        open: need > cap && adds,
        table: table.id,
        over: need - cap,
      });
  }

  const splits = world.people
    .filter((person) => person.host == null)
    .flatMap((lead): ListSplit[] => {
      const party = [lead, ...(companionsOf.get(lead.id) ?? [])];
      const spots = new Map<string, string[]>();

      for (const one of party) {
        const seat = after.get(one.id);
        if (seat != null) spots.set(seat, [...(spots.get(seat) ?? []), one.name]);
      }
      return spots.size > 1 && party.some((one) => moved.has(one.id))
        ? [{ id: lead.id, spots: [...spots].map(([where, who]) => ({ at: where, names: who })) }]
        : [];
    });

  return {
    people,
    tables,
    heads,
    places,
    changed,
    room,
    issues,
    open: issues.filter((issue) => issue.open).length,
    left: leftOnce,
    splits,
    listed,
    unplaced: new Set([...waiting].filter((pid) => !at.has(pid))),
    given: new Map([...given, ...follows]),
    usedTables: [...new Set(changed.map((pid) => places.get(pid)?.to ?? ''))],
  };
}

const chosenOff = (choices: ListChoices, table: string): string[] => [
  ...new Set([
    ...Object.keys(choices.out).filter((pid) => choices.out[pid]?.from.includes(table)),
    ...Object.keys(choices.move).filter((pid) => {
      const move = choices.move[pid];
      return move != null && move.to !== table && move.from.includes(table);
    }),
  ]),
];

export function peopleOffTable(check: ListCheck, choices: ListChoices, table: string): string[] {
  const off = new Set(chosenOff(choices, table));

  for (const { id, host, reply } of check.people.values())
    if (
      host != null &&
      off.has(host) &&
      reply !== 'notComing' &&
      check.given.get(id)?.startsWith('with ') === true &&
      check.places.get(id)?.to !== table
    )
      off.add(id);
  return [...off];
}

export function takenOffTable(choices: ListChoices, pid: string, table: string): readonly string[] {
  const from = choices.move[pid]?.from ?? [];
  const at = from.indexOf(table);
  return [...(at < 0 ? from : from.slice(0, at)), table];
}

/** Puts these people back at a table they were taken off: the one the list gives them, or a later one they were moved to. */
export function putBackAt(
  choices: ListChoices,
  pids: readonly string[],
  table: string,
): ListChoices {
  const move = { ...withoutKeys(choices.move, pids) };

  for (const pid of pids) {
    const off = [choices.out[pid], choices.move[pid]].find((one) => one?.from.includes(table));
    const before = off?.from.slice(0, off.from.indexOf(table)) ?? [];
    if (off != null && before.length > 0) move[pid] = { from: before, given: off.given, to: table };
  }
  return { ...choices, out: withoutKeys(choices.out, pids), move };
}

export function undoTableChoices(choices: ListChoices, table: string): ListChoices {
  return putBackAt(choices, chosenOff(choices, table), table);
}

export function askHeaderAgain(
  choices: ListChoices,
  line: NameLine,
  check: ListCheck,
): ListChoices {
  const keys = [...check.heads.values()]
    .filter((head) => head.key === line.head || head.from === line.id)
    .map((head) => head.key);

  return {
    ...choices,
    header: null,
    head: withoutKeys(choices.head, keys),
    person: withoutKeys(choices.person, [line.id]),
    asHead: withoutKeys(choices.asHead, [line.id]),
  };
}

export function listSettled(
  read: ListRead,
  world: ListWorld,
  was: ListChoices,
  next: ListChoices,
): ListChoices {
  const askedIn = (choices: ListChoices) =>
    new Map(
      checkList(read, choices, world).issues.flatMap((issue) =>
        issue.kind === 'twice' ? [[issue.pid, issue.tables.join()] as const] : [],
      ),
    );
  const before = askedIn(was);
  const now = askedIn(next);
  const twice = Object.fromEntries(
    Object.entries(next.twice).filter(([pid]) => now.has(pid) && now.get(pid) === before.get(pid)),
  );
  const { people, listed, given, unplaced } = checkList(read, { ...next, twice }, world);
  const stands = ([pid, one]: [string, Off]): boolean => {
    const asked = listed.has(pid) ? pid : (people.get(pid)?.host ?? pid);
    const to = given.get(pid);

    if (unplaced.has(asked)) return true;
    if (to === undefined || (now.has(asked) && twice[asked] !== was.twice[asked])) return false;
    return to === null || to === one.given;
  };

  return {
    ...next,
    twice,
    out: Object.fromEntries(Object.entries(next.out).filter(stands)),
    move: Object.fromEntries(Object.entries(next.move).filter(stands)),
  };
}

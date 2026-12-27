import { readPastedGuestRows } from '@soirely/domain';

import type { Reply } from './seating.ts';

export type ListReply = Reply | 'held' | 'notComing';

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
  places: Readonly<Record<string, string>>;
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

export type BoxWrong =
  { why: 'nothing' } | { why: 'tooMany'; count: number } | { why: 'columns'; count: number };

export const MOST_PEOPLE = 1000;
const MOST_COLUMNS = 2;
const COUNTRY = 'GB';
export const OUT = 'out';
export const BEFORE = 'before';

export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/’/gu, "'")
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

/** sc-171839's cleaning: the message header, list marker, numbers, email and "+N" come off. */
function clean(text: string): string {
  return readPastedGuestRows(text, COUNTRY)[0]?.name ?? '';
}

type Find = (text: string) => readonly string[];

function finder(all: readonly { id: string; name: string }[]): Find {
  const byName = new Map<string, string[]>();

  for (const { id, name } of all) {
    const key = plain(name);
    byName.set(key, [...(byName.get(key) ?? []), id]);
  }
  return (text) => byName.get(plain(text)) ?? [];
}

const headKey = (written: string): string => `c:${plain(written)}`;

/** Which of two columns is the tables: exact table names less exact guest names, the higher; the second on a tie. */
export function tableColumn(
  rows: readonly (readonly string[])[],
  tablesOf: Find,
  peopleOf: Find,
): 0 | 1 {
  const score = (column: 0 | 1): number => {
    const matching = (find: Find) =>
      rows.filter((row) => (row[column] ?? '') !== '' && find(row[column] ?? '').length > 0).length;

    return matching(tablesOf) - matching(peopleOf);
  };

  return score(0) > score(1) ? 0 : 1;
}

export function readList(text: string, world: ListWorld): ListRead {
  const tablesOf = finder(world.tables);
  const peopleOf = finder(world.people.filter((person) => !person.unnamed));
  const written = text.split(/\r\n|[\n\r\u2028\u2029]/u);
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
  const name = (words: string, no: number, under: string | null = null, header = false) => {
    const cleaned = clean(words);

    if (cleaned !== '')
      lines.push({
        kind: 'name',
        id: `l${lines.length}`,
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
        !rows.some((other) => other !== row && plain(whereOf(other)) === plain(where));

      if (first) header = row.cells.join(' · ');
      if (where !== '' && !seen.has(headKey(where))) {
        seen.add(headKey(where));
        head(where, row.no, first);
      }
      name(who, row.no, where === '' ? null : headKey(where), first);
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
    const colon = body.indexOf(':');
    const before = colon < 0 ? body : body.slice(0, colon);

    if (colon > 0 && (tablesOf(before).length > 0 || peopleOf(before).length === 0)) {
      head(before, no);
      for (const one of body.slice(colon + 1).split(/[,;]/u)) name(one, no);
      return;
    }
    if (tablesOf(body).length > 0 || (starts && peopleOf(before).length === 0)) {
      head(body, no);
      return;
    }
    name(body.replace(/:$/u, ''), no);
  });
  return result({});
}

export function boxWrong(read: ListRead): BoxWrong | null {
  if (read.columns > MOST_COLUMNS) return { why: 'columns', count: read.columns };
  if (!read.lines.some((line) => line.kind === 'name')) return { why: 'nothing' };
  return read.people > MOST_PEOPLE ? { why: 'tooMany', count: read.people } : null;
}

interface Off {
  /** The full tables they were taken off, first to last; empty when they only stay where they are. */
  from: readonly string[];
  given: string | null;
}

export interface Choices {
  person: Readonly<Record<string, string>>;
  head: Readonly<Record<string, string>>;
  twice: Readonly<Record<string, string>>;
  out: Readonly<Record<string, Off>>;
  move: Readonly<Record<string, Off & { to: string }>>;
  asHead: Readonly<Record<string, true>>;
  header: 'out' | 'person' | null;
}

export const NO_CHOICES: Choices = {
  person: {},
  head: {},
  twice: {},
  out: {},
  move: {},
  asHead: {},
  header: null,
};

export function choicesMade(choices: Choices): number {
  const { header, ...rest } = choices;

  return (
    Object.values(rest).reduce((sum, part) => sum + Object.keys(part).length, 0) +
    (header == null ? 0 : 1)
  );
}

export function without<T>(part: Readonly<Record<string, T>>, keys: readonly string[]) {
  return Object.fromEntries(Object.entries(part).filter(([key]) => !keys.includes(key)));
}

export interface Named {
  line: NameLine;
  key: string;
  pid: string | null;
}

export interface Heading {
  key: string;
  written: string;
  tables: readonly string[];
  no: number;
  names: Named[];
  from: string | null;
}

interface Base {
  id: string;
  no: number;
  open: boolean;
}

export type HeadingIssue = Base & { kind: 'heading' | 'same' | 'before'; head: Heading };
export type NameIssue = Base & { kind: 'nobody' | 'shared'; name: Named };
export type TwiceIssue = Base & { kind: 'twice'; pid: string; tables: readonly string[] };
export type OverIssue = Base & { kind: 'over'; table: string; over: number };
export type HeaderIssue = Base & { kind: 'header'; line: NameLine };
export type Issue = HeaderIssue | HeadingIssue | NameIssue | TwiceIssue | OverIssue;

export interface LeftOut {
  key: string;
  name: string;
  why: 'group' | 'line' | 'notComing' | 'twice' | 'person' | 'header';
  pid: string | null;
  head: string | null;
  lines: readonly string[];
  stays: string | null;
}

export interface Place {
  to: string;
  /** The guest they sit with, when the list does not name them. */
  follows: string | null;
}

export interface RoomAt {
  cap: number;
  need: number;
  stay: number;
  held: number;
}

export interface Split {
  id: string;
  spots: readonly { at: string; names: readonly string[] }[];
}

export interface Check {
  people: ReadonlyMap<string, ListPerson>;
  tables: ReadonlyMap<string, ListTable>;
  heads: ReadonlyMap<string, Heading>;
  places: ReadonlyMap<string, Place>;
  changed: readonly string[];
  room: ReadonlyMap<string, RoomAt>;
  issues: readonly Issue[];
  open: number;
  left: readonly LeftOut[];
  splits: readonly Split[];
  listed: ReadonlySet<string>;
  /** The table the list gives each person, before any move off a full one; null while two are written. Someone who only follows their guest has `with` before it. */
  given: ReadonlyMap<string, string | null>;
  usedTables: readonly string[];
}

const samePerson = (pid: string | null, written: string): string =>
  pid == null ? `n:${plain(written)}` : `p:${pid}`;

export function peopleUnder(head: Heading): readonly Named[] {
  const once = new Map(
    [...head.names].reverse().map((one) => [samePerson(one.pid, one.line.written), one] as const),
  );

  return head.names.filter((one) => once.get(samePerson(one.pid, one.line.written)) === one);
}

/** Lines left out count people, not lines: a left-out heading adds only those under it, each once, and nobody the list seats elsewhere. */
export function countedOnce(
  left: readonly LeftOut[],
  listed: ReadonlySet<string>,
): readonly LeftOut[] {
  const once = new Map<string, LeftOut>();

  for (const one of left) {
    if (one.why === 'group' && one.pid != null && listed.has(one.pid)) continue;
    const key = samePerson(one.pid, one.name);
    const was = once.get(key);

    if (was == null) once.set(key, one);
    else once.set(key, { ...was, lines: [...was.lines, ...one.lines] });
  }
  return [...once.values()];
}

export function checkList(read: ListRead, choices: Choices, world: ListWorld): Check {
  const people = new Map(world.people.map((person) => [person.id, person]));
  const tables = new Map(world.tables.map((table) => [table.id, table]));
  const heads = new Map<string, Heading>();
  const names: Named[] = [];
  const order: ({ head: Heading } | { name: Named } | { header: NameLine })[] = [];
  const headAt = (key: string, make: () => Omit<Heading, 'key' | 'names'>): Heading => {
    const was = heads.get(key);

    if (was != null) return was;
    const made: Heading = { ...make(), key, names: [] };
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
    const key: string = (read.mode === 'list' ? current : line.head) ?? BEFORE;
    const picked = choices.person[line.id];
    const only = line.people.length === 1 ? (line.people[0] ?? null) : null;
    const name: Named = {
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

    return chosen != null && (chosen === OUT || tables.has(chosen)) ? chosen : null;
  };
  const goes = (key: string): string | null => {
    const own = heads.get(key)?.tables ?? [];

    return own.length === 1 ? (own[0] ?? null) : chosenFor(key);
  };
  const nameOf = (pid: string): string => people.get(pid)?.name ?? '';
  const left: LeftOut[] = [];
  const leave = (one: Pick<LeftOut, 'key' | 'name' | 'why'> & Partial<LeftOut>) =>
    left.push({ pid: null, head: null, lines: [], stays: null, ...one });
  const at = new Map<string, string[]>();
  const named = new Set<string>();

  for (const { line, key, pid } of names) {
    const to = goes(key);

    if (pid != null) named.add(pid);
    if (to === OUT) {
      const name = pid == null ? line.written : nameOf(pid);
      leave({ key: line.id, pid, name, why: 'group', head: key });
    } else if (choices.person[line.id] === OUT) {
      leave({ key: line.id, name: line.written, why: 'line', lines: [line.id] });
    } else if (pid == null) {
      continue;
    } else if (people.get(pid)?.reply === 'notComing') {
      leave({ key: line.id, pid, name: nameOf(pid), why: 'notComing' });
    } else if (to != null) {
      const was = at.get(pid) ?? [];
      if (!was.includes(to)) at.set(pid, [...was, to]);
    }
  }

  const places = new Map<string, Place>();
  const pickedOf = (pid: string): string | null => {
    const picked = choices.twice[pid];

    return picked != null && (picked === OUT || at.get(pid)?.includes(picked) === true)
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

    if (one === OUT) leave({ key: `two-${pid}`, pid, name, why: 'twice' });
    else if (choices.out[pid] != null)
      leave({ key: `out-${pid}`, pid, name, why: 'person', stays: people.get(pid)?.seat ?? null });
    else if (move != null && tables.has(move)) places.set(pid, { to: move, follows: null });
    else if (one != null) places.set(pid, { to: one, follows: null });
  }
  for (const [pid, place] of [...places]) {
    if (people.get(pid)?.host != null) continue;
    for (const companion of world.people)
      if (
        companion.host === pid &&
        companion.seat == null &&
        !named.has(companion.id) &&
        companion.reply !== 'notComing'
      ) {
        const { id, name } = companion;
        const move = choices.move[id]?.to;

        if (choices.out[id] != null) leave({ key: `out-${id}`, pid: id, name, why: 'person' });
        else if (move != null && tables.has(move)) places.set(id, { to: move, follows: null });
        else places.set(id, { to: place.to, follows: pid });
      }
  }

  const listed = new Set(at.keys());
  const leftOnce = [
    ...(read.header != null && choices.header === OUT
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
  const room = new Map(
    world.tables.map((table): [string, RoomAt] => {
      const there = world.people.filter((person) => after.get(person.id) === table.id);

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

  const issues: Issue[] = [];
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
        kind: head.key === BEFORE ? 'before' : head.tables.length > 1 ? 'same' : 'heading',
        id: `h${head.no}`,
        no: head.no,
        open: chosenFor(head.key) == null,
        head,
      });
    } else {
      const { line, pid, key } = one.name;
      if (goes(key) === OUT) continue;
      if (line.people.length !== 1)
        issues.push({
          kind: line.people.length === 0 ? 'nobody' : 'shared',
          id: line.id,
          no: line.no,
          open: pid == null && choices.person[line.id] !== OUT,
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
    .flatMap((lead): Split[] => {
      const party = world.people.filter((one) => one.id === lead.id || one.host === lead.id);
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
    given: new Map([...given, ...follows]),
    usedTables: [...new Set(changed.map((pid) => places.get(pid)?.to ?? ''))],
  };
}

const chosenOff = (choices: Choices, table: string): string[] => [
  ...new Set([
    ...Object.keys(choices.out).filter((pid) => choices.out[pid]?.from.includes(table)),
    ...Object.keys(choices.move).filter((pid) => {
      const move = choices.move[pid];
      return move != null && move.to !== table && move.from.includes(table);
    }),
  ]),
];

/** Everyone who left a full table, with the companions who went along. */
export function peopleOff(check: Check, choices: Choices, table: string): string[] {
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

export function offTable(choices: Choices, pid: string, table: string): readonly string[] {
  const from = choices.move[pid]?.from ?? [];
  return from.includes(table) ? from : [...from, table];
}

/** Puts these people back at a table they were taken off: the one the list gives them, or a later one they were moved to. */
export function putBack(choices: Choices, pids: readonly string[], table: string): Choices {
  const move = { ...without(choices.move, pids) };

  for (const pid of pids) {
    const off = [choices.out[pid], choices.move[pid]].find((one) => one?.from.includes(table));
    const before = off?.from.slice(0, off.from.indexOf(table)) ?? [];
    if (off != null && before.length > 0) move[pid] = { from: before, given: off.given, to: table };
  }
  return { ...choices, out: without(choices.out, pids), move };
}

export function undoTable(choices: Choices, table: string): Choices {
  return putBack(choices, chosenOff(choices, table), table);
}

/** Asks about the column heading row again, dropping what was chosen for the heading and name it became. */
export function askHeaderAgain(choices: Choices, line: NameLine, check: Check): Choices {
  const keys = [...check.heads.values()]
    .filter((head) => head.key === line.head || head.from === line.id)
    .map((head) => head.key);

  return {
    ...choices,
    header: null,
    head: without(choices.head, keys),
    person: without(choices.person, [line.id]),
    asHead: without(choices.asHead, [line.id]),
  };
}

export function settled(read: ListRead, world: ListWorld, was: Choices, next: Choices): Choices {
  const askedIn = (choices: Choices) =>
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
  const { people, listed, given } = checkList(read, { ...next, twice }, world);
  const stands = ([pid, one]: [string, Off]): boolean => {
    const asked = listed.has(pid) ? pid : (people.get(pid)?.host ?? pid);
    const to = given.get(pid);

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

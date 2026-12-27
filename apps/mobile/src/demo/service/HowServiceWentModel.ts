/** How service went (sc-4029, HowServiceWent.dc.html on page 35): the night's figures, read once service has ended. */

export const HSW_STATES = [
  'populated',
  'staffErased',
  'guestErased',
  'guestAndStaffErased',
  'loading',
  'failed',
  'notFired',
  'nobodyServed',
  'quiet',
  'downloaded',
  'downloadFailed',
] as const;

export type HswState = (typeof HSW_STATES)[number];

export const APP_STATES: readonly HswState[] = HSW_STATES.filter(
  (s) => s !== 'downloaded' && s !== 'downloadFailed',
);

export const HSW_STATE_WHAT: Record<HswState, string> = {
  populated: 'Ended after three of four courses: every card with its rows',
  staffErased:
    'The same night once staff names were erased (sc-207713): times with nobody named, and each section’s totals alone',
  guestErased:
    'The same night once guest details were erased (sc-210687): Flagged guests says so, and staff names stay',
  guestAndStaffErased:
    'The same night once guest details and staff names were both erased (sc-210687): each says so in its own place',
  loading: '“Working out how service went…” as a status, Download CSV unavailable',
  failed: '“How service went did not load.” as an alert, with Try again',
  notFired: 'Ended before any course was fired: Not fired and None, every empty line',
  nobodyServed: 'Coffee fired with nobody served: None in its times and waits',
  quiet: 'A quiet night: nothing sent back, preparing, run out or flagged, and no request declined',
  downloaded: 'Download CSV done: “Downloaded how-service-went-2026-11-28.zip · 8 CSV files”',
  downloadFailed: 'Download CSV failed: “Not downloaded.” with Try again, the page unchanged',
};

export function hswStateOf(raw: string | null | undefined): HswState {
  return HSW_STATES.find((s) => s === raw) ?? 'populated';
}

export const TITLE = 'How service went';
export const LOADING_LINE = 'Working out how service went…';
export const FAILED_LINE = 'How service went did not load.';
export const TRY_AGAIN = 'Try again';
export const DOWNLOAD = 'Download CSV';
export const NOT_DOWNLOADED = 'Not downloaded.';
export const NONE = 'None';
export const NOT_FIRED = 'Not fired';
export const NOT_AGAIN = 'Not again';
export const STAFF_GONE = 'Staff names were permanently erased.';
export const GUESTS_GONE = 'Guest details were erased.';

export const CARD = {
  courses: 'Courses',
  sentBack: 'Sent back and owed',
  kitchen: 'The kitchen',
  ranOut: 'What ran out',
  flags: 'Flagged guests',
  sections: 'Sections and waiters',
  requests: 'Requests',
  declined: 'Why requests were declined',
} as const;

export const EMPTY = {
  sentBack: 'No course was fired.',
  kitchen: 'No item was preparing.',
  ranOut: 'Nothing ran out.',
  flags: 'No flagged guest was due an order.',
  sections: 'This event had no tables.',
  nobodyOnSection: 'Nobody worked this section.',
  requests: 'No requests were raised.',
  declined: 'No request was declined.',
} as const;

export const NOTE = {
  courses:
    'A wait runs from the order being made to Served, time held on the kitchen included. A table is behind after 20 minutes.',
  sentBack: 'A plate counts once each time it is owed.',
  kitchen: 'By station in walking order, then in the menu’s order.',
  ranOut: 'Each time an item was marked run out, in the order marked.',
  flags: 'Counts only. A diet rules nothing out.',
  sections:
    'A person’s figures do not add up to their section’s: two people can serve one table, and a guest served by both counts for each.',
  requests: 'Still open means not done or declined yet.',
} as const;

export const COLS = {
  courses: [
    'Course',
    'Fired at',
    'First served',
    'Last served',
    'Guests served',
    'Median wait',
    'Longest wait',
    'Tables behind',
  ],
  sentBack: [
    'Course',
    'Bring after',
    'To follow',
    'Wrong dish',
    'Not right',
    'Dropped',
    'Allergy concern',
  ],
  kitchen: ['Item', 'Station', 'Times preparing', 'Longest preparing', 'Guests held'],
  ranOut: [
    'Item',
    'Course',
    'Station',
    'Run out at',
    'Available again at',
    'Got instead',
    'Chosen at the table',
  ],
  flags: ['Flag', 'Guests', 'Served', 'Served an item their allergy rules out'],
  sections: [
    'Section',
    'Tables',
    'Guests served',
    'Median wait',
    'Trays',
    'Requests done',
    'Requests declined',
  ],
  requests: ['Kind', 'Done', 'Declined', 'Still open', 'All'],
  declined: ['Reason', 'Kind', 'Table', 'Declined at', 'Declined by'],
} as const;

export const CSV_COLS = {
  courses: [
    'Course',
    'Fired at',
    'First served',
    'Last served',
    'Guests served',
    'Guests due',
    'Median wait',
    'Longest wait',
    'Tables behind',
  ],
} as const;

export const NO_SECTION = 'No section';

export const ALL_REQUESTS = 'All requests';

export interface CourseRow {
  course: string;
  fired: string | null;
  firstServed: string | null;
  lastServed: string | null;
  served: number;
  due: number;
  medianSec: number | null;
  longestSec: number | null;
  behind: number;
}

export interface SentBackRow {
  course: string;
  bringAfter: number;
  toFollow: number;
  wrongDish: number;
  notRight: number;
  dropped: number;
  allergyConcern: number;
}

export interface KitchenItem {
  item: string;
  station: string;
  times: number;
  longestSec: number;
  held: number;
}

export interface KitchenCourse {
  course: string;
  items: readonly KitchenItem[];
}

export interface Mark {
  at: string;
  /** Null once erased (sc-207713). */
  by: string | null;
}

export interface RunOutRow {
  item: string;
  course: string;
  station: string;
  ranOut: Mark;
  again: Mark | null;
  instead: readonly { to: string | null; n: number }[];
  chosen: number;
}

export interface FlagRow {
  flag: string;
  kind: 'allergy' | 'diet';
  guests: number;
  served: number;
  ruledOut: number;
}

export interface Figures {
  tables: number;
  served: number;
  trays: number;
  done: number;
  declined: number;
}

export interface SectionRow extends Figures {
  section: string;
  medianSec: number | null;
  people: readonly (Figures & { name: string })[];
}

export type RequestKind = 'table' | 'moment' | 'other' | 'plate';

export const KIND_WORD: Record<RequestKind, string> = {
  table: 'Something for the table',
  moment: 'A moment',
  other: 'Other',
  plate: 'Change a plate',
};

export const KINDS: readonly RequestKind[] = ['table', 'moment', 'other', 'plate'];

export const NOT_BUILT: readonly RequestKind[] = ['plate'];

export interface RequestRow {
  kind: RequestKind;
  done: number;
  declined: number;
  open: number;
}

export interface DeclinedRow {
  reason: string;
  kind: RequestKind;
  table: string;
  at: string;
  /** Null once erased (sc-207713). */
  by: string | null;
}

export interface Summary {
  /** The noticed run cleared who acted during service (sc-207713). */
  staffErased: boolean;
  guestsErased: boolean;
  event: string;
  date: string;
  firstDay: string;
  offset: string;
  started: string;
  ended: string;
  courses: readonly CourseRow[];
  sentBack: readonly SentBackRow[];
  kitchen: readonly KitchenCourse[];
  ranOut: readonly RunOutRow[];
  flags: readonly FlagRow[];
  sections: readonly SectionRow[];
  requests: readonly RequestRow[];
  declined: readonly DeclinedRow[];
}

const min = (m: number, s = 0): number => m * 60 + s;

const NIGHT: Summary = {
  staffErased: false,
  guestsErased: false,
  event: 'Adaeze & Tunde’s wedding',
  date: 'Saturday, Nov 28',
  firstDay: '2026-11-28',
  offset: '+00:00',
  started: '19:32',
  ended: '22:05',
  courses: [
    {
      course: 'Starter',
      fired: '19:40',
      firstServed: '19:52',
      lastServed: '20:21',
      served: 108,
      due: 110,
      medianSec: min(17, 40),
      longestSec: min(41, 10),
      behind: 3,
    },
    {
      course: 'Mains',
      fired: '20:10',
      firstServed: '20:24',
      lastServed: '21:02',
      served: 107,
      due: 109,
      medianSec: min(22, 50),
      longestSec: min(51, 30),
      behind: 5,
    },
    {
      course: 'Dessert',
      fired: '21:05',
      firstServed: '21:14',
      lastServed: '21:39',
      served: 104,
      due: 108,
      medianSec: min(12, 20),
      longestSec: min(28, 45),
      behind: 1,
    },
    {
      course: 'Coffee',
      fired: null,
      firstServed: null,
      lastServed: null,
      served: 0,
      due: 0,
      medianSec: null,
      longestSec: null,
      behind: 0,
    },
  ],
  sentBack: [
    {
      course: 'Starter',
      bringAfter: 2,
      toFollow: 1,
      wrongDish: 1,
      notRight: 0,
      dropped: 1,
      allergyConcern: 0,
    },
    {
      course: 'Mains',
      bringAfter: 4,
      toFollow: 3,
      wrongDish: 2,
      notRight: 1,
      dropped: 0,
      allergyConcern: 1,
    },
    {
      course: 'Dessert',
      bringAfter: 1,
      toFollow: 0,
      wrongDish: 0,
      notRight: 0,
      dropped: 1,
      allergyConcern: 0,
    },
  ],
  kitchen: [
    {
      course: 'Starter',
      items: [{ item: 'Small chops', station: 'Fryer', times: 2, longestSec: min(9, 5), held: 6 }],
    },
    {
      course: 'Mains',
      items: [
        { item: 'Jollof rice', station: 'Rice · Jollof', times: 1, longestSec: min(7), held: 4 },
        { item: 'Fried rice', station: 'Rice · Fried', times: 1, longestSec: min(12, 30), held: 9 },
        { item: 'Chicken', station: 'Grill', times: 2, longestSec: min(14, 20), held: 11 },
        { item: 'Grilled fish', station: 'Grill', times: 1, longestSec: min(6, 10), held: 3 },
        { item: 'Plantain', station: 'Fryer', times: 3, longestSec: min(8, 40), held: 15 },
      ],
    },
    { course: 'Dessert', items: [] },
    { course: 'Coffee', items: [] },
  ],
  ranOut: [
    {
      item: 'Chicken',
      course: 'Mains',
      station: 'Grill',
      ranOut: { at: '20:31', by: 'Tayo Bamidele' },
      again: { at: '20:49', by: 'Tayo Bamidele' },
      instead: [
        { to: 'Grilled fish', n: 6 },
        { to: null, n: 3 },
      ],
      chosen: 4,
    },
    {
      item: 'Plantain',
      course: 'Mains',
      station: 'Fryer',
      ranOut: { at: '20:52', by: 'Gbenga Salami' },
      again: null,
      instead: [
        { to: 'Moin moin', n: 5 },
        { to: null, n: 8 },
      ],
      chosen: 0,
    },
  ],
  flags: [
    { flag: 'Peanut allergy', kind: 'allergy', guests: 4, served: 4, ruledOut: 0 },
    { flag: 'Sesame allergy', kind: 'allergy', guests: 2, served: 2, ruledOut: 1 },
    { flag: 'Halal', kind: 'diet', guests: 9, served: 9, ruledOut: 0 },
    { flag: 'Vegetarian', kind: 'diet', guests: 6, served: 5, ruledOut: 0 },
  ],
  sections: [
    {
      section: 'Section A',
      tables: 5,
      served: 40,
      medianSec: min(17, 10),
      trays: 46,
      done: 7,
      declined: 1,
      people: [
        { name: 'Mei Chen', tables: 5, served: 38, trays: 31, done: 4, declined: 1 },
        { name: 'Bisi Lawal', tables: 2, served: 9, trays: 15, done: 2, declined: 0 },
      ],
    },
    {
      section: 'Section B',
      tables: 5,
      served: 38,
      medianSec: min(20, 40),
      trays: 44,
      done: 5,
      declined: 1,
      people: [
        { name: 'Tomi Ade', tables: 5, served: 30, trays: 26, done: 3, declined: 1 },
        { name: 'Bisi Lawal', tables: 4, served: 21, trays: 18, done: 2, declined: 0 },
      ],
    },
    {
      section: 'Section C',
      tables: 3,
      served: 22,
      medianSec: min(19, 5),
      trays: 27,
      done: 3,
      declined: 0,
      people: [
        { name: 'Grace Udo', tables: 3, served: 22, trays: 23, done: 2, declined: 0 },
        { name: 'Tomi Ade', tables: 1, served: 4, trays: 4, done: 1, declined: 0 },
      ],
    },
    {
      section: NO_SECTION,
      tables: 1,
      served: 8,
      medianSec: min(18, 20),
      trays: 6,
      done: 1,
      declined: 0,
      people: [{ name: 'Grace Udo', tables: 1, served: 8, trays: 6, done: 1, declined: 0 }],
    },
  ],
  requests: [
    { kind: 'table', done: 8, declined: 1, open: 1 },
    { kind: 'moment', done: 3, declined: 0, open: 0 },
    { kind: 'other', done: 3, declined: 1, open: 0 },
    { kind: 'plate', done: 2, declined: 0, open: 0 },
  ],
  declined: [
    {
      reason: 'Sorry, the kitchen has no more bread rolls.',
      kind: 'table',
      table: 'Table 7',
      at: '20:48',
      by: 'Tomi Ade',
    },
    {
      reason: 'The lights stay as they are during the speeches.',
      kind: 'other',
      table: 'Table 3',
      at: '21:20',
      by: 'Mei Chen',
    },
  ],
};

const noFigures = (c: CourseRow): CourseRow => ({
  ...c,
  fired: null,
  firstServed: null,
  lastServed: null,
  served: 0,
  due: 0,
  medianSec: null,
  longestSec: null,
  behind: 0,
});

const quietSection = (s: SectionRow): SectionRow => ({
  ...s,
  done: s.done + s.declined,
  declined: 0,
  people: s.people.map((p) => ({ ...p, done: p.done + p.declined, declined: 0 })),
});

const unnamed = (mark: Mark): Mark => ({ ...mark, by: null });

export function withStaffErased(s: Summary): Summary {
  return {
    ...s,
    staffErased: true,
    ranOut: s.ranOut.map((r) => ({
      ...r,
      ranOut: unnamed(r.ranOut),
      again: r.again == null ? null : unnamed(r.again),
    })),
    sections: s.sections.map((x) => ({ ...x, people: [] })),
    declined: s.declined.map((d) => ({ ...d, by: null })),
  };
}

export function withGuestsErased(s: Summary): Summary {
  return { ...s, guestsErased: true, flags: [] };
}

export function summaryOf(state: HswState): Summary {
  switch (state) {
    case 'staffErased':
      return withStaffErased(NIGHT);
    case 'guestErased':
      return withGuestsErased(NIGHT);
    case 'guestAndStaffErased':
      return withGuestsErased(withStaffErased(NIGHT));
    case 'notFired':
      return {
        ...NIGHT,
        ended: '19:38',
        courses: NIGHT.courses.map(noFigures),
        sentBack: [],
        kitchen: NIGHT.kitchen.map((k) => ({ ...k, items: [] })),
        ranOut: [],
        flags: [],
        sections: NIGHT.sections.map((s) => ({
          ...s,
          tables: 0,
          served: 0,
          medianSec: null,
          trays: 0,
          done: 0,
          declined: 0,
          people: [],
        })),
        requests: [],
        declined: [],
      };
    case 'nobodyServed':
      return {
        ...NIGHT,
        ended: '22:05',
        courses: NIGHT.courses.map((c) =>
          c.course === 'Coffee' ? { ...c, fired: '22:01', due: 103, served: 0, behind: 0 } : c,
        ),
        sentBack: [
          ...NIGHT.sentBack,
          {
            course: 'Coffee',
            bringAfter: 0,
            toFollow: 0,
            wrongDish: 0,
            notRight: 0,
            dropped: 0,
            allergyConcern: 0,
          },
        ],
      };
    case 'quiet':
      return {
        ...NIGHT,
        sentBack: NIGHT.sentBack.map((r) => ({
          ...r,
          bringAfter: 0,
          toFollow: 0,
          wrongDish: 0,
          notRight: 0,
          dropped: 0,
          allergyConcern: 0,
        })),
        kitchen: NIGHT.kitchen.map((k) => ({ ...k, items: [] })),
        ranOut: [],
        flags: [],
        sections: NIGHT.sections.map(quietSection),
        requests: NIGHT.requests.map((r) => ({ ...r, done: r.done + r.declined, declined: 0 })),
        declined: [],
      };
    default:
      return NIGHT;
  }
}

export function waitMinutes(sec: number): number {
  return Math.floor(sec / 60 + 0.5);
}

export function medianSeconds(waits: readonly number[]): number | null {
  if (waits.length === 0) return null;
  const sorted = [...waits].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[mid - 1] ?? 0;
  return (lower + upper) / 2;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function waitWord(sec: number | null): string {
  return sec == null ? NONE : `${waitMinutes(sec)} min`;
}

export function timeWord(at: string | null): string {
  return at ?? NONE;
}

export function firedCount(s: Summary): number {
  return s.courses.filter((c) => c.fired != null).length;
}

export function headerLine(s: Summary): string {
  const m = s.courses.length;
  return `Started ${s.started} · ended ${s.ended} · ${firedCount(s)} of ${plural(m, 'course', 'courses')} fired`;
}

export function eventLine(s: Summary): string {
  return `${s.event} · ${s.date}`;
}

export type Cell = string;

export function courseCells(c: CourseRow): Cell[] {
  if (c.fired == null) return [c.course, NOT_FIRED, NONE, NONE, NONE, NONE, NONE, NONE];
  return [
    c.course,
    c.fired,
    timeWord(c.firstServed),
    timeWord(c.lastServed),
    `${c.served} of ${c.due}`,
    waitWord(c.medianSec),
    waitWord(c.longestSec),
    String(c.behind),
  ];
}

export function sentBackCells(r: SentBackRow): Cell[] {
  return [
    r.course,
    String(r.bringAfter),
    String(r.toFollow),
    String(r.wrongDish),
    String(r.notRight),
    String(r.dropped),
    String(r.allergyConcern),
  ];
}

export function kitchenCells(i: KitchenItem): Cell[] {
  return [i.item, i.station, String(i.times), waitWord(i.longestSec), String(i.held)];
}

export function markWord(m: Mark | null): string {
  if (m == null) return NOT_AGAIN;

  return m.by == null ? m.at : `${m.at} · ${m.by}`;
}

export function insteadWords(r: RunOutRow): string[] {
  return r.instead.map((g) => (g.to == null ? `Without ${r.item} · ${g.n}` : `${g.to} · ${g.n}`));
}

export function ranOutCells(r: RunOutRow): Cell[] {
  return [
    r.item,
    r.course,
    r.station,
    markWord(r.ranOut),
    markWord(r.again),
    insteadWords(r).join('\n'),
    String(r.chosen),
  ];
}

export function flagCells(f: FlagRow): Cell[] {
  return [
    f.flag,
    String(f.guests),
    String(f.served),
    f.kind === 'diet' ? NONE : String(f.ruledOut),
  ];
}

export function sectionCells(s: SectionRow): Cell[] {
  return [
    s.section,
    String(s.tables),
    String(s.served),
    waitWord(s.medianSec),
    String(s.trays),
    String(s.done),
    String(s.declined),
  ];
}

export function personCells(p: Figures & { name: string }): Cell[] {
  return [
    p.name,
    String(p.tables),
    String(p.served),
    '',
    String(p.trays),
    String(p.done),
    String(p.declined),
  ];
}

export const PERSON_COLS: readonly string[] = COLS.sections.filter((c) => c !== 'Median wait');

export function requestCells(r: RequestRow): Cell[] {
  return [
    KIND_WORD[r.kind],
    String(r.done),
    String(r.declined),
    String(r.open),
    String(r.done + r.declined + r.open),
  ];
}

export function requestTotal(rows: readonly RequestRow[]): Cell[] {
  const sum = (pick: (r: RequestRow) => number) => rows.reduce((n, r) => n + pick(r), 0);
  const done = sum((r) => r.done);
  const declined = sum((r) => r.declined);
  const open = sum((r) => r.open);
  return [
    ALL_REQUESTS,
    String(done),
    String(declined),
    String(open),
    String(done + declined + open),
  ];
}

export function quoted(reason: string): string {
  return `“${reason}”`;
}

export function declinedCells(d: DeclinedRow): Cell[] {
  return [quoted(d.reason), KIND_WORD[d.kind], d.table, d.at, d.by ?? NONE];
}

/** Once staff names are erased, "Declined by" has nobody to name, so its column goes. */
export function declinedTable(s: Summary): { cols: readonly string[]; rows: Cell[][] } {
  const end = s.staffErased ? COLS.declined.indexOf('Declined by') : undefined;

  return {
    cols: COLS.declined.slice(0, end),
    rows: s.declined.map((d) => declinedCells(d).slice(0, end)),
  };
}

/** A section with no person's line: nobody worked it, or who did was erased and nothing is said. */
export function nobodyLine(s: Summary, section: SectionRow): string | null {
  return section.people.length === 0 && !s.staffErased ? EMPTY.nobodyOnSection : null;
}

/** The sections' note is about each person's figures, which go with the names. */
export function sectionsNote(s: Summary): string | null {
  return s.staffErased ? null : NOTE.sections;
}

export function noFlagsLine(s: Summary): string {
  return s.guestsErased ? GUESTS_GONE : EMPTY.flags;
}

/** The flags' note is about the counts, which go with the guest details. */
export function flagsNote(s: Summary): string | null {
  return s.guestsErased ? null : NOTE.flags;
}

export function zipName(s: Summary): string {
  return `how-service-went-${s.firstDay}.zip`;
}

export function downloadedLine(s: Summary): string {
  return `Downloaded ${zipName(s)} · 8 CSV files`;
}

export const CSV_FILES = [
  'courses.csv',
  'sent-back-and-owed.csv',
  'kitchen.csv',
  'what-ran-out.csv',
  'flagged-guests.csv',
  'sections-and-waiters.csv',
  'requests.csv',
  'requests-declined.csv',
] as const;

export function csvField(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvOf(
  header: readonly string[],
  rows: readonly (readonly (string | number)[])[],
): string {
  const lines = [header, ...rows].map((row) => row.map(csvField).join(','));
  return `\uFEFF${lines.map((line) => `${line}\r\n`).join('')}`;
}

function iso(s: Summary, at: string | null): string {
  return at == null ? '' : `${s.firstDay}T${at}:00${s.offset}`;
}

const sec = (v: number | null): string | number => (v == null ? '' : Math.round(v));

export function filesOf(s: Summary): { name: (typeof CSV_FILES)[number]; text: string }[] {
  const kitchen = s.kitchen.flatMap((k) =>
    k.items.map((i) => [k.course, i.item, i.station, i.times, sec(i.longestSec), i.held]),
  );
  const ranOut = s.ranOut.map((r) => [
    r.item,
    r.course,
    r.station,
    iso(s, r.ranOut.at),
    r.ranOut.by ?? '',
    iso(s, r.again?.at ?? null),
    r.again?.by ?? '',
    insteadWords(r).join('; '),
    r.chosen,
  ]);
  const sections = s.sections.flatMap((x) => [
    [x.section, '', x.tables, x.served, sec(x.medianSec), x.trays, x.done, x.declined],
    ...x.people.map((p) => [
      x.section,
      p.name,
      p.tables,
      p.served,
      '',
      p.trays,
      p.done,
      p.declined,
    ]),
  ]);
  const requests =
    s.requests.length === 0 ? [] : [...s.requests.map(requestCells), requestTotal(s.requests)];

  return [
    {
      name: 'courses.csv',
      text: csvOf(
        CSV_COLS.courses,
        s.courses.map((c) => [
          c.course,
          iso(s, c.fired),
          iso(s, c.firstServed),
          iso(s, c.lastServed),
          c.fired == null ? '' : c.served,
          c.fired == null ? '' : c.due,
          sec(c.medianSec),
          sec(c.longestSec),
          c.fired == null ? '' : c.behind,
        ]),
      ),
    },
    { name: 'sent-back-and-owed.csv', text: csvOf(COLS.sentBack, s.sentBack.map(sentBackCells)) },
    { name: 'kitchen.csv', text: csvOf(['Course', ...COLS.kitchen], kitchen) },
    {
      name: 'what-ran-out.csv',
      text: csvOf(
        [
          'Item',
          'Course',
          'Station',
          'Run out at',
          'Run out by',
          'Available again at',
          'Available again by',
          'Got instead',
          'Chosen at the table',
        ],
        ranOut,
      ),
    },
    {
      name: 'flagged-guests.csv',
      text: csvOf(
        COLS.flags,
        s.flags.map((f) => [f.flag, f.guests, f.served, f.kind === 'diet' ? '' : f.ruledOut]),
      ),
    },
    {
      name: 'sections-and-waiters.csv',
      text: csvOf(['Section', 'Person', ...COLS.sections.slice(1)], sections),
    },
    { name: 'requests.csv', text: csvOf(COLS.requests, requests) },
    {
      name: 'requests-declined.csv',
      text: csvOf(
        COLS.declined,
        s.declined.map((d) => [d.reason, KIND_WORD[d.kind], d.table, iso(s, d.at), d.by ?? '']),
      ),
    },
  ];
}

export type Level =
  | 'Owner'
  | 'Admin'
  | 'Lead'
  | 'Can edit'
  | 'Can view'
  | 'Can check guests in'
  | 'Can run the floor'
  | 'Can work the floor'
  | 'Can work the pass';

export const READERS: readonly Level[] = [
  'Owner',
  'Admin',
  'Lead',
  'Can edit',
  'Can view',
  'Can check guests in',
  'Can run the floor',
];

/** From outside, Can view and Can check guests in do not open Reports (sc-71), so they do not read it either. */
export const OUTSIDE_READERS: readonly Level[] = ['Can edit', 'Can run the floor'];

export function rowShown(level: Level, ended: boolean, outside = false): boolean {
  return ended && (outside ? OUTSIDE_READERS : READERS).includes(level);
}

export function overviewLine(s: Summary, sameDay: boolean): string {
  const when = sameDay ? `at ${s.ended}` : s.date;
  return `Service ended ${when} · ${firedCount(s)} of ${plural(s.courses.length, 'course', 'courses')} fired`;
}

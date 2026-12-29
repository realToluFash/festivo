import { initialsOf } from '../../kit/queueBoard.ts';
import { W } from '../whosHere/WhosHereModel.ts';
import { stationCount } from './overviewStagesPanel.ts';
import { type Told, isTheWedding, staged } from './overviewStagesSample.ts';
import {
  type Destination,
  type StageState,
  type Staffer,
  WORDS,
  asSubject,
  lateWords,
  staffFacts,
  staffNames,
  standsIn,
  timeWords,
  vacancies,
} from './overviewStagesRules.ts';
import type { Jewel } from './overviewStagesTokens.ts';

export const WHOS_WORDS = {
  stations: 'Stations',
  people: 'People',
  hours: 'Hours',
  addStaff: 'Add staff',
  staff: 'Staff',
  unstaffed: 'Unstaffed',
  part: 'Partially staffed',
  full: 'Fully staffed',
  nobodyDue: 'Nobody due',
  nobodyDueNow: 'Nobody due now',
  nobodyHere: 'Nobody here',
  missing: 'Somebody missing',
  staffed: 'Staffed',
  everyone: 'Everyone',
  notHere: 'Not here yet',
  didnt: 'Didn’t clock in',
  here: 'Here',
  search: 'Search by name, job or station',
} as const;

/** What the wedding's roster holds beyond what the Overview reads: the stations nobody is due on now, when each person here clocked in, and who has no mobile number on file. */
export const WEDDING_STATIONS: readonly string[] = ['Pass', 'Pastry'];
const CLOCKED_IN: Readonly<Record<string, string>> = {
  chidi: '2026-11-05T17:58:00Z',
  wale: '2026-11-05T17:54:00Z',
  sade: '2026-11-05T17:49:00Z',
  ifeoma: '2026-11-05T15:52:00Z',
  bisi: '2026-11-05T14:51:00Z',
};
const NO_MOBILE: readonly string[] = ['tariq'];

export type Standing = 'unstaffed' | 'part' | 'full' | 'none';

export interface StationRow {
  station: string;
  standing: Standing;
  count: string | null;
  line: string | null;
  warn: string | null;
  cover: boolean;
  here: readonly string[];
  absent: readonly string[];
  covering: string | null;
  heard: string;
}

function firstDue(staff: readonly Staffer[], absent: readonly { id: string }[]): string {
  const starts = absent.flatMap((one) => staff.find((who) => who.id === one.id)?.starts ?? []);

  return starts.sort()[0] ?? '';
}

function firstName(name: string): string {
  return name.split(' ')[0] ?? name;
}

/** Every station of the event as Who's here shows it. Which have nobody is the Overview's own rule; a station a move emptied counts the place it left open; the rest keep their count of those due now. */
export function stationRows(
  staff: readonly Staffer[],
  now: string,
  zone: string,
  covers: boolean,
  also: readonly string[] = WEDDING_STATIONS,
): readonly StationRow[] {
  const names = staffNames(staff);
  const seen = (one: Staffer) => names.get(one.id)?.seen ?? one.name;
  const empty = vacancies(staff, now);
  const due = staffFacts(staff, now).notHere;
  const all = new Set([
    ...also,
    ...staff.flatMap((one) => [one.station, ...one.movedOff.map((off) => off.station)]),
  ]);
  const rows = [...all]
    .filter((station) => station != null)
    .sort((one, other) => one.localeCompare(other))
    .map((station): StationRow => {
      const gone = empty.find((one) => one.station === station);
      const { here, due: wanted } = stationCount(staff, station, now);
      const on = staff.filter((one) => one.here && one.station === station);
      const absent = due.filter(
        (one) => staff.find((who) => who.id === one.id)?.station === station,
      );
      const coverer = on.find(standsIn);
      const [first] = absent;
      const moved = gone?.moved;
      const standing: Standing =
        gone != null
          ? 'unstaffed'
          : wanted === 0 && here === 0
            ? 'none'
            : here < wanted
              ? 'part'
              : 'full';
      const count = wanted > 0 ? `${here} of ${wanted} here` : null;
      const line =
        moved != null
          ? `${moved.name} was moved to ${moved.to} at ${timeWords(moved.at, zone)}`
          : first == null
            ? null
            : coverer != null
              ? `${first.name} · covered by ${names.get(coverer.id)?.seen === coverer.name ? firstName(coverer.name) : seen(coverer)}`
              : absent.length === 1
                ? `${first.name} · ${lateWords(first.late)}`
                : `${absent.length} not here yet · first due ${timeWords(firstDue(staff, absent), zone)}`;
      const said =
        moved != null
          ? `${asSubject(moved.heard)} was moved to ${moved.to} at ${timeWords(moved.at, zone)}`
          : first == null
            ? null
            : absent.length === 1
              ? `${asSubject(first.heard)} is not here yet`
              : `${absent.length} not here yet`;
      const warn = moved?.noLead === true ? WORDS.noLead : null;

      return {
        station,
        standing,
        count,
        line,
        warn,
        cover: covers && (standing === 'unstaffed' || (standing === 'part' && first != null)),
        here: on.map(seen).sort((one, other) => one.localeCompare(other)),
        absent: absent.map((one) => one.name),
        covering: coverer != null && first != null ? `Covering for ${first.name}` : null,
        heard: [
          station,
          count ?? (standing === 'none' ? WHOS_WORDS.nobodyDueNow : null),
          said,
          warn == null ? null : WORDS.stationNoLead.replace(/\.$/, ''),
        ]
          .filter((part) => part != null)
          .map((part) => `${part}.`)
          .join(' '),
      };
    });
  const order = empty.map((one) => one.station);

  return [
    ...rows
      .filter((row) => row.standing === 'unstaffed')
      .sort((one, other) => order.indexOf(one.station) - order.indexOf(other.station)),
    ...rows.filter((row) => row.standing !== 'unstaffed'),
  ];
}

export const STANDING_WORDS: Record<Standing, { group: string; count: readonly string[] }> = {
  unstaffed: { group: WHOS_WORDS.unstaffed, count: ['Unstaffed'] },
  part: { group: WHOS_WORDS.part, count: ['Partially', 'staffed'] },
  full: { group: WHOS_WORDS.full, count: ['Fully', 'staffed'] },
  none: { group: WHOS_WORDS.nobodyDueNow, count: ['Nobody', 'due'] },
};

export const STANDINGS: readonly Standing[] = ['unstaffed', 'part', 'full', 'none'];

export function standingCounts(rows: readonly StationRow[]): Record<Standing, number> {
  const count = (standing: Standing) => rows.filter((row) => row.standing === standing).length;

  return {
    unstaffed: count('unstaffed'),
    part: count('part'),
    full: count('full'),
    none: count('none'),
  };
}

export type PadGroup = 'nobody' | 'missing' | 'staffed' | 'none';

export const GROUP_JEWEL: Record<PadGroup, Jewel | null> = {
  nobody: 'ruby',
  missing: 'topaz',
  staffed: null,
  none: null,
};

/** The iPad's lists of stations: the Overview's own vacancies, with somebody missing, staffed, and the ones nobody is due on, which ask for nothing. A list with no station is left out. */
export function padGroups(
  rows: readonly StationRow[],
): readonly { key: PadGroup; title: string; rows: readonly StationRow[] }[] {
  const of = (standing: Standing) => rows.filter((row) => row.standing === standing);

  return [
    { key: 'nobody' as const, title: WHOS_WORDS.nobodyHere, rows: of('unstaffed') },
    { key: 'missing' as const, title: WHOS_WORDS.missing, rows: of('part') },
    { key: 'staffed' as const, title: WHOS_WORDS.staffed, rows: of('full') },
    { key: 'none' as const, title: WHOS_WORDS.nobodyDueNow, rows: of('none') },
  ].filter((group) => group.rows.length > 0);
}

export interface Pill {
  tone: 'topaz' | 'emerald';
  mark: 'clock' | 'tick';
  words: string;
}

export interface PersonRow {
  id: string;
  initials: string;
  name: string;
  heard: string;
  facts: string;
  pills: readonly Pill[];
  clockedIn: string | null;
  call: boolean;
  addMobile: boolean;
  cover: string | null;
  /** Their station, while nobody at all is on it. */
  nobodyOn: string | null;
}

export interface People {
  notHere: readonly PersonRow[];
  missed: readonly PersonRow[];
  here: readonly PersonRow[];
}

export type Filter = 'everyone' | keyof People;

export const FILTERS: readonly { key: Filter; words: string; jewel: Jewel | null }[] = [
  { key: 'everyone', words: WHOS_WORDS.everyone, jewel: null },
  { key: 'notHere', words: WHOS_WORDS.notHere, jewel: 'topaz' },
  { key: 'missed', words: WHOS_WORDS.didnt, jewel: 'slate' },
  { key: 'here', words: WHOS_WORDS.here, jewel: 'emerald' },
];

const LISTS: readonly { key: keyof People; title: string }[] = [
  { key: 'notHere', title: WHOS_WORDS.notHere },
  { key: 'missed', title: WHOS_WORDS.didnt },
  { key: 'here', title: WHOS_WORDS.here },
];

export function filterCounts(people: People): Record<Filter, number> {
  const { notHere, missed, here } = people;

  return {
    everyone: notHere.length + missed.length + here.length,
    notHere: notHere.length,
    missed: missed.length,
    here: here.length,
  };
}

/** The lists of people a filter leaves, a list with nobody in it left out. */
export function listsOf(people: People, filter: Filter) {
  return LISTS.map((list) => ({ ...list, people: people[list.key] })).filter(
    (list) => (filter === 'everyone' || filter === list.key) && list.people.length > 0,
  );
}

/** The roster as Who's here lists it on an iPad: those due and not here, the longest late first; those whose shift ended with no clock-in; and those here, the latest in first. */
export function peopleOf(
  staff: readonly Staffer[],
  now: string,
  zone: string,
  covers: boolean,
): People {
  const names = staffNames(staff);
  const { notHere, missed } = staffFacts(staff, now);
  const empty = vacancies(staff, now).map((one) => one.station);
  const row = (one: Staffer, more: Partial<PersonRow>): PersonRow => ({
    id: one.id,
    initials: initialsOf(one.name),
    name: names.get(one.id)?.seen ?? one.name,
    heard: names.get(one.id)?.heard ?? one.name,
    facts: [one.job, one.station, `${timeWords(one.starts, zone)} to ${timeWords(one.ends, zone)}`]
      .filter((part) => part != null && part !== '')
      .join(' · '),
    pills: [],
    clockedIn: null,
    call: false,
    addMobile: false,
    cover: null,
    nobodyOn: null,
    ...more,
  });
  const find = (id: string) => staff.find((one) => one.id === id);
  const clockIn = (one: Staffer) => CLOCKED_IN[one.id] ?? one.starts;

  return {
    notHere: [...notHere]
      .sort((one, other) => other.late - one.late)
      .flatMap((absent) => {
        const one = find(absent.id);
        if (one == null) return [];
        const by = staff
          .filter((who) => who.station === one.station && standsIn(who))
          .map((who) => names.get(who.id)?.seen ?? who.name);
        const mobile = !NO_MOBILE.includes(one.id);

        return [
          row(one, {
            pills: [
              { tone: 'topaz', mark: 'clock', words: lateWords(absent.late) },
              ...(by.length > 0 && one.station != null
                ? [{ tone: 'emerald' as const, mark: 'tick' as const, words: W.coveredBy(by) }]
                : []),
            ],
            call: mobile,
            addMobile: covers && !mobile,
            cover: covers ? one.station : null,
            nobodyOn: one.station != null && empty.includes(one.station) ? one.station : null,
          }),
        ];
      }),
    missed: missed.flatMap((gone) => {
      const one = find(gone.id);

      return one == null ? [] : [row({ ...one, station: null }, {})];
    }),
    here: staff
      .filter((one) => one.here)
      .sort((one, other) => clockIn(other).localeCompare(clockIn(one)))
      .map((one) => row(one, { clockedIn: W.clockedInAt(timeWords(clockIn(one), zone)) })),
  };
}

/** What the upright iPad's switch says aloud: its view, and the number on its chip with what it counts. */
export function switchHeard(view: WhosView, count: number): string {
  const words = view === 'people' ? WHOS_WORDS.people : WHOS_WORDS.stations;
  if (count === 0) return words;

  return `${words} · ${count} ${view === 'people' ? 'not here yet' : 'with nobody here'}`;
}

/** Who's here is drawn for the wedding on its day, the one event whose roster and stations this demo holds. */
export function holdsRoster(told: Told): boolean {
  return isTheWedding(told.event) && told.staff.length > 0 && staged(told).stage === 'day';
}

export type WhosView = 'stations' | 'people';

export function whosViewOf(name: string | undefined): WhosView {
  return name === 'people' ? 'people' : 'stations';
}

/** Where a row of the Overview leads on Who's here, for an event whose roster this demo holds: a station's row to Stations, a person's to People, which the phone has no drawing of. Null keeps the page that says what the product opens. */
export function whosHereView(to: Destination, phone: boolean, told: Told): WhosView | null {
  if (!holdsRoster(told)) return null;
  if (to === 'station' || to === 'stations') return 'stations';

  return to === 'whosHere' && !phone ? 'people' : null;
}

/** The states only this page draws, for an iPad at the accessibility sizes. */
export const ONE_PANE_STATES = [
  'dayLongLate',
  'dayCoverOpen',
  'dayCoverLong',
  'dayNarrow',
  'dayNarrowCoverOffline',
] as const;

/** The states this page has its own link for, each a fresh start: the boards' state, the roster before any move, the three with people of one name, and an iPad's at the accessibility sizes. */
export const WHOS_STATES = [
  'dayVacated',
  'day',
  'dayOffline',
  'daySameName',
  'dayCoverNames',
  'daySameAll',
  ...ONE_PANE_STATES,
] as const;

/** Where a link opens this page: Cover's button clear of the fade, or the end of what is open. */
export type WhosAt = 'cover' | 'end';

export function whosAtOf(at: string | undefined): WhosAt | null {
  return at === 'cover' || at === 'end' ? at : null;
}

export function whosHereStateHref(
  state: StageState,
  { view, at }: { view?: WhosView; at?: WhosAt } = {},
): string {
  return [
    `/demo/overview-stages-whos-here?state=${state}`,
    view == null ? null : `view=${view}`,
    at == null ? null : `at=${at}`,
  ]
    .filter((part) => part != null)
    .join('&');
}

export function whosHereHref(event: string, view: WhosView): string {
  return `/demo/overview-stages-whos-here?event=${encodeURIComponent(event)}&view=${view}`;
}

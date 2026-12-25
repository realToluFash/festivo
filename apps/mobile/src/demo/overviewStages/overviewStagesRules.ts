import { wallDay, wallDayNumber } from '@soirely/domain';

import { daysFrom } from '../../kit/today.ts';
import { W } from '../whosHere/WhosHereModel.ts';

export const STAGE_STATES = [
  'setup',
  'setupNoHost',
  'setupEnded',
  'setupEndedNoHost',
  'setupEndedView',
  'setupEndedAsked',
  'planning',
  'planningInOrder',
  'planningStatic',
  'planningUnsent',
  'planningUnsentView',
  'day',
  'dayAll',
  'dayOffline',
  'dayCoverOffline',
  'dayCovered',
  'dayUndoLate',
  'dayUndoStale',
  'dayUndoNewLead',
  'dayNoLength',
  'dayMeal',
  'daySameName',
  'dayCoverNames',
  'dayBeforeMidnight',
  'dayAtMidnight',
  'dayFiveKinds',
  'dayThreeKinds',
  'dayLarge',
  'dayCalm',
  'small',
  'finished',
  'canView',
  'longName',
  'loading',
  'failed',
  'partFailed',
] as const;

export type StageState = (typeof STAGE_STATES)[number];

export interface Reader {
  edits: boolean;
  creates: boolean;
  budget: boolean;
  messages: boolean;
  invites: boolean;
  actsOnDates: boolean;
  seating: boolean;
  checkIn: boolean;
  covers: boolean;
}

const PAGE_ACTIONS = ['edit', 'share', 'duplicate'] as const;

export type PageAction = (typeof PAGE_ACTIONS)[number];

/** Edit goes to a role holding events.manage and Duplicate to one holding events.create, as in the product; Share is anyone's. */
export function pageActions(reader: Reader): PageAction[] {
  return PAGE_ACTIONS.filter((action) =>
    action === 'edit' ? reader.edits : action !== 'duplicate' || reader.creates,
  );
}

export function stageStateOf(name: string | undefined): StageState {
  return STAGE_STATES.find((state) => state === name) ?? 'planning';
}

export function opensAtEnd(at: string | undefined): boolean {
  return at === 'end';
}

export function stagesHref(state: StageState, atEnd = false): string {
  return `/demo/overview-stages?state=${state}${atEnd ? '&at=end' : ''}`;
}

export type Stage = 'setup' | 'planning' | 'day' | 'finished';

export interface Dated {
  draft: boolean;
  startsAt: string;
  endsAt: string;
  zone: string;
}

/** The one place the day ends: On the day runs from the start until the end, and the event is Finished from the end's own instant, as the app's phase is. */
export function stageOf(event: Omit<Dated, 'zone'>, now: string): Stage {
  const at = Date.parse(now);
  if (event.draft) return 'setup';
  if (at < Date.parse(event.startsAt)) return 'planning';
  return at < Date.parse(event.endsAt) ? 'day' : 'finished';
}

export type PillMark = 'draft' | 'live' | 'now' | 'finished';

export interface Pill {
  word: string;
  mark?: PillMark;
}

/** The cover's status and how far off the event is, with calendar days counted in the event's own time zone, never the device's. */
export function coverPills(event: Dated, now: string): Pill[] {
  const stage = stageOf(event, now);
  if (stage === 'finished') return [{ word: 'Finished', mark: 'finished' }];

  const today = wallDayNumber(now, event.zone);
  const first = wallDayNumber(event.startsAt, event.zone);
  if (stage === 'day') {
    const days = wallDayNumber(event.endsAt, event.zone) - first + 1;
    const happening: Pill = { word: 'Happening now', mark: 'now' };

    return days > 1 ? [happening, { word: `Day ${today - first + 1} of ${days}` }] : [happening];
  }

  const status: Pill = event.draft
    ? { word: 'Draft', mark: 'draft' }
    : { word: 'Live', mark: 'live' };
  if (Date.parse(event.startsAt) <= Date.parse(now)) return [status];
  const away = first - today;

  return [status, { word: away === 0 ? 'Today' : away === 1 ? 'In 1 day' : `In ${away} days` }];
}

export function todayOf(now: string, zone: string): string {
  return wallDay(now, zone);
}

export function timeWords(at: string, zone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayWords(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function whenWords(event: Pick<Dated, 'startsAt' | 'endsAt' | 'zone'>): string {
  const first = wallDay(event.startsAt, event.zone);
  const last = wallDay(event.endsAt, event.zone);
  const time = timeWords(event.startsAt, event.zone);
  if (first === last) return `${dayWords(first)} · ${time}`;
  const from =
    first.slice(0, 7) === last.slice(0, 7)
      ? dayWords(first).split(' ').slice(0, 2).join(' ')
      : dayWords(first);

  return `${from} to ${dayWords(last)} · ${time}`;
}

export function untilWords(today: string, day: string): string {
  const days = daysFrom(today, day);
  if (days === 0) return 'today';
  return days === 1 ? 'in 1 day' : `in ${days} days`;
}

export function durationWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function durationHeard(minutes: number): string {
  const part = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return part(rest, 'minute');
  return rest === 0 ? part(hours, 'hour') : `${part(hours, 'hour')} ${part(rest, 'minute')}`;
}

/** Whole minutes from one dated moment to a later one, so an item that ends after midnight keeps its time left. */
export function minutesLeft(now: string, ends: string): number {
  return Math.max(0, Math.ceil((Date.parse(ends) - Date.parse(now)) / 60_000));
}

function minutesSince(now: string, from: string): number {
  return Math.max(0, Math.floor((Date.parse(now) - Date.parse(from)) / 60_000));
}

function named(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

export const WORDS = {
  endPassed: 'This event’s end has passed, so it cannot be made live. Change its dates first.',
  endPassedReader:
    'This event’s end has passed, so it cannot be made live. Someone who can edit this event can change its dates.',
  guestsBlocked: 'Guests can’t be invited until this event is live.',
  noHosts: 'No hosts yet',
  noHostsLine: 'No hosts yet. The event can be made live once it has at least one.',
  makeLive: 'Make live',
  addHost: 'Add a host',
  changeDates: 'Change dates',
  madeLive: '✓ Live',
  saved: 'Saved',
  nothingNeedsYou: 'Nothing needs you',
  nothingComing: 'Nothing coming up. Every date on this event has passed.',
  needsConnection: W.needsConnection,
  onNoStation: 'On no station',
  loading: 'Loading the event…',
  failed: 'The event did not load. Check your connection and try again.',
  serviceNotStarted: 'Service hasn’t started',
  settingsManages: 'Guests’ page, your notifications and event management',
  settingsReads: 'Guests’ page, your notifications',
} as const;

export interface Draft {
  startsAt: string;
  endsAt: string;
  hosts: readonly string[];
  venue: string | null;
  replyBy: string | null;
}

export type SetUpStep = 'makeLive' | 'addHost' | 'changeDates';

export interface SetUpRow {
  key: 'dates' | 'hosts' | 'venue' | 'replyBy';
  label: string;
  line: string | null;
  value: string | null;
  heard: string;
  to: Destination | null;
}

export interface SetUp {
  needed: readonly SetUpRow[];
  canWait: readonly SetUpRow[];
  step: SetUpStep | null;
}

/** The app's own rule for Make live: a draft's end must still be to come, to the instant. */
export function endHasPassed(event: { endsAt: string }, now: string): boolean {
  return Date.parse(now) >= Date.parse(event.endsAt);
}

export function setUpOf(draft: Draft, now: string, edits: boolean): SetUp {
  const ended = endHasPassed(draft, now);
  const hostless = draft.hosts.length === 0;
  const row = (
    key: SetUpRow['key'],
    label: string,
    line: string | null,
    value: string | null,
  ): SetUpRow => ({
    key,
    label,
    line,
    value,
    heard: `${label}, still open${line == null ? '' : `. ${line}`}${value == null ? '' : `, ${value}`}`,
    to: edits ? key : null,
  });

  return {
    needed: [
      ...(ended
        ? [row('dates', 'Dates', edits ? WORDS.endPassed : WORDS.endPassedReader, null)]
        : []),
      ...(hostless ? [row('hosts', 'Hosts', ended ? WORDS.noHosts : WORDS.noHostsLine, null)] : []),
    ],
    canWait: [
      ...(draft.venue == null ? [row('venue', 'Venue', null, 'Optional')] : []),
      ...(draft.replyBy == null ? [row('replyBy', 'Reply by', null, 'Optional')] : []),
    ],
    step: !edits ? null : ended ? 'changeDates' : hostless ? 'addHost' : 'makeLive',
  };
}

export type Tone = 'violet' | 'topaz' | 'ruby' | 'emerald';
export type RowMark = 'mail' | 'message' | 'warn' | 'flag' | 'nobody' | 'clock' | 'seat' | 'missed';

export interface NeedRow {
  key: string;
  tone: Tone;
  mark: RowMark;
  title: string;
  line: string | null;
  heard: string;
  to: Destination | null;
  cover?: string;
}

export interface Needs {
  rows: readonly NeedRow[];
  count: number | null;
  failed: string | null;
}

export interface Task {
  key: string;
  title: string;
  short: string;
  due: string;
}

/** One warning, for the first task due strictly before replies close, with both dates. Whoever can edit Reply by opens it from here; anybody else only reads it. */
export function repliesWarning(
  tasks: readonly Task[],
  replyBy: string | null,
  edits: boolean,
): NeedRow | null {
  const first = replyBy == null ? undefined : tasks.find((task) => task.due < replyBy);
  if (first == null || replyBy == null) return null;

  const title = 'Replies may close too late';
  const due = `${first.short.charAt(0).toUpperCase()}${first.short.slice(1)} are due ${dayWords(first.due)}.`;
  const line = `${due} Guests can reply until ${dayWords(replyBy)}.`;

  return {
    key: 'replies',
    tone: 'topaz',
    mark: 'warn',
    title,
    line,
    heard: `${title}. ${line}`,
    to: edits ? 'replyBy' : null,
  };
}

function messagesRow(waiting: number): NeedRow {
  return {
    key: 'messages',
    tone: 'violet',
    mark: 'message',
    title: 'Messages',
    line: `${waiting} waiting`,
    heard: `Messages. ${waiting} waiting.`,
    to: 'messages',
  };
}

export interface Listed {
  list: number;
  invited: number;
}

export function nobodyInvited(guests: Listed): boolean {
  return guests.list > 0 && guests.invited === 0;
}

export function listWords(guests: Listed): string {
  return `${guests.list} on the list`;
}

export function guestsLine(guests: Listed): { line: string; replies: boolean } {
  return nobodyInvited(guests)
    ? { line: listWords(guests), replies: false }
    : { line: `${guests.invited} invited`, replies: true };
}

function inviteRow(guests: Listed): NeedRow {
  const title = 'Send invitations';
  const line = `${listWords(guests)} · on the web`;

  return {
    key: 'invite',
    tone: 'violet',
    mark: 'mail',
    title,
    line,
    heard: `${title}. ${line}.`,
    to: null,
  };
}

export function planningNeeds(input: {
  guests: Listed;
  waiting: number | null;
  tasks: readonly Task[];
  replyBy: string | null;
  reader: Reader;
}): Needs {
  const { reader } = input;
  const invite = reader.invites && nobodyInvited(input.guests) ? [inviteRow(input.guests)] : [];
  const waiting = reader.messages ? input.waiting : 0;
  const tasks = reader.actsOnDates ? input.tasks : [];
  const warning = repliesWarning(tasks, input.replyBy, reader.edits);
  const rows: NeedRow[] = [
    ...invite,
    ...(waiting == null || waiting === 0 ? [] : [messagesRow(waiting)]),
    ...(warning == null ? [] : [warning]),
    ...tasks.map((task) => {
      const line = `Due ${dayWords(task.due)} · on the web`;

      return {
        key: task.key,
        tone: 'violet' as const,
        mark: 'flag' as const,
        title: task.title,
        line,
        heard: `${task.title}. ${line}.`,
        to: null,
      };
    }),
  ];

  return {
    rows,
    count:
      waiting == null ? null : invite.length + waiting + tasks.length + (warning == null ? 0 : 1),
    failed: waiting == null ? 'The messages did not load.' : null,
  };
}

export interface Staffer {
  id: string;
  name: string;
  job: string;
  station: string | null;
  placedBy: number | null;
  leads: string | null;
  starts: string;
  ends: string;
  here: boolean;
  left: boolean;
}

export interface Absent {
  id: string;
  name: string;
  late: number;
}

export interface Missed {
  id: string;
  name: string;
  job: string;
  starts: string;
  ends: string;
}

export interface DayFacts {
  nobodyOn: readonly { station: string; due: Absent }[];
  notHere: readonly Absent[];
  missed: readonly Missed[];
  unseated: number;
  coming: number;
  waiting: number;
}

const DUE_SOON_MS = 15 * 60_000;

/** Who is missing now, by person, counted as Who’s here counts them: due and not here, a station left with nobody because of it, and a shift that ended with no clock-in. */
export function staffFacts(
  staff: readonly Staffer[],
  now: string,
): Pick<DayFacts, 'nobodyOn' | 'notHere' | 'missed'> {
  const at = Date.parse(now);
  const away = staff.filter(
    (one) => !one.here && !one.left && Date.parse(one.starts) <= at + DUE_SOON_MS,
  );
  const due = away
    .filter((one) => at < Date.parse(one.ends))
    .sort((one, other) => one.name.localeCompare(other.name));
  const absent = (one: Staffer): Absent => ({
    id: one.id,
    name: one.name,
    late: minutesSince(now, one.starts),
  });
  const manned = new Set(staff.filter((one) => one.here).map((one) => one.station));
  const empty = new Map<string, Absent>();
  for (const one of due)
    if (one.station != null && !manned.has(one.station) && !empty.has(one.station))
      empty.set(one.station, absent(one));

  return {
    nobodyOn: [...empty].map(([station, person]) => ({ station, due: person })),
    notHere: due.map(absent),
    missed: away
      .filter((one) => Date.parse(one.ends) <= at)
      .map(({ id, name, job, starts, ends }) => ({ id, name, job, starts, ends })),
  };
}

export function staffHere(staff: readonly Staffer[]): number {
  return staff.filter((one) => one.here).length;
}

export interface Move {
  id: string;
  number: number;
  from: string | null;
  to: string;
  led: string | null;
}

export function nextMove(staff: readonly Staffer[]): number {
  return 1 + Math.max(0, ...staff.map((one) => one.placedBy ?? 0));
}

export function cover(
  staff: readonly Staffer[],
  id: string,
  station: string,
): { staff: readonly Staffer[]; move: Move } | null {
  const person = staff.find((one) => one.id === id);
  if (person == null || !person.here || person.station === station) return null;
  const number = nextMove(staff);
  const placed = { station, leads: null, placedBy: number };

  return {
    staff: staff.map((one) => (one.id === id ? { ...one, ...placed } : one)),
    move: { id, number, from: person.station, to: station, led: person.leads },
  };
}

export type UndoRefusal = 'movedAgain' | 'newLead';

export function undoCover(
  staff: readonly Staffer[],
  move: Move,
): { staff: readonly Staffer[]; refused: UndoRefusal | null } {
  const person = staff.find((one) => one.id === move.id);
  if (person?.placedBy !== move.number) return { staff, refused: 'movedAgain' };
  if (move.led != null && staff.some((one) => one.leads === move.led))
    return { staff, refused: 'newLead' };
  const back = { station: move.from, leads: move.led, placedBy: nextMove(staff) };

  return {
    staff: staff.map((one) => (one.id === move.id ? { ...one, ...back } : one)),
    refused: null,
  };
}

export function coveredWords(name: string, station: string): string {
  return `${name} is on ${station}.`;
}

export function undoneWords(name: string, station: string | null): string {
  return station == null ? `${name}. ${WORDS.onNoStation}.` : coveredWords(name, station);
}

export function refusedWords(refusal: UndoRefusal, name: string): string {
  return refusal === 'newLead'
    ? 'Not undone. The previous station has a new lead, so the move stands.'
    : `Not undone. ${name} was moved again, so the latest move stands.`;
}

function lateWords(late: number): string {
  return `${durationWords(late)} late`;
}

function stationsRow(nobodyOn: DayFacts['nobodyOn'], covers: boolean): NeedRow | null {
  const [only] = nobodyOn;
  if (only == null) return null;
  const row = { key: 'stations', tone: 'ruby' as const, mark: 'nobody' as const };

  return nobodyOn.length === 1
    ? {
        ...row,
        title: `Nobody on ${only.station}`,
        line: `${only.due.name} · ${lateWords(only.due.late)}`,
        heard: `Nobody on ${only.station}. ${only.due.name} is ${durationHeard(only.due.late)} late.`,
        to: 'whosHere',
        ...(covers ? { cover: only.station } : {}),
      }
    : {
        ...row,
        title: `Nobody on ${nobodyOn.length} stations`,
        line: named(nobodyOn.map((one) => one.station)),
        heard: `Nobody on ${nobodyOn.length} stations: ${named(nobodyOn.map((one) => one.station))}.`,
        to: 'stations',
      };
}

/** Somebody named under a station is left out of this row and of its count, by id: two people may share a name. */
function notHereRow({ nobodyOn, notHere }: DayFacts): NeedRow | null {
  const under = nobodyOn.length === 1 ? nobodyOn[0]?.due.id : undefined;
  const others = notHere.filter((one) => one.id !== under);
  const row = {
    key: 'notHere',
    tone: 'topaz' as const,
    mark: 'clock' as const,
    to: 'whosHere' as const,
  };
  const [first] = others;
  if (first == null) return null;

  if (others.length === 1)
    return {
      ...row,
      title: `${first.name} not here yet`,
      line: lateWords(first.late),
      heard: `${first.name} is not here yet, ${durationHeard(first.late)} late.`,
    };
  if (others.length === 2) {
    const names = named(others.map((one) => one.name));
    return { ...row, title: '2 not here yet', line: names, heard: `2 not here yet: ${names}.` };
  }

  const late = others.filter((one) => one.late > 0);
  const longest = Math.max(0, ...late.map((one) => one.late));
  const title = `${others.length} not here yet`;
  if (late.length === 0) return { ...row, title, line: null, heard: `${title}.` };
  const many = `${late.length} ${late.length === 1 ? 'is' : 'are'} late, the longest by`;

  return {
    ...row,
    title,
    line: `${many} ${durationWords(longest)}`,
    heard: `${title}. ${many} ${durationHeard(longest)}.`,
  };
}

function missedRow(missed: DayFacts['missed'], zone: string): NeedRow | null {
  const [only] = missed;
  if (only == null) return null;
  const row = {
    key: 'missed',
    tone: 'topaz' as const,
    mark: 'missed' as const,
    to: 'whosHere' as const,
  };
  if (missed.length > 1) {
    const title = `${missed.length} didn’t clock in`;
    return { ...row, title, line: 'Their shifts have ended', heard: `${title}.` };
  }

  const title = `${only.name} didn’t clock in`;
  const line = `${only.job} · ${timeWords(only.starts, zone)} to ${timeWords(only.ends, zone)}`;

  return { ...row, title, line, heard: `${title}. ${line}.` };
}

export function dayNeeds(facts: DayFacts, reader: Reader, zone: string): Needs {
  const seat: NeedRow | null =
    facts.unseated === 0 || !reader.seating
      ? null
      : {
          key: 'unseated',
          tone: 'topaz',
          mark: 'seat',
          title: `${facts.unseated} without a seat`,
          line: `Of ${facts.coming} coming`,
          heard: `${facts.unseated} without a seat.`,
          to: 'seating',
        };
  const rows = [
    stationsRow(facts.nobodyOn, reader.covers),
    notHereRow(facts),
    seat,
    missedRow(facts.missed, zone),
    facts.waiting === 0 || !reader.messages ? null : messagesRow(facts.waiting),
  ].filter((row) => row != null);

  return { rows, count: rows.length, failed: null };
}

const KINDS_SHOWN = 3;

export function shownNeeds(
  stage: Stage,
  rows: readonly NeedRow[],
  all: boolean,
): { rows: readonly NeedRow[]; showAll: number | null } {
  const over = stage === 'day' && rows.length > KINDS_SHOWN && !all;

  return { rows: over ? rows.slice(0, KINDS_SHOWN) : rows, showAll: over ? rows.length : null };
}

export function showAllWords(total: number): string {
  return `Show all ${total}`;
}

export function showAllHeard(shown: number, total: number): string {
  return `${showAllWords(total)}. ${shown} of ${total} shown. Expands this list.`;
}

export function needsTone(rows: readonly NeedRow[]): Tone {
  if (rows.some((row) => row.tone === 'ruby')) return 'ruby';
  return rows.some((row) => row.tone === 'topaz') ? 'topaz' : 'violet';
}

export interface Figure {
  key: string;
  label: string;
  value: string;
  suffix?: string;
  line: string | null;
  to: Destination | null;
}

export function figureLines(figures: readonly Figure[], pairs: boolean): (readonly Figure[])[] {
  return pairs && figures.length > 2 ? [figures.slice(0, 2), figures.slice(2)] : [figures];
}

export const LARGER_TEXT = 1.35;
const FIGURES_BECOME_ROWS = 1.3;

/** What the long name's page multiplies its words by, so they stand at LARGER_TEXT, or at the device's own size where that is larger. */
export function largerTextGrowth(fontScale: number): number {
  return Math.max(LARGER_TEXT, fontScale) / fontScale;
}

export function figuresAreRows(textScale: number, phone: boolean): boolean {
  return phone && textScale >= FIGURES_BECOME_ROWS;
}

/** Whether an iPad on its side lays the cover out as it does upright, the name over the rest, so that larger words have the cover's width. */
export function coverIsStacked(textScale: number): boolean {
  return textScale >= FIGURES_BECOME_ROWS;
}

export interface Run {
  now: string | null;
  ends: string | null;
  next: string | null;
  nextAt: string | null;
  behind: number;
}

export function runLeft(run: Run, now: string): string | null {
  return run.now == null || run.ends == null ? null : `${minutesLeft(now, run.ends)} min left`;
}

export function heardRun(run: Run, now: string, zone: string): string {
  const left = runLeft(run, now);

  return [
    'Run of show',
    run.now == null ? null : `Now: ${[run.now, left].filter((part) => part != null).join(', ')}`,
    run.next == null
      ? null
      : `Next: ${run.next}${run.nextAt == null ? '' : ` at ${timeWords(run.nextAt, zone)}`}`,
  ]
    .filter((part) => part != null)
    .join('. ');
}

export type Section =
  'setUp' | 'needs' | 'thanks' | 'run' | 'service' | 'went' | 'coming' | 'guests';

export const SECTIONS: Record<
  Stage,
  { phone: readonly Section[]; left: readonly Section[]; right: readonly Section[] }
> = {
  setup: { phone: ['setUp', 'coming'], left: ['setUp'], right: ['coming'] },
  planning: { phone: ['needs', 'coming', 'guests'], left: ['needs', 'guests'], right: ['coming'] },
  day: {
    phone: ['needs', 'run', 'service', 'coming'],
    left: ['needs', 'run'],
    right: ['service', 'coming'],
  },
  finished: { phone: ['thanks', 'went', 'coming'], left: ['thanks', 'went'], right: ['coming'] },
};

export const DOORS = ['people', 'about', 'settings'] as const;

export type Door = (typeof DOORS)[number];

export function settingsLine(reader: Reader): string {
  return reader.edits ? WORDS.settingsManages : WORDS.settingsReads;
}

export const DESTINATIONS = {
  coming: { title: 'Guests', opens: 'Guests, filtered to Coming' },
  noReply: { title: 'Guests', opens: 'Guests, filtered to No reply' },
  guests: { title: 'Guests', opens: 'Guests' },
  menu: { title: 'Menu', opens: 'Menu' },
  seating: { title: 'Seating', opens: 'Seating' },
  messages: { title: 'Messages', opens: 'Messages' },
  schedule: { title: 'Schedule', opens: 'Schedule' },
  staff: { title: 'Staff', opens: 'Staff' },
  people: { title: 'People', opens: 'People' },
  budget: { title: 'Budget', opens: 'Budget' },
  reports: { title: 'Reports', opens: 'Reports' },
  checkIn: { title: 'Check-in', opens: 'Check-in' },
  whosHere: { title: 'Who’s here', opens: 'Who’s here' },
  stations: { title: 'Who’s here', opens: 'Who’s here, by station' },
  allDates: { title: 'All dates', opens: 'All dates' },
  runOfShow: { title: 'Run of show', opens: 'the run of show' },
  floor: { title: 'Floor', opens: 'Service, on Floor' },
  kitchen: { title: 'Kitchen station', opens: 'the station picker' },
  serviceWent: { title: 'How service went', opens: 'How service went' },
  hours: { title: 'Hours worked', opens: 'Hours worked, in Staff' },
  duplicate: { title: 'Duplicate', opens: 'the Duplicate flow' },
  assistant: { title: 'Assistant', opens: 'the Assistant' },
  bell: { title: 'Notifications', opens: 'this event’s notifications' },
  dates: { title: 'Dates', opens: 'the dates form' },
  hosts: { title: 'Hosts', opens: 'the hosts form' },
  venue: { title: 'Venue', opens: 'the venue form' },
  replyBy: { title: 'Reply by', opens: 'the Reply by form' },
  makeLive: { title: 'Make live', opens: 'the Make live check' },
  thanks: { title: 'A thank-you', opens: 'the thank-you form' },
  edit: { title: 'Edit', opens: 'the event form' },
  share: { title: 'Share', opens: 'the share sheet' },
} as const satisfies Record<string, { title: string; opens: string }>;

export type Destination = keyof typeof DESTINATIONS;

export function destinationOf(name: string | undefined): Destination | null {
  return name != null && Object.hasOwn(DESTINATIONS, name) ? (name as Destination) : null;
}

/** No other demo shows these events with these numbers, so a row opens the page that says what the product opens. The one exception is Service during dinner, which has this wedding's own state in the Service demo. */
export function hrefOf(to: Destination, service: string | null): string {
  return to === 'floor' && service != null
    ? `/demo/service-room?state=${service}`
    : `/demo/overview-stages-to?what=${to}`;
}

export function heardFigure(figure: Figure): string {
  const said = [figure.value, figure.suffix, figure.line].filter((part) => part != null).join(' ');
  const opens = figure.to == null ? '' : ` Opens ${DESTINATIONS[figure.to].title}`;

  return `${figure.label}: ${said}.${opens}`;
}

export function heardNeed(row: NeedRow): string {
  return row.to == null ? row.heard : `${row.heard} Opens ${DESTINATIONS[row.to].opens}`;
}

export function opensSentence(to: Destination): string {
  return `In the product, this opens ${DESTINATIONS[to].opens} for the same event.`;
}

export function doorHref(door: Door, state: StageState): string {
  return `/demo/overview-stages-page?page=${door}&state=${state}`;
}

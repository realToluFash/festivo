import { daysBetween, wallDay, wallDayNumber } from '@soirely/domain';

import type { AreaKey } from '../events/EventsSample.ts';
import { daysFrom } from '../../kit/today.ts';
import { type UndoRefusal, W } from '../whosHere/WhosHereModel.ts';
import { stacks } from './overviewStagesFit.ts';

export const STAGE_STATES = [
  'setup',
  'setupNoHost',
  'setupEnded',
  'setupEndedNoHost',
  'setupEndedView',
  'setupEndedAsked',
  'setupTobe',
  'setupLongWord',
  'setupNameKept',
  'setupNameGoes',
  'makeLive',
  'makeLive200',
  'makeLiveLongWord',
  'makeLiveMaking200',
  'makeLiveFails',
  'makeLiveFailed200',
  'makeLiveRenames',
  'makeLiveRenamed200',
  'makeLiveTaken',
  'makeLiveByOther',
  'makeLiveByOther200',
  'makeLiveHostGoes',
  'makeLiveHostGone',
  'makeLiveEnds',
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
  'daySameAll',
  'dayCoverLead',
  'dayVacated',
  'dayVacatedStale',
  'dayLongLate',
  'dayCoverOpen',
  'dayCoverLong',
  'dayNarrow',
  'dayNarrowCoverOffline',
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
  id: string;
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

/** The area a reader cannot read is left out of the sidebar, the bar of areas and More. */
export function hiddenArea(reader: Reader): AreaKey | undefined {
  if (!reader.budget) return 'budget';

  return reader.seating ? undefined : 'seating';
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

export const EVENTS_HREF = '/demo/overview-stages-events';

/** An event opened again from the visit's list: its Overview as the visit left it, where a state's own link starts the visit again. */
export function eventHref(id: string): string {
  return `/demo/overview-stages?event=${encodeURIComponent(id)}`;
}

export type Stage = 'setup' | 'planning' | 'day' | 'finished';

export interface Dated {
  draft: boolean;
  paused?: boolean;
  calledOff?: boolean;
  startsAt: string;
  endsAt: string;
  zone: string;
}

/** The one place the day ends: On the day runs from the start until the end, and the event is Finished from the end's own instant, as the app's phase is. */
export function stageOf(event: Omit<Dated, 'zone'>, now: string): Stage {
  const at = Date.parse(now);
  if (event.draft) return 'setup';
  if (event.calledOff === true) return 'finished';
  if (at < Date.parse(event.startsAt)) return 'planning';
  return at < Date.parse(event.endsAt) ? 'day' : 'finished';
}

export type PillMark = 'draft' | 'live' | 'paused' | 'now' | 'finished' | 'calledOff';

export interface Pill {
  word: string;
  mark?: PillMark;
}

/** The cover's status and how far off the event is, with calendar days counted in the event's own time zone, never the device's. */
export function coverPills(event: Dated, now: string): Pill[] {
  const stage = stageOf(event, now);
  if (event.calledOff === true) return [{ word: 'Called off', mark: 'calledOff' }];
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
    : event.paused === true
      ? { word: 'Paused', mark: 'paused' }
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

/** The days one called off had been planned for. No hour of them came. */
export function plannedWords(event: Pick<Dated, 'startsAt' | 'endsAt' | 'zone'>): string {
  return `Planned for ${whenWords(event).split(' · ')[0]}`;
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
  noLead: 'No lead',
  stationNoLead: 'This station has no lead.',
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
  /** The line's two facts, where it is two: they part at the dot when they no longer share a line. */
  parts?: readonly [string, string];
  /** Past its day, which its first fact says in heavier ink. */
  late?: boolean;
  warn?: string;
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

const REPLIES = [
  { key: 'coming', word: 'Coming' },
  { key: 'maybe', word: 'Not sure yet' },
  { key: 'noReply', word: 'No reply' },
  { key: 'held', word: 'Held' },
  { key: 'notComing', word: 'Not coming' },
] as const;

export type ReplyKey = (typeof REPLIES)[number]['key'];

export function repliesShown(
  guests: Readonly<Record<ReplyKey, number>>,
): readonly { key: ReplyKey; word: string; count: number }[] {
  return REPLIES.map((one) => ({ ...one, count: guests[one.key] }));
}

const ON_THE_WEB = 'on the web';

function inviteRow(guests: Listed): NeedRow {
  const title = 'Send invitations';
  const list = listWords(guests);
  const line = `${list} · ${ON_THE_WEB}`;

  return {
    key: 'invite',
    tone: 'violet',
    mark: 'mail',
    title,
    line,
    parts: [list, ON_THE_WEB],
    heard: `${title}. ${line}.`,
    to: null,
  };
}

function dueWords(due: string, late: number): string {
  if (late > 0) return `${late} ${late === 1 ? 'day' : 'days'} overdue`;

  return late === 0 ? 'Due today' : `Due ${dayWords(due)}`;
}

export function planningNeeds(input: {
  guests: Listed;
  waiting: number | null;
  tasks: readonly Task[];
  replyBy: string | null;
  reader: Reader;
  today: string;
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
      const days = daysBetween(task.due, input.today);
      const late = days > 0;
      const due = dueWords(task.due, days);
      const line = `${due} · ${ON_THE_WEB}`;

      return {
        key: task.key,
        tone: late ? ('topaz' as const) : ('violet' as const),
        mark: late ? ('clock' as const) : ('flag' as const),
        late,
        title: task.title,
        line,
        parts: [due, ON_THE_WEB] as const,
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

export interface MovedOff {
  station: string;
  to: string;
  at: string;
  by: number;
  led: boolean;
  emptied: boolean;
}

export interface Staffer {
  id: string;
  name: string;
  job: string;
  station: string | null;
  /** The station they were on before any Cover move: the place that is theirs. */
  home: string | null;
  placedBy: number | null;
  leads: string | null;
  starts: string;
  ends: string;
  here: boolean;
  left: boolean;
  movedOff: readonly MovedOff[];
}

export interface Named {
  seen: string;
  heard: string;
}

/** How each person on a roster is named, in sight and aloud: the name alone where nobody shares it, then the job, then the station where that tells two of one name and job apart, then their number in roster order. A person with no job on the roster is numbered among everybody of the name. */
export function staffNames(staff: readonly Staffer[]): ReadonlyMap<string, Named> {
  return new Map(
    staff.map((one): [string, Named] => {
      const named = staff.filter((other) => other.name === one.name);
      if (named.length === 1) return [one.id, { seen: one.name, heard: one.name }];
      const told = one.job === '' ? [numbered(one, named)] : [one.job, ...apart(one, named)];

      return [
        one.id,
        { seen: `${one.name} (${told.join(', ')})`, heard: [one.name, ...told].join(', ') },
      ];
    }),
  );
}

function apart(one: Staffer, named: readonly Staffer[]): readonly string[] {
  const alike = named.filter((other) => other.job === one.job);
  if (alike.length === 1) return [];
  const { station } = one;

  return station != null && alike.filter((other) => other.station === station).length === 1
    ? [station]
    : [numbered(one, alike)];
}

function numbered(one: Staffer, among: readonly Staffer[]): string {
  return `person ${among.indexOf(one) + 1} of ${among.length}`;
}

export function nameOf(staff: readonly Staffer[], id: string): Named {
  return staffNames(staff).get(id) ?? { seen: '', heard: '' };
}

export function asSubject(heard: string): string {
  return heard.includes(',') ? `${heard},` : heard;
}

export interface Absent {
  id: string;
  name: string;
  heard: string;
  late: number;
}

export interface Missed {
  id: string;
  name: string;
  heard: string;
  job: string;
  starts: string;
  ends: string;
}

export interface Vacancy {
  station: string;
  due: Absent | null;
  moved: { name: string; heard: string; to: string; at: string; noLead: boolean } | null;
}

export interface DayFacts {
  nobodyOn: readonly Vacancy[];
  notHere: readonly Absent[];
  missed: readonly Missed[];
  unseated: number;
  coming: number;
  waiting: number;
}

const DUE_SOON_MS = 15 * 60_000;

function awayNow(staff: readonly Staffer[], now: string): Staffer[] {
  const at = Date.parse(now);

  return staff.filter(
    (one) => !one.here && !one.left && Date.parse(one.starts) <= at + DUE_SOON_MS,
  );
}

function dueNow(staff: readonly Staffer[], now: string): Absent[] {
  const names = staffNames(staff);

  return awayNow(staff, now)
    .filter((one) => Date.parse(now) < Date.parse(one.ends))
    .sort((one, other) => one.name.localeCompare(other.name))
    .map((one) => ({
      id: one.id,
      name: names.get(one.id)?.seen ?? one.name,
      heard: names.get(one.id)?.heard ?? one.name,
      late: minutesSince(now, one.starts),
    }));
}

/** The stations with nobody here, each once: one that a Cover move left with nobody, the latest such move first, until somebody here is on it again; then one that somebody due and not here leaves with nobody. A station nobody is due on, which no move emptied, is not one. */
export function vacancies(staff: readonly Staffer[], now: string): readonly Vacancy[] {
  const names = staffNames(staff);
  const manned = new Set(staff.filter((one) => one.here).map((one) => one.station));
  const led = new Set(staff.map((one) => one.leads));
  const lost = new Set(
    staff.flatMap((one) => one.movedOff.filter((off) => off.led).map((off) => off.station)),
  );
  const found = new Map<string, Vacancy>();
  const moves = staff
    .flatMap((one) => one.movedOff.map((off) => ({ one, off })))
    .filter(({ off }) => off.emptied && !manned.has(off.station))
    .sort((move, other) => other.off.by - move.off.by);
  for (const { one, off } of moves)
    if (!found.has(off.station))
      found.set(off.station, {
        station: off.station,
        due: null,
        moved: {
          name: names.get(one.id)?.seen ?? one.name,
          heard: names.get(one.id)?.heard ?? one.name,
          to: off.to,
          at: off.at,
          noLead: lost.has(off.station) && !led.has(off.station),
        },
      });
  for (const due of dueNow(staff, now)) {
    const station = staff.find((one) => one.id === due.id)?.station;
    if (station == null || manned.has(station)) continue;
    const moved = found.get(station);
    if (moved == null) found.set(station, { station, due, moved: null });
    else if (moved.due == null) found.set(station, { ...moved, due });
  }

  return [...found.values()];
}

/** Who is missing now, by person, counted as Who’s here counts them: due and not here, the stations with nobody, and a shift that ended with no clock-in. */
export function staffFacts(
  staff: readonly Staffer[],
  now: string,
): Pick<DayFacts, 'nobodyOn' | 'notHere' | 'missed'> {
  const names = staffNames(staff);

  return {
    nobodyOn: vacancies(staff, now),
    notHere: dueNow(staff, now),
    missed: awayNow(staff, now)
      .filter((one) => Date.parse(one.ends) <= Date.parse(now))
      .map(({ id, name, job, starts, ends }) => ({
        id,
        name: names.get(id)?.seen ?? name,
        heard: names.get(id)?.heard ?? name,
        job,
        starts,
        ends,
      })),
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

/** Somebody here on a station that is not their own, put there by Cover. Back on their own station, by Undo or by another move, they stand in for nobody. */
export function standsIn(one: Staffer): boolean {
  return one.here && one.station != null && one.station !== one.home;
}

/** A move is remembered on the person by the station they left, with whether it left that station with nobody here. */
export function cover(
  staff: readonly Staffer[],
  id: string,
  station: string,
  at: string,
): { staff: readonly Staffer[]; move: Move } | null {
  const person = staff.find((one) => one.id === id);
  if (person == null || !person.here || person.station === station) return null;
  const number = nextMove(staff);
  const from = person.station;
  const emptied = !staff.some((one) => one.here && one.id !== id && one.station === from);
  const off =
    from == null
      ? []
      : [{ station: from, to: station, at, by: number, led: person.leads === from, emptied }];
  const placed = {
    station,
    leads: null,
    placedBy: number,
    movedOff: [...person.movedOff, ...off],
  };

  return {
    staff: staff.map((one) => (one.id === id ? { ...one, ...placed } : one)),
    move: { id, number, from: person.station, to: station, led: person.leads },
  };
}

export function undoCover(
  staff: readonly Staffer[],
  move: Move,
): { staff: readonly Staffer[]; refused: UndoRefusal | null } {
  const person = staff.find((one) => one.id === move.id);
  if (person?.placedBy !== move.number) return { staff, refused: 'movedAgain' };
  if (move.led != null && staff.some((one) => one.leads === move.led))
    return { staff, refused: 'newLead' };
  const back = {
    station: move.from,
    leads: move.led,
    placedBy: nextMove(staff),
    movedOff: person.movedOff.filter((off) => off.by !== move.number),
  };

  return {
    staff: staff.map((one) => (one.id === move.id ? { ...one, ...back } : one)),
    refused: null,
  };
}

export function coveredWords(name: string, station: string): string {
  return `${name} is on ${station}.`;
}

export function lateWords(late: number): string {
  return `${durationWords(late)} late`;
}

function stationsRow(
  nobodyOn: DayFacts['nobodyOn'],
  covers: boolean,
  zone: string,
): NeedRow | null {
  const [only] = nobodyOn;
  if (only == null) return null;
  const row = { key: 'stations', tone: 'ruby' as const, mark: 'nobody' as const };
  const title = `Nobody on ${only.station}`;
  const covered = covers ? { cover: only.station } : {};
  if (nobodyOn.length > 1) {
    const stations = named(nobodyOn.map((one) => one.station));

    return {
      ...row,
      title: `Nobody on ${nobodyOn.length} stations`,
      line: stations,
      heard: `Nobody on ${nobodyOn.length} stations: ${stations}.`,
      to: 'stations',
    };
  }
  if (only.moved != null) {
    const { name, heard, to, at, noLead } = only.moved;
    const moved = `was moved to ${to} at ${timeWords(at, zone)}`;

    return {
      ...row,
      title,
      line: `${name} ${moved}`,
      ...(noLead ? { warn: WORDS.noLead } : {}),
      heard: `${title}. ${asSubject(heard)} ${moved}.${noLead ? ` ${WORDS.stationNoLead}` : ''}`,
      to: 'station',
      ...covered,
    };
  }
  if (only.due == null) return null;
  const late = lateWords(only.due.late);

  return {
    ...row,
    title,
    line: `${only.due.name} · ${late}`,
    parts: [only.due.name, late],
    heard: `${title}. ${asSubject(only.due.heard)} is ${durationHeard(only.due.late)} late.`,
    to: 'station',
    ...covered,
  };
}

/** Somebody named under a station is left out of this row and of its count, by id: two people may share a name. */
function notHereRow({ nobodyOn, notHere }: DayFacts): NeedRow | null {
  const [station] = nobodyOn;
  const under = nobodyOn.length === 1 && station?.moved == null ? station?.due?.id : undefined;
  const others = notHere.filter((one) => one.id !== under);
  const row = {
    key: 'notHere',
    tone: 'topaz' as const,
    mark: 'clock' as const,
    to: 'whosHere' as const,
  };
  const [first, second] = others;
  if (first == null) return null;

  if (second == null)
    return {
      ...row,
      title: `${first.name} not here yet`,
      line: lateWords(first.late),
      heard: `${asSubject(first.heard)} is not here yet, ${durationHeard(first.late)} late.`,
    };
  if (others.length === 2)
    return {
      ...row,
      title: '2 not here yet',
      line: named([first.name, second.name]),
      heard: `2 not here yet: ${named([asSubject(first.heard), second.heard])}.`,
    };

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

  const shift = `${timeWords(only.starts, zone)} to ${timeWords(only.ends, zone)}`;
  const line = `${only.job} · ${shift}`;

  return {
    ...row,
    title: `${only.name} didn’t clock in`,
    line,
    parts: [only.job, shift],
    heard: `${asSubject(only.heard)} didn’t clock in. ${line}.`,
  };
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
    stationsRow(facts.nobodyOn, reader.covers, zone),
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
  return stacks(textScale) || (phone && textScale >= FIGURES_BECOME_ROWS);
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
  'standing' | 'setUp' | 'needs' | 'thanks' | 'run' | 'service' | 'went' | 'coming' | 'guests';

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

/** One called off has nothing left to do. On a tablet its notice stands beside Coming up. */
export const CALLED_OFF_SECTIONS: (typeof SECTIONS)[Stage] = {
  phone: ['coming'],
  left: ['standing'],
  right: ['coming'],
};

export const DOORS = ['people', 'about', 'settings'] as const;

export type Door = (typeof DOORS)[number];

export function settingsLine(reader: Reader): string {
  return reader.edits ? WORDS.settingsManages : WORDS.settingsReads;
}

export const DESTINATIONS = {
  overview: { title: 'Overview', opens: 'Overview' },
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
  station: { title: 'Who’s here', opens: 'Who’s here' },
  whosPeople: { title: 'Who’s here', opens: 'Who’s here, on People' },
  whosHours: { title: 'Who’s here', opens: 'Who’s here, on Hours' },
  staffSearch: { title: 'Who’s here', opens: 'Who’s here, searched' },
  addStaff: { title: 'Add staff', opens: 'the Add staff form' },
  door: { title: 'Someone’s at the door', opens: 'the form for somebody at the door' },
  call: { title: 'Call', opens: 'the phone, with their number' },
  addMobile: { title: 'Add a mobile number', opens: 'the mobile number form' },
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

/** The page that says what the product opens, where no other demo shows these events with these numbers. Service during dinner has this wedding's own state in the Service demo. */
export function hrefOf(to: Destination, service: string | null, event?: string): string {
  const kept = event == null ? '' : `&event=${encodeURIComponent(event)}`;
  if (to !== 'floor' || service == null) return `/demo/overview-stages-to?what=${to}${kept}`;

  return `/demo/service-room?state=${service}${kept}`;
}

export function heardFigure(figure: Figure): string {
  const said = [figure.value, figure.suffix, figure.line].filter((part) => part != null).join(' ');
  const opens = figure.to == null ? '' : ` Opens ${DESTINATIONS[figure.to].title}`;

  return `${figure.label}: ${said}.${opens}`;
}

export function heardNeed(row: NeedRow): string {
  return row.to == null ? row.heard : `${row.heard} Opens ${DESTINATIONS[row.to].opens}.`;
}

export function opensSentence(to: Destination, event = 'the same event'): string {
  return `In the product, this opens ${DESTINATIONS[to].opens} for ${event}.`;
}

export function doorHref(
  door: Door,
  state: StageState,
  event: string | null = null,
  language = 'en',
): string {
  const named = event == null ? '' : `&event=${encodeURIComponent(event)}`;

  const words = language === 'en' ? '' : `&words=${language}`;

  return `/demo/overview-stages-page?page=${door}&state=${state}${named}${words}`;
}

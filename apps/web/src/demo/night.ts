import {
  type Change,
  type Place,
  type Slot,
  MW,
  choose,
  reorder,
  restoreOrder,
  undone,
} from './runMove.ts';
import { writtenTime } from './clock.ts';
import type { DemoLink } from './settings.ts';

/** The night screen (sc-3895, RunOfShow.dc.html's night frames on page e33): Now, Next and Later for one track, the presses, and every state the board's Tweak draws. Times are minutes from 05:00 on the event's first day. */
export const NIGHT_EVENT_NAME = 'Adaeze & Tunde’s wedding';

export type Phase = 'waiting' | 'now' | 'done' | 'skipped';

export interface NightItem {
  id: string;
  planned: number;
  title: string;
  /** Minutes, or null when the schedule sets no length. */
  length: number | null;
  owner: string | null;
  phase: Phase;
  started?: number;
  ended?: number;
  /** sc-3898: the name of the menu course this item is linked to. */
  course?: string;
  fixed?: boolean;
}

export interface NightTrack {
  id: string;
  place: string;
  day: number;
  items: readonly NightItem[];
}

/** A losing replay: who won and when, from the 409's `superseded_by`, or, when it names nobody, the 409's own words. */
export type Lost =
  { title: string; by: string; at: number } | { title: string; by: null; said: string };

export interface Night {
  clock: number;
  today: number;
  tracks: readonly NightTrack[];
  online: boolean;
  queued: number;
  age: number;
  lost: Lost | null;
  said: string;
  manage: boolean;
  eventsManage: boolean;
  happening: boolean;
  laterDayHasItems: boolean;
}

export const NW = {
  title: 'Run of show',
  courseTag: (name: string) => `Course · ${name}`,
  now: 'Now',
  next: 'Next',
  later: 'Later',
  laterNote: 'Times are expected, not planned',
  done: 'Done',
  skip: 'Skip',
  startNow: 'Start now',
  move: 'Move',
  leaveIt: 'Leave it',
  finishFirst: 'Finish the current item first',
  nothingOn: 'Nothing is on',
  noLength: 'No length set',
  noOwner: 'No owner',
  onTime: 'On time',
  notStarted: 'Not started',
  skipped: 'Skipped',
  everything: 'That’s everything.',
  endNow: 'End now',
  tryNow: 'Try now',
  failed: 'The run of show did not load.',
  tryAgain: 'Try again',
  dismiss: 'Dismiss',
  viewOnly: 'View only',
  viewOnlyLine: 'You can follow the run of show here, but not change it.',
  loading: 'Loading the run of show',
  nothingToday: '[Nothing is planned for today.]',
  openSchedule: '[Open the Schedule]',
  addedOnWeb: '[Items are added on the Schedule, on the web.]',
  nothingElse: (place: string) => `[Nothing else is planned for ${place}.]`,
  schedule: 'Schedule',
  live: 'Live · updated just now',
  sent: 'Connected. Presses sent.',
  readOutNote: 'Read out, polite',
  demoOnly:
    'Demo only: each press moves the sample clock on a minute, so elapsed and expected times move.',
  tenLater: 'Ten minutes later',
} as const;

const DAY = 24 * 60;
const WEEKDAYS = [5, 6, 0];

/** Minutes from 05:00 on the first event day: `at('00:30')` is the first night's 00:30, `at('09:10', 1)` the next morning. */
export function at(hhmm: string, day = 0): number {
  const minutes = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) - 5 * 60;

  return day * DAY + ((minutes + DAY) % DAY);
}

function wallOf(minutes: number): { day: number; hour: number; minute: number } {
  const wall = minutes + 5 * 60;

  return {
    day: Math.floor(wall / DAY),
    hour: Math.floor((wall % DAY) / 60),
    minute: wall % 60,
  };
}

export function timeIn(locale: string, minutes: number): string {
  const { hour, minute } = wallOf(minutes);

  return writtenTime(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, locale);
}

export function weekdayIn(locale: string, day: number): string {
  const sunday = Date.UTC(2026, 10, 15);
  const weekday = WEEKDAYS[day] ?? 5;

  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    sunday + weekday * DAY * 60_000,
  );
}

export function minutesWord(minutes: number): string {
  return minutes < 60
    ? `${minutes} min`
    : minutes % 60 === 0
      ? `${minutes / 60} h`
      : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function inOrder(items: readonly NightItem[]): NightItem[] {
  return [...items].sort((a, b) => a.planned - b.planned);
}

/** sc-1404's rules: a not-started item is expected at the latest of its planned start, the expected end of the item before it and now. Skipped takes no time, no length counts as 0, and items passed over by an out-of-order start move nothing after them. */
export function expectedStarts(items: readonly NightItem[], clock: number): Map<string, number> {
  const ordered = inOrder(items);
  const lastStarted = ordered.reduce(
    (last, item, index) => (item.phase === 'now' || item.phase === 'done' ? index : last),
    -1,
  );
  const starts = new Map<string, number>();
  let end = 0;

  ordered.forEach((item, index) => {
    const length = item.length ?? 0;

    if (item.phase === 'skipped') return;
    if (item.phase === 'done') {
      end = item.ended ?? (item.started ?? item.planned) + length;
      return;
    }
    if (item.phase === 'now') {
      end = Math.max((item.started ?? item.planned) + length, clock);
      return;
    }

    const start = Math.max(item.planned, end, clock);

    starts.set(item.id, start);
    if (index > lastStarted) end = start + length;
  });

  return starts;
}

export type Mark = 'done' | 'skipped' | 'notStarted';

export interface LaterRow {
  item: NightItem;
  mark: Mark;
  time: string | null;
}

export type Header =
  { kind: 'onTime' } | { kind: 'behind'; minutes: number } | { kind: 'finished' };

export interface Elapsed {
  words: string;
  over: boolean;
  share: number | null;
}

export interface Finished {
  sentence: string | null;
  workedOut: string | null;
  endNow: boolean;
}

export interface TrackView {
  track: NightTrack;
  label: string;
  now: NightItem | null;
  nowBefore: string | null;
  elapsed: Elapsed | null;
  lastFinished: string | null;
  next: { item: NightItem; planned: string; expected: string | null } | null;
  later: LaterRow[];
  header: Header;
  sub: string;
  finished: Finished | null;
}

export function pickerTracks(night: Night): NightTrack[] {
  return [
    ...night.tracks.filter((track) => track.day === night.today),
    ...night.tracks.filter(
      (track) => track.day < night.today && track.items.some((item) => item.phase === 'now'),
    ),
  ];
}

export function labelOf(track: NightTrack, night: Night, locale: string): string {
  return track.day === night.today
    ? track.place
    : `${track.place} · ${weekdayIn(locale, track.day)}`;
}

function isFinished(track: NightTrack): boolean {
  return track.items.every((item) => item.phase === 'done' || item.phase === 'skipped');
}

/** End now shows only once the event has nothing left to run and the viewer may end it (pm, 1 Nov, #25606). */
export function endNowShows(night: Night): boolean {
  return (
    pickerTracks(night).every(isFinished) &&
    !night.laterDayHasItems &&
    night.happening &&
    night.eventsManage &&
    night.manage
  );
}

export function finishedOf(track: NightTrack, night: Night, locale: string): Finished {
  const ran = track.items.filter((item) => item.phase === 'done');
  if (ran.length === 0) return { sentence: null, workedOut: null, endNow: endNowShows(night) };
  const last = inOrder(track.items)
    .filter((item) => item.phase !== 'skipped')
    .at(-1);
  const actual = Math.max(...ran.map((item) => item.ended ?? item.planned));
  const planned = last == null ? actual : last.planned + (last.length ?? 0);
  const delta = actual - planned;

  return {
    sentence:
      delta > 0
        ? `Finished ${delta} min behind plan.`
        : delta < 0
          ? `Finished ${-delta} min ahead of plan.`
          : 'Finished on plan.',
    workedOut: `Last item finished at ${timeIn(locale, actual)}, planned to finish at ${timeIn(locale, planned)}.`,
    endNow: endNowShows(night),
  };
}

export function trackView(night: Night, track: NightTrack, locale: string): TrackView {
  const ordered = inOrder(track.items);
  const starts = expectedStarts(track.items, night.clock);
  const now =
    ordered
      .filter((item) => item.phase === 'now')
      .sort((a, b) => (a.started ?? a.planned) - (b.started ?? b.planned))[0] ?? null;
  const next = ordered.find((item) => item.phase === 'waiting') ?? null;
  const after = next == null ? [] : ordered.slice(ordered.indexOf(next) + 1);
  const later = after
    .filter((item) => item !== now)
    .map<LaterRow>((item) => ({
      item,
      mark: item.phase === 'skipped' ? 'skipped' : item.phase === 'waiting' ? 'notStarted' : 'done',
      time:
        item.phase === 'skipped'
          ? null
          : item.phase === 'waiting'
            ? timeIn(locale, starts.get(item.id) ?? item.planned)
            : `started ${timeIn(locale, item.started ?? item.planned)}`,
    }));
  const passed =
    now == null
      ? null
      : ordered.find((item) => item.phase === 'waiting' && item.planned < now.planned);
  const nextAt = next == null ? null : (starts.get(next.id) ?? next.planned);
  const behind = next == null || nextAt == null ? 0 : nextAt - next.planned;
  const doneCount = track.items.filter((item) => item.phase === 'done').length;
  const lastRun = ordered.filter((item) => item.phase !== 'skipped').at(-1);
  const endsAt =
    lastRun == null
      ? null
      : lastRun.phase === 'waiting'
        ? (starts.get(lastRun.id) ?? lastRun.planned) + (lastRun.length ?? 0)
        : lastRun.phase === 'now'
          ? Math.max((lastRun.started ?? lastRun.planned) + (lastRun.length ?? 0), night.clock)
          : (lastRun.ended ?? lastRun.planned);
  const recent = ordered
    .filter((item) => item.phase === 'done' && item.ended != null)
    .sort((a, b) => (b.ended ?? 0) - (a.ended ?? 0))[0];
  const finished = now == null && next == null;

  return {
    track,
    label: labelOf(track, night, locale),
    now,
    nowBefore: passed == null ? null : `Started before ${passed.title}.`,
    elapsed: now == null ? null : elapsedOf(now, night.clock),
    lastFinished:
      recent == null ? null : `${recent.title} finished at ${timeIn(locale, recent.ended ?? 0)}.`,
    next:
      next == null
        ? null
        : {
            item: next,
            planned: timeIn(locale, next.planned),
            expected: nextAt === next.planned ? null : timeIn(locale, nextAt ?? next.planned),
          },
    later,
    header: finished
      ? { kind: 'finished' }
      : behind > 0
        ? { kind: 'behind', minutes: behind }
        : { kind: 'onTime' },
    sub: `${doneCount} of ${track.items.length} done${endsAt == null || finished ? '' : ` · ends about ${timeIn(locale, endsAt)}`}`,
    finished: finished ? finishedOf(track, night, locale) : null,
  };
}

export function elapsedOf(item: NightItem, clock: number): Elapsed {
  const ran = Math.max(0, clock - (item.started ?? item.planned));

  if (item.length == null) return { words: minutesWord(ran), over: false, share: null };
  if (ran > item.length)
    return { words: `+${minutesWord(ran - item.length)} over`, over: true, share: 1 };

  return { words: minutesWord(ran), over: false, share: item.length === 0 ? 1 : ran / item.length };
}

export function headerWords(header: Header): string | null {
  return header.kind === 'onTime'
    ? NW.onTime
    : header.kind === 'behind'
      ? `${minutesWord(header.minutes)} behind`
      : null;
}

export function nextSaid(next: NonNullable<TrackView['next']>): string {
  return next.expected == null ? next.planned : `${next.planned}, about ${next.expected}`;
}

export function queuedWords(count: number): string {
  return `${count} ${count === 1 ? 'press' : 'presses'} waiting to send.`;
}

/** Each press moves the sample clock on a minute, clears a losing replay's alert and, offline, adds to the count. */
function pressed(night: Night, tracks: readonly NightTrack[], said: string): Night {
  return {
    ...night,
    clock: night.clock + 1,
    tracks,
    lost: null,
    queued: night.online ? night.queued : night.queued + 1,
    said,
  };
}

function change(
  night: Night,
  trackId: string,
  itemId: string,
  to: (item: NightItem) => NightItem,
): NightTrack[] {
  return night.tracks.map((track) =>
    track.id !== trackId
      ? track
      : { ...track, items: track.items.map((item) => (item.id === itemId ? to(item) : item)) },
  );
}

function titleOf(night: Night, trackId: string, itemId: string): string {
  return (
    night.tracks.find((t) => t.id === trackId)?.items.find((i) => i.id === itemId)?.title ?? ''
  );
}

export function pressDone(night: Night, trackId: string, itemId: string): Night {
  const tracks = change(night, trackId, itemId, (item) => ({
    ...item,
    phase: 'done',
    ended: night.clock,
  }));
  const after = tracks.find((t) => t.id === trackId);
  const next = after == null ? null : inOrder(after.items).find((item) => item.phase === 'waiting');
  const title = titleOf(night, trackId, itemId);

  return pressed(
    night,
    tracks,
    next == null ? `${title} done.` : `${title} done. Next: ${next.title}.`,
  );
}

export function pressSkip(night: Night, trackId: string, itemId: string): Night {
  const tracks = change(night, trackId, itemId, (item) => {
    const { started: _started, ended: _ended, ...rest } = item;

    return { ...rest, phase: 'skipped' };
  });

  return pressed(night, tracks, `${titleOf(night, trackId, itemId)} skipped.`);
}

export function pressStart(night: Night, trackId: string, itemId: string): Night {
  const track = night.tracks.find((t) => t.id === trackId);

  if (track == null || track.items.some((item) => item.phase === 'now')) return night;

  const tracks = change(night, trackId, itemId, (item) => ({
    ...item,
    phase: 'now',
    started: night.clock,
  }));

  return pressed(night, tracks, `${titleOf(night, trackId, itemId)} started.`);
}

/** sc-3894: a track as Move reads it. Done, running and skipped items are started. */
export function slotsOf(track: NightTrack): Slot[] {
  return inOrder(track.items).map((item) => ({
    id: item.id,
    title: item.title,
    start: item.planned,
    length: item.length,
    fixed: item.fixed === true,
    started: item.phase !== 'waiting',
    ...(item.phase === 'now' ? { since: item.started ?? item.planned } : {}),
    ...(item.phase === 'done' && item.ended != null ? { ended: item.ended } : {}),
    ...(item.phase === 'skipped' ? { skipped: true } : {}),
  }));
}

/** sc-3894, #154583: the moved item deleted under an open Move. Move keeps its title, and its way out lands on the item that followed it on the track, else the one before it. */
export function goneOn(track: NightTrack, id: string): { title: string; back: string | null } {
  const slots = slotsOf(track);
  const at = slots.findIndex((slot) => slot.id === id);

  return {
    title: slots[at]?.title ?? '',
    back: (slots[at + 1] ?? slots[at - 1])?.id ?? null,
  };
}

export function withoutItem(tracks: readonly NightTrack[], id: string): NightTrack[] {
  return tracks.map((track) => ({
    ...track,
    items: track.items.filter((item) => item.id !== id),
  }));
}

/** A moved start stays on its track's event day, before 05:00 the next morning. */
export function fitsDay(day: number): (start: number) => boolean {
  return (start) => start >= day * DAY && start < (day + 1) * DAY;
}

function changesOnNight(track: NightTrack, id: string, place: Place): Change[] {
  const step = choose(slotsOf(track), id, place, fitsDay(track.day));

  return step.kind === 'places' || step.kind === 'deleted' ? [] : step.changes;
}

export function withChanges(
  tracks: readonly NightTrack[],
  trackId: string,
  changes: readonly Change[],
): NightTrack[] {
  return tracks.map((track) =>
    track.id !== trackId
      ? track
      : {
          ...track,
          items: track.items.map((item) => {
            const moved = changes.find((one) => one.id === item.id);

            return moved == null ? item : { ...item, planned: moved.to };
          }),
        },
  );
}

/** The 412's other side: someone made Cake cutting 30 minutes long after the list was shown. */
export function cakeLonger(tracks: readonly NightTrack[]): NightTrack[] {
  return tracks.map((track) => ({
    ...track,
    items: track.items.map((item) => (item.id === 'cake' ? { ...item, length: 30 } : item)),
  }));
}

/** The move's times, and its place in the order: directly after the item it is placed after, ahead of any that start when it does (pm, 12 Dec). */
function movedTracks(
  tracks: readonly NightTrack[],
  trackId: string,
  changes: readonly Change[],
  id: string,
  place: Place,
): NightTrack[] {
  return withChanges(tracks, trackId, changes).map((track) =>
    track.id !== trackId
      ? track
      : { ...track, items: reorder(inOrder(track.items), id, place, slotsOf(track)) },
  );
}

export function pressMove(
  night: Night,
  trackId: string,
  changes: readonly Change[],
  id: string,
  place: Place,
): Night {
  return pressed(night, movedTracks(night.tracks, trackId, changes, id, place), '');
}

export function pressUndoMove(
  night: Night,
  trackId: string,
  changes: readonly Change[],
  order: readonly string[] | null = null,
): Night {
  const tracks = withChanges(night.tracks, trackId, undone(changes)).map((track) =>
    track.id !== trackId || order == null
      ? track
      : { ...track, items: restoreOrder(track.items, order) },
  );

  return pressed(night, tracks, MW.undone);
}

export function tryNow(night: Night): Night {
  return { ...night, online: true, queued: 0, age: 0, said: NW.sent };
}

export function dismiss(night: Night): Night {
  return { ...night, lost: null };
}

type Plan = readonly [
  id: string,
  planned: string,
  title: string,
  length: number | null,
  owner: string | null,
];

const BALLROOM: readonly Plan[] = [
  ['arrive', '18:00', 'Guests arrive', 30, 'Tolu Bello'],
  ['dinner', '18:30', 'Dinner is served', 75, 'Ronke Alade'],
  ['speeches', '19:45', 'Speeches', 40, 'Ifeoma Nduka'],
  ['dance', '20:30', 'First dance', 15, null],
  ['cake', '20:45', 'Cake cutting', 20, 'Ada Nnaji'],
  ['set', '21:05', 'The band’s first set', 60, 'Kunle Ade'],
  ['bouquet', '22:05', 'Bouquet toss', 10, 'Sade Lawal'],
  ['dancing', '22:15', 'Dancing', null, null],
  ['lastSong', '00:15', 'Last song', 15, 'Ifeoma Nduka'],
];

const FOYER: readonly Plan[] = [
  ['booth', '19:00', 'Photo booth', 120, 'Sade Lawal'],
  ['bar', '23:30', 'Late bar', 60, 'Bola Ajayi'],
  ['carriages', '00:30', 'Carriages', 45, 'Bola Ajayi'],
];

const BRUNCH: readonly Plan[] = [
  ['brunch', '10:00', 'Brunch is served', 90, 'Ronke Alade'],
  ['toast', '11:30', 'Farewell toast', 10, 'Ifeoma Nduka'],
];

const GARDEN: readonly Plan[] = [['croquet', '11:00', 'Croquet on the lawn', 60, 'Sade Lawal']];

/** sc-3894's refusal: Sunrise set To the start pushes Breakfast rolls past 05:00. */
const TERRACE: readonly Plan[] = [
  ['firepit', '01:00', 'Fire pit', 60, 'Bola Ajayi'],
  ['rolls', '04:15', 'Breakfast rolls', 30, 'Ronke Alade'],
  ['sunrise', '04:45', 'Sunrise set', 60, 'Kunle Ade'],
];

type Marks = Readonly<Record<string, readonly [started: string, ended?: string] | 'skipped'>>;
type Courses = Readonly<Record<string, string>>;

function planned(
  plans: readonly Plan[],
  marks: Marks,
  day = 0,
  courses: Courses = {},
): NightItem[] {
  return plans.map(([id, time, title, length, owner]) => {
    const course = courses[id];
    const item: NightItem = {
      id,
      planned: at(time, day),
      title,
      length,
      owner,
      phase: 'waiting',
      ...(course == null ? {} : { course }),
    };
    const mark = marks[id];

    if (mark == null) return item;
    if (mark === 'skipped') return { ...item, phase: 'skipped' };

    const [started, ended] = mark;

    return ended == null
      ? { ...item, phase: 'now', started: at(started, day) }
      : { ...item, phase: 'done', started: at(started, day), ended: at(ended, day) };
  });
}

const DINED: Marks = {
  arrive: ['18:02', '18:31'],
  dinner: ['18:33', '19:48'],
};
const DANCED: Marks = {
  ...DINED,
  speeches: ['19:50', '20:28'],
  dance: ['20:31', '20:46'],
  cake: ['20:47', '21:05'],
  set: ['21:06', '22:08'],
  bouquet: ['22:09', '22:17'],
  dancing: ['22:18', '00:20'],
};
const FOYER_RUN: Marks = { booth: ['19:00', '21:00'], bar: ['23:30', '00:30'] };
const FOYER_DONE: Marks = { ...FOYER_RUN, carriages: ['00:31', '01:10'] };

interface Scene {
  name: string;
  clock: string;
  hall: Marks;
  foyer?: Marks;
  day?: number;
  online?: boolean;
  queued?: number;
  lost?: Lost;
  manage?: boolean;
  chosen?: string;
  said?: string;
  courses?: Courses;
  move?: Place | 'places';
  /** `next`: the next Move press gets the 412. `shown`: the 412's list is showing. */
  stale?: 'next' | 'shown';
  moved?: boolean;
  changedSince?: string;
  /** With changedSince: the item was deleted since, and is gone from the hall. */
  deleted?: boolean;
  terrace?: boolean;
  /** What the next Move press gets: First dance started first (the 409), the chosen item deleted (the 412), or no connection. */
  next?: 'gone' | 'deleted' | 'offline';
  /** The chosen item was deleted under its open Move, and is gone from the hall (#154583). */
  gone?: boolean;
  changed?: boolean;
  offline?: boolean;
  fixed?: readonly string[];
  /** Two cues with no length at 21:05, ahead of The band’s first set. */
  cues?: boolean;
  undoFails?: 'offline';
  /** The AC's overdue Dinner (#198385): Dinner still running past its 30 minutes, First dance fixed at 20:00. */
  late?: boolean;
  /** The clock the open Move's list was worked out at, when the night's clock has moved on since. */
  read?: string;
}

const CUES: readonly Plan[] = [
  ['lights', '21:05', 'Lights down', 0, 'Kunle Ade'],
  ['sparklers', '21:05', 'Sparklers out', 0, 'Sade Lawal'],
];

/** sc-3894's clock case (pm, 20 Dec): Dinner 19:00 for 30 minutes, started on time and still running. */
const LATE: readonly Plan[] = [
  ['dinner', '19:00', 'Dinner', 30, 'Ronke Alade'],
  ['speeches', '19:30', 'Speeches', 10, 'Ifeoma Nduka'],
  ['dance', '20:00', 'First dance', 15, null],
  ['cake', '20:15', 'Cake', 10, 'Ada Nnaji'],
];
const DINNER_LATE: Marks = { dinner: ['19:00'] };
const CAKE_AFTER_DINNER: Place = { kind: 'after', id: 'dinner', title: 'Dinner' };

function hallPlan(scene: Scene): readonly Plan[] {
  if (scene.late === true) return LATE;
  if (scene.cues !== true) return BALLROOM;
  const at = BALLROOM.findIndex(([id]) => id === 'set');

  return [...BALLROOM.slice(0, at), ...CUES, ...BALLROOM.slice(at)];
}

/** sc-3894's 409: First dance started at the clock by someone else, after the list was shown. */
function danceStarted(tracks: readonly NightTrack[], clock: number): NightTrack[] {
  return tracks.map((track) => ({
    ...track,
    items: track.items.map((item) =>
      item.id === 'dance' ? { ...item, phase: 'now', started: clock } : item,
    ),
  }));
}

const CAKE_AFTER_SPEECHES: Place = { kind: 'after', id: 'speeches', title: 'Speeches' };

const LINKED: Courses = { dinner: 'Starter', cake: 'Dessert' };

const SPEAKING: Marks = { ...DINED, speeches: ['19:50'] };
const GAP: Marks = { ...DINED, speeches: ['19:50', '20:28'] };
const LIGHTS_AFTER_SPARKLERS: Place = { kind: 'after', id: 'sparklers', title: 'Sparklers out' };

export const NIGHT_STATES = {
  populated: { name: 'Speeches on, First dance next on plan', clock: '20:02', hall: SPEAKING },
  behind: {
    name: '12 min behind: First dance “about 20:42”',
    clock: '20:20',
    hall: { ...DINED, speeches: ['20:02'] },
  },
  gap: {
    name: 'Nothing is on: Speeches finished, First dance’s Start now',
    clock: '20:29',
    hall: GAP,
    said: 'Speeches done. Next: First dance.',
  },
  running_over: { name: 'Speeches +4 min over', clock: '20:34', hall: SPEAKING },
  later_chosen_busy: {
    name: 'Cake cutting chosen while Speeches is on',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
  },
  later_chosen_free: {
    name: 'Cake cutting chosen while nothing is on',
    clock: '20:29',
    hall: GAP,
    chosen: 'cake',
  },
  later_started: {
    name: 'Cake cutting started out of order: First dance stays Next',
    clock: '20:35',
    hall: { ...GAP, cake: ['20:31'] },
    said: 'Cake cutting started.',
  },
  later_started_done: {
    name: 'Cake cutting done, back in Later; First dance’s Start now',
    clock: '20:52',
    hall: { ...GAP, cake: ['20:31', '20:51'] },
    said: 'Cake cutting done. Next: First dance.',
  },
  later_skipped: {
    name: 'Cake cutting skipped from Later',
    clock: '20:03',
    hall: { ...SPEAKING, cake: 'skipped' },
    said: 'Cake cutting skipped.',
  },
  offline: {
    name: 'Offline: 2 presses waiting to send, Try now',
    clock: '20:02',
    hall: SPEAKING,
    online: false,
    queued: 2,
  },
  replay_lost: {
    name: 'A losing replay: Already started by Ifeoma Nduka',
    clock: '20:33',
    hall: { ...GAP, dance: ['20:31'] },
    lost: { title: 'First dance', by: 'Ifeoma Nduka', at: at('20:31') },
  },
  replay_lost_unnamed: {
    name: 'A losing replay that names nobody: the 409’s own words',
    clock: '20:06',
    hall: SPEAKING,
    lost: {
      title: 'First dance',
      by: null,
      said: 'This item has not started yet, so it cannot be done.',
    },
  },
  read_only: {
    name: 'View only (run_of_show.read)',
    clock: '20:02',
    hall: SPEAKING,
    manage: false,
  },
  end_behind: {
    name: 'That’s everything: 12 min behind plan, End now',
    clock: '01:15',
    hall: { ...DANCED, lastSong: ['00:27', '00:42'] },
    foyer: FOYER_DONE,
  },
  end_ahead: {
    name: 'That’s everything: 6 min ahead of plan, End now',
    clock: '01:15',
    hall: { ...DANCED, lastSong: ['00:20', '00:24'] },
    foyer: FOYER_DONE,
  },
  end_on_plan: {
    name: 'That’s everything: on plan, End now',
    clock: '01:15',
    hall: { ...DANCED, lastSong: ['00:20', '00:30'] },
    foyer: FOYER_DONE,
  },
  end_other_running: {
    name: 'Ballroom finished while the Foyer’s Carriages is Now: no End now',
    clock: '00:45',
    hall: { ...DANCED, lastSong: ['00:27', '00:42'] },
    foyer: { ...FOYER_RUN, carriages: ['00:31'] },
  },
  course_now: {
    name: 'Course: Dinner is served is Now, linked to Starter',
    clock: '18:44',
    hall: { arrive: ['18:02', '18:31'], dinner: ['18:33'] },
    courses: LINKED,
  },
  course_later: {
    name: 'Course: Cake cutting in Later, linked to Dessert',
    clock: '20:02',
    hall: SPEAKING,
    courses: LINKED,
  },
  course_next: {
    name: 'Course: Cake cutting Next, linked to Dessert',
    clock: '20:44',
    hall: { ...GAP, dance: ['20:31', '20:44'] },
    courses: LINKED,
  },
  course_long: {
    name: 'Course: a long course name cut short beside the title',
    clock: '18:44',
    hall: { arrive: ['18:02', '18:31'], dinner: ['18:33'] },
    courses: {
      dinner: 'Plat principal : filet de bœuf et purée de patates douces',
      cake: 'Sobremesa: bolo de casamento com doce de leite e frutas',
    },
  },
  move_places: {
    name: 'Move on Cake cutting: the lead line, the places from Speeches on, Leave it',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: 'places',
  },
  move_changes: {
    name: 'Cake cutting After Speeches: the changed times, Move and Cancel · Esc',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
  },
  move_stale_next: {
    name: 'Cake cutting After Speeches, someone lengthens it first: press Move for the 412',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
    stale: 'next',
  },
  move_stale: {
    name: 'The 412: the list again as the run of show now stands',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
    stale: 'shown',
  },
  move_gone_next: {
    name: 'Bouquet toss After Speeches, someone starts First dance first: press Move for the 409',
    clock: '20:31',
    hall: GAP,
    chosen: 'bouquet',
    move: CAKE_AFTER_SPEECHES,
    next: 'gone',
  },
  move_gone: {
    name: 'The 409: After Speeches is gone, Bouquet toss’s places again under the amber line',
    clock: '20:31',
    hall: { ...GAP, dance: ['20:31'] },
    chosen: 'bouquet',
    move: 'places',
    changed: true,
  },
  move_none_left: {
    name: 'The band’s first set started early, so Cake cutting has no place left: Leave it only',
    clock: '20:31',
    hall: { ...GAP, set: ['20:31'] },
    chosen: 'cake',
    move: 'places',
    changed: true,
  },
  move_deleted_next: {
    name: 'Cake cutting After Speeches, someone deletes it first: press Move for the 412',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
    next: 'deleted',
  },
  move_deleted: {
    name: 'Cake cutting deleted under its Move: the amber line and Leave it only',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: 'places',
    changed: true,
    gone: true,
  },
  move_offline_next: {
    name: 'Cake cutting After Speeches, the connection drops: press Move for the line, again to move',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
    next: 'offline',
  },
  move_offline: {
    name: 'Not moved: check your connection, Move and Cancel · Esc again',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
    offline: true,
  },
  move_collision: {
    name: 'First dance has a fixed time: Cake cutting After Speeches runs into it, and the flag',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'cake',
    move: CAKE_AFTER_SPEECHES,
    fixed: ['dance'],
  },
  move_clock: {
    name: 'At 19:40, Dinner running over: Cake After Dinner, no flag',
    clock: '19:40',
    hall: DINNER_LATE,
    late: true,
    chosen: 'cake',
    move: CAKE_AFTER_DINNER,
    fixed: ['dance'],
  },
  move_clock_held: {
    name: 'The same list still open at 19:50: still no flag, the clock read at 19:40 holds',
    clock: '19:50',
    read: '19:40',
    hall: DINNER_LATE,
    late: true,
    chosen: 'cake',
    move: CAKE_AFTER_DINNER,
    fixed: ['dance'],
  },
  move_clock_again: {
    name: 'At 19:50, Cake After Dinner chosen again: Speeches would run into First dance at 20:00',
    clock: '19:50',
    hall: DINNER_LATE,
    late: true,
    chosen: 'cake',
    move: CAKE_AFTER_DINNER,
    fixed: ['dance'],
  },
  move_no_times: {
    name: 'Lights down After Sparklers out: No times change, Move and Cancel · Esc',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'lights',
    move: LIGHTS_AFTER_SPARKLERS,
    cues: true,
  },
  move_outside: {
    name: 'Sunrise set To the start: Breakfast rolls would start past 05:00, Cancel · Esc only',
    clock: '20:02',
    hall: SPEAKING,
    chosen: 'sunrise',
    move: { kind: 'start' },
    terrace: true,
  },
  move_moved: {
    name: '2 items moved, with Undo for 10 seconds',
    clock: '20:02',
    hall: SPEAKING,
    moved: true,
  },
  move_undo_refused: {
    name: '2 items moved, Cake cutting edited since: Undo restores nothing and says so',
    clock: '20:02',
    hall: SPEAKING,
    moved: true,
    changedSince: 'Cake cutting',
  },
  move_undo_deleted: {
    name: '2 items moved, Cake cutting deleted since: Undo names it from the move’s own list',
    clock: '20:02',
    hall: SPEAKING,
    moved: true,
    changedSince: 'Cake cutting',
    deleted: true,
  },
  move_undo_offline: {
    name: '2 items moved, the connection drops: press Undo for the line, Undo again to restore',
    clock: '20:02',
    hall: SPEAKING,
    moved: true,
    undoFails: 'offline',
  },
  picker_earlier_day: {
    name: 'Saturday 09:10: Friday’s Foyer still Now, “Foyer · Friday” in the picker',
    clock: '09:10',
    hall: {},
    foyer: { ...FOYER_RUN, bar: ['23:30'] },
    day: 1,
  },
} as const satisfies Record<string, Scene>;

export const NIGHT_EXTRA_STATES = ['loading', 'empty_track'] as const;

export type NightStateName = keyof typeof NIGHT_STATES;
export type NightState = NightStateName | (typeof NIGHT_EXTRA_STATES)[number];

export function isNightState(raw: string | null | undefined): raw is NightState {
  return (
    raw != null &&
    (Object.hasOwn(NIGHT_STATES, raw) || (NIGHT_EXTRA_STATES as readonly string[]).includes(raw))
  );
}

/** sc-3894: an open Move on the chosen item. `gone` once that item was deleted under it (#154583). */
export interface NightMove {
  place: Place | null;
  stale: boolean;
  /** The clock as the place was chosen, or as a 412 or live update refreshed the list: the flag holds to it (pm, 20 Dec). */
  read?: number;
  offline?: boolean;
  gone?: { title: string; back: string | null };
}

export interface NightStart {
  night: Night;
  trackId: string;
  chosen: string | null;
  menuOpen: boolean;
  loading: boolean;
  moving: NightMove | null;
  staleNext: boolean;
  /** The chosen item deleted by someone else: the next Move press gets the 412 without it. */
  deletedNext: boolean;
  /** The tracks as someone else left them: the next Move press gets the 409. */
  goneNext: NightTrack[] | null;
  offlineNext: boolean;
  moved: Change[] | null;
  changedSince: { title: string; deleted: boolean } | null;
  undoOffline: boolean;
}

export function nightAt(
  raw: string | null | undefined,
  { oneTrack = false, as }: { oneTrack?: boolean; as?: string | undefined } = {},
): NightStart {
  const reader = as === 'reader';
  const name: NightState = isNightState(raw) ? raw : 'populated';
  const scene: Scene =
    name === 'loading' || name === 'empty_track' ? NIGHT_STATES.populated : NIGHT_STATES[name];
  const day = scene.day ?? 0;
  const tracks: NightTrack[] =
    name === 'empty_track'
      ? []
      : day === 1
        ? [
            { id: 'brunch', place: 'Ballroom', day: 1, items: planned(BRUNCH, {}, 1) },
            { id: 'garden', place: 'Garden', day: 1, items: planned(GARDEN, {}, 1) },
            { id: 'foyer', place: 'Foyer', day: 0, items: planned(FOYER, scene.foyer ?? {}) },
          ]
        : [
            {
              id: 'hall',
              place: 'Ballroom',
              day: 0,
              items: planned(hallPlan(scene), scene.hall, 0, scene.courses).map((item) =>
                scene.fixed?.includes(item.id) === true ? { ...item, fixed: true } : item,
              ),
            },
            ...(scene.terrace === true
              ? [{ id: 'terrace', place: 'Terrace', day: 0, items: planned(TERRACE, {}) }]
              : []),
            ...(oneTrack
              ? []
              : [
                  { id: 'foyer', place: 'Foyer', day: 0, items: planned(FOYER, scene.foyer ?? {}) },
                ]),
          ];

  const hallBefore = tracks.find((one) => one.id === 'hall');
  const gone =
    scene.gone === true && scene.chosen != null && hallBefore != null
      ? goneOn(hallBefore, scene.chosen)
      : null;
  const moving: NightMove | null =
    scene.move == null
      ? null
      : {
          place: scene.move === 'places' ? null : scene.move,
          stale: scene.stale === 'shown' || scene.changed === true,
          read: at(scene.read ?? scene.clock, day),
          ...(scene.offline === true ? { offline: true } : {}),
          ...(gone == null ? {} : { gone }),
        };
  const shown =
    scene.stale === 'shown'
      ? cakeLonger(tracks)
      : gone != null && scene.chosen != null
        ? withoutItem(tracks, scene.chosen)
        : tracks;
  const hall = shown.find((one) => one.id === 'hall');
  const moved =
    scene.moved === true && hall != null ? changesOnNight(hall, 'cake', CAKE_AFTER_SPEECHES) : null;

  return {
    night: {
      clock: at(scene.clock, day),
      today: day,
      tracks:
        moved == null
          ? shown
          : withoutDeleted(movedTracks(shown, 'hall', moved, 'cake', CAKE_AFTER_SPEECHES), scene),
      online: scene.online ?? true,
      queued: scene.queued ?? 0,
      age: scene.online === false ? 2 : 0,
      lost: scene.lost ?? null,
      said: scene.said ?? '',
      manage: !reader && (scene.manage ?? true),
      eventsManage: !reader && as !== 'no-events-manage' && (scene.manage ?? true),
      happening: true,
      laterDayHasItems: false,
    },
    trackId:
      name === 'end_other_running'
        ? 'hall'
        : scene.terrace === true
          ? 'terrace'
          : (tracks[0]?.id ?? ''),
    chosen: scene.chosen ?? null,
    menuOpen: name === 'picker_earlier_day',
    loading: name === 'loading',
    moving,
    staleNext: scene.stale === 'next',
    deletedNext: scene.next === 'deleted',
    goneNext: scene.next === 'gone' ? danceStarted(tracks, at(scene.clock, day)) : null,
    offlineNext: scene.next === 'offline',
    moved,
    changedSince:
      scene.changedSince == null
        ? null
        : { title: scene.changedSince, deleted: scene.deleted === true },
    undoOffline: scene.undoFails === 'offline',
  };
}

function withoutDeleted(tracks: readonly NightTrack[], scene: Scene): NightTrack[] {
  const gone = scene.deleted === true ? scene.changedSince : undefined;

  return tracks.map((track) => ({
    ...track,
    items: track.items.filter((item) => item.title !== gone),
  }));
}

const ORDER: readonly NightState[] = [
  ...(Object.keys(NIGHT_STATES) as NightStateName[]),
  ...NIGHT_EXTRA_STATES,
];

const NAMES: Record<(typeof NIGHT_EXTRA_STATES)[number], string> = {
  loading: 'Loading: a skeleton of Now, Next and Later',
  empty_track: 'A day with nothing on it: [Nothing is planned for today.]',
};

export function stateName(state: NightState): string {
  return state === 'loading' || state === 'empty_track' ? NAMES[state] : NIGHT_STATES[state].name;
}

export const NIGHT_EVENT = 'evt-wed-4';

export function nightAtUrl(state?: NightState, extra = ''): string {
  const query = [state == null ? '' : `state=${state}`, extra]
    .filter((part) => part !== '')
    .join('&');

  return `/demo/events/${NIGHT_EVENT}/night${query === '' ? '' : `?${query}`}`;
}

export const NIGHT_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The night: Now and Next beside Later, a docked panel for a chosen row',
    states: ORDER.map((state) => ({
      to: nightAtUrl(state),
      name: `${state} · ${stateName(state)}`,
    })),
  },
  {
    name: 'The track picker, the reader’s locale, and who may end the night',
    states: [
      { to: nightAtUrl('populated', 'tracks=one'), name: 'One track: the plain place name' },
      {
        to: nightAtUrl('picker_earlier_day', 'locale=fr-FR'),
        name: 'fr-FR: “Foyer · vendredi”, times on the 24-hour clock',
      },
      { to: nightAtUrl('populated', 'as=reader'), name: 'Read only (run_of_show.read)' },
      {
        to: nightAtUrl('course_long', 'locale=fr-FR'),
        name: 'sc-3898: a long course name in fr-FR, cut short beside the title',
      },
      {
        to: nightAtUrl('course_long', 'locale=pt-BR'),
        name: 'sc-3898: a long course name in pt-BR, cut short beside the title',
      },
      {
        to: nightAtUrl('end_behind', 'as=no-events-manage'),
        name: 'end_behind without events.manage: no End now',
      },
    ],
  },
];

/** sc-65646: offline, moving to another area keeps the event this tab loaded, and coming back keeps the night and its count. */
export const NIGHT_KEPT_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Offline, another area keeps the event, and the night keeps its count',
    states: [
      {
        to: nightAtUrl(undefined, 'tab=fresh'),
        name: 'Online: Lose the connection, press Done, open Guests, then Schedule > Run of show. Guests shows its list if it loaded first in this tab, its own failure line if not',
      },
      {
        to: nightAtUrl('offline'),
        name: 'Loaded, then offline with 2 presses waiting: open Overview or Guests, come back',
      },
      {
        to: `/demo/events/${NIGHT_EVENT}?tab=offline`,
        name: 'A link opened offline, never loaded in this tab: The event did not load',
      },
    ],
  },
];

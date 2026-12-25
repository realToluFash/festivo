import { wallDay, wallDayNumber } from '@soirely/domain';

import { daysFrom } from '../../kit/today.ts';
import { editsIn, readerTakes } from '../events/Reader.ts';

export const STAGE_STATES = [
  'setup',
  'planning',
  'day',
  'dayOffline',
  'dayCovered',
  'daySameName',
  'dayBeforeMidnight',
  'dayAtMidnight',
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

const PAGE_ACTIONS = ['edit', 'share', 'duplicate'] as const;

export type PageAction = (typeof PAGE_ACTIONS)[number];

/** Edit goes to a role holding events.manage and Duplicate to one holding events.create, as in the product; Share is anyone's. */
export function pageActions(canView: boolean): PageAction[] {
  return PAGE_ACTIONS.filter((action) =>
    action === 'edit'
      ? editsIn(null, canView)
      : action !== 'duplicate' || !canView || readerTakes('duplicate'),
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

export function stageOf(event: Omit<Dated, 'zone'>, now: string): Stage {
  const at = Date.parse(now);
  if (event.draft) return 'setup';
  if (at < Date.parse(event.startsAt)) return 'planning';
  return at <= Date.parse(event.endsAt) ? 'day' : 'finished';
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

function named(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

export type Tone = 'violet' | 'topaz' | 'ruby' | 'emerald';
export type RowMark = 'message' | 'warn' | 'flag' | 'nobody' | 'clock' | 'seat';

export interface NeedRow {
  key: string;
  tone: Tone;
  mark: RowMark;
  title: string;
  line: string | null;
  heard: string;
  to: Destination;
  cover?: string;
}

export interface Task {
  key: string;
  title: string;
  short: string;
  due: string;
  more?: string;
  to: Destination;
}

/** One warning for every task due strictly before replies close, with each date in it. */
export function repliesWarning(tasks: readonly Task[], replyBy: string | null): NeedRow | null {
  if (replyBy == null) return null;
  const early = tasks.filter((task) => task.due < replyBy);
  const [first, ...rest] = early;
  if (first == null) return null;
  const dates = named([
    `${first.short} are due ${dayWords(first.due)}`,
    ...rest.map((task) => `${task.short} ${dayWords(task.due)}`),
  ]);

  const title = 'Replies may close too late';
  const line = `${dates.charAt(0).toUpperCase()}${dates.slice(1)}. Guests can reply until ${dayWords(replyBy)}.`;

  return {
    key: 'replies',
    tone: 'topaz',
    mark: 'warn',
    title,
    line,
    heard: `${title}. ${line}`,
    to: 'allDates',
  };
}

export function planningNeeds(input: {
  waiting: number;
  tasks: readonly Task[];
  replyBy: string | null;
}): NeedRow[] {
  const warning = repliesWarning(input.tasks, input.replyBy);

  return [
    ...(input.waiting === 0
      ? []
      : [
          {
            key: 'messages',
            tone: 'violet' as const,
            mark: 'message' as const,
            title: 'Messages',
            line: `${input.waiting} waiting`,
            heard: `Messages. ${input.waiting} waiting.`,
            to: 'messages' as const,
          },
        ]),
    ...(warning == null ? [] : [warning]),
    ...input.tasks.map((task) => ({
      key: task.key,
      tone: 'violet' as const,
      mark: 'flag' as const,
      title: task.title,
      line: [`Due ${dayWords(task.due)}`, task.more].filter((part) => part != null).join(' · '),
      heard: [task.title, `Due ${dayWords(task.due)}`, task.more, '']
        .filter((part) => part != null)
        .join('. ')
        .trim(),
      to: task.to,
    })),
  ];
}

export interface Absent {
  id: string;
  name: string;
  late: number;
}

export interface DayFacts {
  nobodyOn: readonly { station: string; due: Absent }[];
  notHere: readonly Absent[];
  unseated: number;
  coming: number;
  didntClockIn: number;
}

function lateWords(late: number): string {
  return `${durationWords(late)} late`;
}

function stationsRow(nobodyOn: DayFacts['nobodyOn']): NeedRow | null {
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
        cover: only.station,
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

export function dayNeeds(facts: DayFacts): NeedRow[] {
  const seat: NeedRow | null =
    facts.unseated === 0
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
  const absent: NeedRow | null =
    facts.didntClockIn === 0
      ? null
      : {
          key: 'didntClockIn',
          tone: 'topaz',
          mark: 'clock',
          title: `${facts.didntClockIn} didn’t clock in`,
          line: null,
          heard: `${facts.didntClockIn} didn’t clock in.`,
          to: 'whosHere',
        };

  return [stationsRow(facts.nobodyOn), notHereRow(facts), seat, absent].filter(
    (row) => row != null,
  );
}

const KINDS_SHOWN = 3;

export function shownNeeds(
  stage: Stage,
  rows: readonly NeedRow[],
  all: boolean,
): { rows: readonly NeedRow[]; allOf: number | null } {
  const over = stage === 'day' && rows.length > KINDS_SHOWN;

  return {
    rows: over && !all ? rows.slice(0, KINDS_SHOWN) : rows,
    allOf: over ? rows.length : null,
  };
}

export function needsTone(rows: readonly NeedRow[]): Tone {
  return rows.some((row) => row.tone === 'ruby') ? 'ruby' : 'topaz';
}

export interface Figure {
  key: string;
  label: string;
  value: string;
  suffix?: string;
  line: string;
  to: Destination;
}

export function figureLines(figures: readonly Figure[], phone: boolean): (readonly Figure[])[] {
  return phone && figures.length === 4 ? [figures.slice(0, 2), figures.slice(2)] : [figures];
}

export const LARGER_TEXT = 1.35;
const FIGURES_BECOME_ROWS = 1.3;

/** What the long name's page multiplies its words by, so they stand at LARGER_TEXT, or at the device's own size where that is larger. */
export function largerTextGrowth(fontScale: number): number {
  return Math.max(LARGER_TEXT, fontScale) / fontScale;
}

export function figuresAreRows(textScale: number): boolean {
  return textScale >= FIGURES_BECOME_ROWS;
}

/** Whether an iPad on its side lays the cover out as it does upright, the name over the rest, so that larger words have the cover's width. */
export function coverIsStacked(textScale: number): boolean {
  return figuresAreRows(textScale);
}

export type Section =
  'setUp' | 'needs' | 'thanks' | 'run' | 'service' | 'went' | 'coming' | 'people';

export const SECTIONS: Record<
  Stage,
  { phone: readonly Section[]; left: readonly Section[]; right: readonly Section[] }
> = {
  setup: { phone: ['setUp', 'coming', 'people'], left: ['setUp'], right: ['coming', 'people'] },
  planning: { phone: ['needs', 'coming', 'people'], left: ['needs', 'people'], right: ['coming'] },
  day: {
    phone: ['needs', 'run', 'service', 'coming'],
    left: ['needs', 'run'],
    right: ['service', 'coming'],
  },
  finished: { phone: ['thanks', 'went', 'coming'], left: ['thanks', 'went'], right: ['coming'] },
};

export type Door = 'people' | 'about' | 'settings';

export function doorsOf(stage: Stage): readonly Door[] {
  return stage === 'setup' || stage === 'planning'
    ? ['about', 'settings']
    : ['people', 'about', 'settings'];
}

export interface StagePage {
  phone: readonly Section[];
  left: readonly Section[];
  right: readonly Section[];
  doors: readonly Door[];
}

/** A stage's cards and doors, or only the cards a board draws where its page stops short of them. */
export function pageOf(stage: Stage, drawn: readonly Section[] | null): StagePage {
  const all = SECTIONS[stage];
  if (drawn == null) return { ...all, doors: doorsOf(stage) };

  const kept = (keys: readonly Section[]) => keys.filter((key) => drawn.includes(key));

  return { phone: kept(all.phone), left: kept(all.left), right: kept(all.right), doors: [] };
}

const WEDDING = '/demo/events/evt-wed-4';

export const DESTINATIONS = {
  coming: {
    title: 'Guests',
    opens: 'Guests, filtered to Coming',
    demo: `${WEDDING}?area=guests&filter=coming`,
  },
  noReply: {
    title: 'Guests',
    opens: 'Guests, filtered to No reply',
    demo: `${WEDDING}?area=guests&filter=noreply`,
  },
  guests: { title: 'Guests', opens: 'Guests', demo: `${WEDDING}?area=guests` },
  menu: { title: 'Menu', opens: 'the kitchen sheet', demo: `${WEDDING}?area=menu` },
  seating: { title: 'Seating', opens: 'Seating', demo: `${WEDDING}?area=seating` },
  messages: { title: 'Messages', opens: 'Messages', demo: `${WEDDING}?area=messages` },
  schedule: { title: 'Schedule', opens: 'Schedule', demo: `${WEDDING}?area=schedule` },
  staff: { title: 'Staff', opens: 'Staff', demo: `${WEDDING}?area=staff` },
  people: { title: 'People', opens: 'People', demo: `${WEDDING}?area=people` },
  budget: { title: 'Budget', opens: 'Budget', demo: `${WEDDING}?area=budget` },
  reports: { title: 'Reports', opens: 'Reports', demo: `${WEDDING}?area=reports` },
  checkIn: { title: 'Check-in', opens: 'Check-in', demo: '/demo/guests/check-in' },
  whosHere: { title: 'Who’s here', opens: 'Who’s here', demo: '/demo/whos-here?state=populated' },
  stations: {
    title: 'Who’s here',
    opens: 'Who’s here, by station',
    demo: '/demo/whos-here?state=populated',
  },
  cover: {
    title: 'Cover',
    opens: 'Who’s here’s sheet for moving somebody to the station',
    demo: '/demo/whos-here?state=cover',
  },
  allDates: { title: 'All dates', opens: 'All dates', demo: '/demo/all-dates?event=evt-wed-4' },
  runOfShow: { title: 'Run of show', opens: 'the run of show', demo: '/demo/run-view' },
  floor: { title: 'Floor', opens: 'Floor', demo: '/demo/floor' },
  kitchen: {
    title: 'Kitchen station',
    opens: 'the station picker',
    demo: '/demo/kitchen-station',
  },
  serviceWent: {
    title: 'How service went',
    opens: 'How service went',
    demo: '/demo/how-service-went',
  },
  hours: { title: 'Hours worked', opens: 'Hours worked, in Staff', demo: '/demo/staff-hours' },
  duplicate: {
    title: 'Duplicate',
    opens: 'the Duplicate flow',
    demo: `${WEDDING}?state=duplicate`,
  },
  assistant: { title: 'Assistant', opens: 'the Assistant', demo: '/demo/assistant' },
  bell: { title: 'Notifications', opens: 'this event’s notifications', demo: '/demo/bell' },
  hosts: { title: 'Hosts', opens: 'the hosts form', demo: `${WEDDING}?state=hosts` },
  venue: { title: 'Venue', opens: 'the venue form', demo: `${WEDDING}?state=venue` },
  replyBy: { title: 'Reply by', opens: 'the Reply by form', demo: `${WEDDING}?state=replyBy` },
  makeLive: {
    title: 'Make live',
    opens: 'the Make live check',
    demo: '/demo/events/evt-draft-4?state=makeLive',
  },
  thanks: {
    title: 'A thank-you',
    opens: 'the thank-you form',
    demo: `${WEDDING}?state=thankYouAdding`,
  },
  edit: { title: 'Edit', opens: 'the event form', demo: null },
  share: { title: 'Share', opens: 'the share sheet', demo: null },
} as const satisfies Record<string, { title: string; opens: string; demo: string | null }>;

export type Destination = keyof typeof DESTINATIONS;

export function destinationOf(name: string | undefined): Destination | null {
  return name != null && Object.hasOwn(DESTINATIONS, name) ? (name as Destination) : null;
}

export function hrefOf(to: Destination, wedding: boolean): string {
  const { demo } = DESTINATIONS[to];
  return wedding && demo != null ? demo : `/demo/overview-stages-to?what=${to}`;
}

export function heardFigure(figure: Figure): string {
  const said = [figure.value, figure.suffix, figure.line].filter((part) => part != null).join(' ');
  return `${figure.label}: ${said}. Opens ${DESTINATIONS[figure.to].title}`;
}

export function heardNeed(row: NeedRow): string {
  return `${row.heard} Opens ${DESTINATIONS[row.to].opens}`;
}

export function opensSentence(to: Destination): string {
  return `In the product, this opens ${DESTINATIONS[to].opens} for the same event.`;
}

export function doorHref(door: Door, stage: Stage): string {
  const state = stage === 'setup' ? 'draft' : stage === 'planning' ? 'populated' : 'dayOf';
  return `/demo/overview-home-page?page=${door}&state=${state}`;
}

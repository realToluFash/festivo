import { type CalendarMonth, firstDayOfWeek, monthGrid } from '@soirely/domain';

import { type Span, isInSight } from '../writeToGuests/wholeRows.ts';

export const AWAY = 8;
export const SIDE = 16;
const BESIDE_CALENDAR = 8;
const CARD_LEAST_ON_TABLET = 380;
/** What iOS asks for at the largest text, less the blank at its sides. */
const CALENDAR_MOST = 399;
/** Under this iOS draws the calendar’s figures smaller. */
const CALENDAR_LEAST = 343;
export const BUTTON_LEAST = 51;
export const OVER_BUTTON = 10;

const SPACES = { roomy: { pad: 16, gap: 12 }, tight: { pad: 8, gap: 6 } } as const;

export interface Screen {
  width: number;
  height: number;
  tablet: boolean;
  insets: { top: number; right: number; bottom: number; left: number };
}

export interface Size {
  width: number;
  height: number;
}

export interface Tall {
  title: number;
  day: number;
  button: number;
  /** Whether a word of the title or the day is wider than its room. */
  breaks: boolean;
}

export const isBeside = ({ width, height, tablet }: Screen): boolean => !tablet && width > height;

export function roomIn({ width, height, insets }: Screen): Size {
  return {
    width: width - insets.left - insets.right - 2 * AWAY,
    height: height - insets.top - insets.bottom - 2 * AWAY,
  };
}

const naturalWidth = (fontScale: number) => Math.min(fontScale < 2 ? 330 : 401, CALENDAR_MOST);

const cardWidth = (screen: Screen, calendar: number) =>
  Math.min(
    Math.max(calendar + 2 * SIDE, screen.tablet ? CARD_LEAST_ON_TABLET : 0),
    roomIn(screen).width,
  );

const besideCalendar = (screen: Screen, calendar: number) =>
  roomIn(screen).width - 2 * SPACES.roomy.pad - SPACES.roomy.gap - calendar;

const uprightMost = (screen: Screen) =>
  Math.min(CALENDAR_MOST, roomIn(screen).width - 2 * BESIDE_CALENDAR);

/** Until it has laid itself out: a card with no calendar in it is too narrow for a title. */
export const calendarExpected = (screen: Screen, fontScale: number): Size => ({
  width: Math.min(naturalWidth(fontScale), isBeside(screen) ? CALENDAR_MOST : uprightMost(screen)),
  height: Infinity,
});

/** The widths the card’s words may be given: over the calendar, or beside it as it is and then as it makes room for them. */
export function columnsOf(screen: Screen, fontScale: number, calendar: number): readonly number[] {
  const natural = naturalWidth(fontScale);
  if (isBeside(screen))
    return [...new Set([natural, Math.min(natural, CALENDAR_LEAST)])].map((wide) =>
      besideCalendar(screen, wide),
    );

  return [cardWidth(screen, calendar) - 2 * SIDE];
}

/** The width a title has over the calendar of a phone on its side. */
export const overCalendar = (fontScale: number): number =>
  Math.min(naturalWidth(fontScale), CALENDAR_LEAST);

/** The day of a year whose words are the longest, looked for among days of two figures. */
export function longestDay(year: number, write: (day: string) => string): string {
  const days = Array.from({ length: 12 * 7 }, (_, at) => {
    const month = String(Math.floor(at / 7) + 1).padStart(2, '0');

    return write(`${year}-${month}-${20 + (at % 7)}`);
  });

  return days.reduce((longest, day) => (day.length > longest.length ? day : longest));
}

/** A date in figures may break after a separator, and never inside its day, month or year. */
export const breakable = (day: string): string => day.replace(/(\d[/.-])(?=\d)/gu, '$1\u200B');

export const partsOf = (day: string): string => breakable(day).replaceAll('\u200B', ' ');

export interface Laid {
  beside: boolean;
  /** The title is over the calendar and scrolls with it. */
  titleScrolls: boolean;
  width: number;
  pad: number;
  gap: number;
  calendarMost: number;
  column: number;
  shows: number | null;
  scrolls: boolean;
  writesDay: boolean;
  titleMost: number | null;
}

const overDay = (room: number, { day, button }: Tall) =>
  room - button - OVER_BUTTON - day - SPACES.roomy.gap;

const LEAST_LINES = 2;

export function wholeLines(room: number, title: number, line: number): number {
  const high = title / Math.max(1, Math.round(title / line));

  return title <= room ? title : Math.max(1, Math.floor(room / high)) * high;
}

function layBeside(
  screen: Screen,
  calendar: Size,
  talls: readonly Tall[],
  line: number,
  titleOver: number,
): Laid {
  const room = roomIn(screen);
  const most = room.height - 2 * SPACES.roomy.pad;
  const beside = Math.min(calendar.height, most);
  const last = talls.length - 1;
  const narrow = talls[0];
  const fits = narrow == null || (!narrow.breaks && narrow.title <= overDay(beside, narrow));
  const held = fits ? narrow : talls[last];
  const left = held == null ? 0 : overDay(beside, held);
  const titleScrolls =
    held != null &&
    (held.breaks ||
      (held.title > left && Math.round(wholeLines(left, held.title, line) / line) < LEAST_LINES));
  const content = calendar.height + (titleScrolls ? titleOver + SPACES.roomy.gap : 0);
  const shows = Math.min(content, most);

  return {
    beside: true,
    titleScrolls,
    width: room.width,
    ...SPACES.roomy,
    calendarMost: fits ? CALENDAR_MOST : CALENDAR_LEAST,
    column: fits ? 0 : last,
    shows,
    scrolls: content > shows,
    writesDay: true,
    titleMost: held == null || titleScrolls ? null : wholeLines(left, held.title, line),
  };
}

export function layOut(
  screen: Screen,
  calendar: Size,
  talls: readonly Tall[],
  line: number,
  titleOver: number,
): Laid {
  if (isBeside(screen)) return layBeside(screen, calendar, talls, line, titleOver);
  const room = roomIn(screen);
  const { title, day, button } = talls[0] ?? { title: 0, day: 0, button: BUTTON_LEAST };
  const held = title + calendar.height + button;
  const roomy = held + 2 * SPACES.roomy.pad + 2 * SPACES.roomy.gap <= room.height;
  const { pad, gap } = SPACES[roomy ? 'roomy' : 'tight'];
  const scrolls = held + 2 * pad + 2 * gap > room.height;

  return {
    beside: false,
    titleScrolls: true,
    width: cardWidth(screen, calendar.width),
    pad,
    gap,
    calendarMost: uprightMost(screen),
    column: 0,
    shows: scrolls ? room.height - 2 * pad - 2 * gap - day - button : null,
    scrolls,
    writesDay: scrolls,
    titleMost: null,
  };
}

const HEAD_MOST = 112;
const FIVE_WEEKS = 228;
const UNDER_WEEKS = 9.4;
const HEADING_SHARE = 0.68;
const LEAST_ROWS = 5;

/** Where iOS draws the calendar’s parts, as measured on iOS 26.5: its heading, its days’ names, then every month’s weeks in the same room. */
export function headOf(calendar: number): { heading: number; names: number } {
  const names = Math.min(HEAD_MOST, calendar - FIVE_WEEKS - UNDER_WEEKS);

  return { heading: names * HEADING_SHARE, names };
}

function parted(from: number, to: number, count: number): readonly Span[] {
  const high = (to - from) / count;

  return Array.from({ length: count }, (_, at) => ({ y: from + at * high, high }));
}

export function bandsOf({
  title,
  gap,
  line,
  calendar,
  weeks,
}: {
  title: number;
  gap: number;
  line: number;
  calendar: number;
  weeks: number;
}): readonly Span[] {
  const top = title === 0 ? 0 : title + gap;
  const { heading, names } = headOf(calendar);

  return [
    ...(title === 0 ? [] : parted(0, title, Math.max(1, Math.round(title / line)))),
    { y: top, high: heading },
    { y: top + heading, high: names - heading },
    ...parted(top + names, top + calendar - UNDER_WEEKS, Math.max(weeks, LEAST_ROWS)).slice(
      0,
      weeks,
    ),
  ];
}

const HAIR = 1;

export function fadesOver(
  bands: readonly Span[],
  offset: number,
  room: number,
): { above: number; below: number } {
  const end = offset + room;
  const over = bands.findLast(({ y, high }) => y < offset - HAIR && y + high > offset + HAIR);
  const under = bands.find(({ y, high }) => y < end - HAIR && y + high > end + HAIR);

  return {
    above: over == null ? 0 : over.y + over.high - offset,
    below: under == null ? 0 : end - under.y,
  };
}

export const answering = (bands: readonly Span[], offset: number, room: number): string =>
  bands.map((band) => (isInSight(band, offset, room) ? '1' : '0')).join('');

/** iOS starts Portugal’s week on a Monday, where CLDR has a Sunday. */
const weekStart = (locale: string) => (locale === 'pt-PT' ? 1 : firstDayOfWeek(locale));

export const weeksIn = (month: CalendarMonth, locale: string): number =>
  monthGrid(month, weekStart(locale), new Map()).length;

export interface Point {
  x: number;
  y: number;
}

const TAP = 10;
const NEXT = 40;
const BACK = 100;
const FLICK_PER_MS = 0.3;

/** What a touch on the calendar did to the month: iOS does not say. */
export function movedBy(
  from: Point,
  to: Point,
  ms: number,
  { width, height }: Size,
): -1 | 0 | 1 | 'wheels' {
  const across = to.x - from.x;
  const down = to.y - from.y;
  if (Math.hypot(across, down) <= TAP) {
    if (from.y > headOf(height).heading) return 0;
    if (from.x > width - NEXT) return 1;

    return from.x > width - BACK ? -1 : 'wheels';
  }
  if (Math.abs(across) <= Math.abs(down)) return 0;
  const turns = Math.abs(across) > width / 2 || Math.abs(across) / Math.max(1, ms) > FLICK_PER_MS;

  return turns ? (across < 0 ? 1 : -1) : 0;
}

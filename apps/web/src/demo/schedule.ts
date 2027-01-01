import i18next from 'i18next';

import { writtenTime } from './clock.ts';
import type { DemoLink } from './settings.ts';
import type { Change, Place, Slot } from './runMove.ts';

/** The event's Schedule page (sc-3893, RunOfShow.dc.html on page e33): a table per place for each event day, and the item form. */
export const SCHEDULE_EVENT = 'evt-wed-4';
export const EVENT_ZONE = 'Europe/London';
export const EARLIEST = '2026-11-05T06:00';
export const LATEST = '2026-11-07T15:00';
export const DAYS = ['2026-11-05', '2026-11-06', '2026-11-07'] as const;
/** The unmatched value of sc-64803: an event of seven days, Thursday to Wednesday. */
export const SEVEN_DAYS = [
  '2026-11-05',
  '2026-11-06',
  '2026-11-07',
  '2026-11-08',
  '2026-11-09',
  '2026-11-10',
  '2026-11-11',
] as const;
export const MAIN = 'Main';
export const MOST_ITEMS = 200;
export const TITLE_MAX = 120;
export const OWNER_MAX = 120;
export const ROLE_MAX = 40;
export const NOTE_MAX = 500;
export const LASTS_MAX = 720;
const DAY_TURNS_AT = 5;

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

/** A course on the event's menu (epic 32), in menu order. Its own served time shows only while no item links it (sc-3898, Decided 28 Nov). */
export interface Course {
  id: string;
  name: string;
  servedAt: string | null;
}

export interface Form {
  title: string;
  date: string;
  time: string;
  lasts: string;
  place: string;
  owner: string;
  role: string;
  note: string;
  fixed: boolean;
  guests: boolean;
  course: string | null;
}

export type Field = 'title' | 'date' | 'time' | 'lasts' | 'owner' | 'role' | 'note';

export const FIELD_ORDER: readonly Field[] = [
  'title',
  'date',
  'time',
  'lasts',
  'owner',
  'role',
  'note',
];

export type Errors = Partial<Record<Field, string>>;

/** sc-3894: the line that says what the sample clock reads, on a state that sets one. */
export const demoClock = (time: string): string =>
  `Demo only: the sample clock reads ${time}. Move reads it as a place is chosen, and holds that reading while the list is open.`;

export const RW = {
  title: 'Schedule',
  failed: 'The schedule did not load.',
  items: (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`,
  addItem: 'Add item',
  empty: 'Nothing scheduled yet',
  emptyLine:
    'Add the first item for this day: when it starts, how long it lasts, where and who runs it.',
  lock: 'You can see this schedule. Ask whoever runs the event to change it.',
  days: 'Days',
  starts: 'Starts',
  lasts: 'Lasts',
  item: 'Item',
  owner: 'Owner',
  noOwner: 'No owner',
  noLength: 'No length',
  minutes: (n: number) => `${n} min`,
  fixed: 'Fixed time',
  shown: 'Shown to guests',
  placePicker: (place: string) => `Place: ${place}`,
  editItem: 'Edit item',
  close: 'Close',
  back: 'Back to schedule',
  save: 'Save item',
  cancel: 'Cancel',
  optional: 'Optional',
  titleLabel: 'Title',
  date: 'Date',
  time: 'Time',
  lastsLabel: 'Lasts, in minutes',
  place: 'Place',
  ownerLabel: 'Owner',
  role: 'Role',
  note: 'Note for the owner',
  showToGuests: 'Show to guests',
  fixedLine: 'It keeps this time when the items around it run late.',
  guestsLine: 'Guests see its time, title and place on their page.',
  count: (n: number, of: number) => `${n} of ${of}`,
  noteAlone: 'Note',
  noteAloneHelp: (n: number) => `${n} of ${NOTE_MAX}.`,
  noteHelp: (n: number) => `${n} of ${NOTE_MAX}. Only the owner sees it, on their cues.`,
  runsOn: 'With no length, it runs until the next item starts.',
  endsAt: (time: string) => `Ends at ${time}.`,
  window: (earliest: string, end: string) => `Choose a time between ${earliest} and ${end}.`,
  zoneLine: (zone: string) => `Times are in ${zone}.`,
  newPlace: (name: string) => `A new place. ${name} gets its own table on this day.`,
  moves: (place: string) => `[It moves to ${place}’s table and keeps its start.]`,
  blankTitle: 'Enter a title.',
  longTitle: (n: number) => `That title is ${n} characters. Use ${TITLE_MAX} or fewer.`,
  noStart: 'Choose the date and time it starts.',
  badLength: `Enter a length from 0 to ${LASTS_MAX} minutes, or leave it empty.`,
  longOwner: (n: number) => `That name is ${n} characters. Use ${OWNER_MAX} or fewer.`,
  longRole: (n: number) => `That role is ${n} characters. Use ${ROLE_MAX} or fewer.`,
  longNote: (n: number) => `That note is ${n} characters. Use ${NOTE_MAX} or fewer.`,
  limit: `This schedule has ${MOST_ITEMS} items, the most an event can hold. Delete one to add another. Nothing was saved.`,
  conflict: '[Someone else changed this item while you had it open. Choose which version to keep.]',
  theirs: 'Theirs',
  yours: 'Yours',
  field: 'Field',
  useTheirs: 'Use theirs',
  keepMine: 'Keep mine',
  deleteItem: 'Delete item',
  deleteAsk: (title: string) => `Delete ${title}?`,
  keepIt: 'Keep it',
  deleted: (title: string) => `${title} deleted.`,
  undoOpen: 'Undo is open for 10 seconds.',
  added: (title: string) => `${title} added.`,
  saved: (title: string) => `${title} saved.`,
  restored: (title: string) => `${title} is back.`,
  notSaved: 'Not saved. What you entered is still here. Try again.',
  notDeleted: 'Not deleted. Nothing was changed. Try again.',
  notRestored: (title: string) => `${title} was not brought back. Add it again with Add item.`,
  gone: 'Someone else deleted this item while you had it open. Nothing was saved.',
  addAgain: 'Add it again',
  move: 'Move',
  more: 'More',
  course: 'Course',
  noCourse: 'No course',
  courseHelp: 'While it is linked, the menu shows this item’s start as the course’s served time.',
  courseList: 'Courses on the menu',
  served: (time: string) => `served ${time}`,
  linkedTo: (title: string) => `linked to ${title}`,
  moveAsk: (course: string, other: string) => `${course} is linked to ${other}.`,
  moveLine: (other: string) => `Link it to this item instead? ${other} loses it.`,
  moveIt: 'Move the link',
  keepOn: (other: string) => `Keep it on ${other}`,
  moving: (other: string) => `${other} loses this course when you save.`,
  noCourses: 'No courses on the menu yet',
  noCoursesLine: 'Add the courses on the Menu page, then link one here.',
  openMenu: 'Open the menu',
  unlinked: (title: string) => `${title} is no longer linked to a course.`,
  unlinkedWhy: 'Its course was removed from the menu. The item keeps its title and time.',
  dismiss: 'Dismiss',
  notDismissed: {
    offline: 'Not dismissed. Check your connection and try again.',
    refused: 'Not dismissed. Try again in a moment.',
  },
} as const;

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
    item('photos', 'Photos', '2026-11-06T15:00', 60, 'Garden', 'Dayo Bello', 'Photographer'),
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

/** Seven days: Saturday holds 1 item and Sunday 12, the two counts sc-64803 reads in every language. */
export function sevenDayItems(): Item[] {
  const sunday = Array.from({ length: 12 }, (_, at) =>
    item(
      `sun-${at + 1}`,
      `Sunday item ${at + 1}`,
      `2026-11-08T${String(9 + at).padStart(2, '0')}:00`,
      30,
      null,
    ),
  );

  return [
    ...sampleItems(),
    item('brunch', 'Brunch', '2026-11-07T11:00', 90, 'Garden', 'Ebele Nwosu', 'Venue'),
    ...sunday,
    item('golf', 'Golf', '2026-11-09T10:00', 240, null, 'Tunde Bakare', 'Groom'),
    item('market', 'Market walk', '2026-11-10T10:00', 120, null),
    item('market-lunch', 'Lunch by the river', '2026-11-10T13:00', 90, null),
    item('farewell', 'Farewell breakfast', '2026-11-11T09:00', 60, null, 'Ngozi Obi', 'Aunt'),
  ];
}

/** A day tab's count in the reader's language, read from the product's schedule.items so the two cannot drift (sc-64803). */
export function dayCount(n: number, locale: string): string {
  return i18next.getFixedT(locale.slice(0, 2))('schedule.items', { count: n });
}

export function atLimit(): Item[] {
  const items = sampleItems();
  const pad = MOST_ITEMS - items.length;
  const padded = Array.from({ length: pad }, (_, at) => {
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

const pad2 = (n: number): string => String(n).padStart(2, '0');

function wallMinutes(wall: string): number {
  return Date.UTC(
    Number(wall.slice(0, 4)),
    Number(wall.slice(5, 7)) - 1,
    Number(wall.slice(8, 10)),
    Number(wall.slice(11, 13)),
    Number(wall.slice(14, 16)),
  );
}

function wallOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** An item is on the event day of its start; an event day runs from 05:00 to 05:00 (sc-3895, Decided 1 Nov). */
export function dayOf(starts: string): string {
  return wallOf(wallMinutes(starts) - DAY_TURNS_AT * 3600_000).slice(0, 10);
}

export function minutesAt(wall: string): number {
  return wallMinutes(wall) / 60_000;
}

export function wallAt(minutes: number): string {
  return wallOf(minutes * 60_000);
}

export type Mark = 'done' | 'running' | 'skipped';

/** The item's track for Move: its place on its event day, in order (sc-3894). */
export function trackOf(
  items: readonly Item[],
  one: Item,
  marks: Readonly<Record<string, Mark>> = {},
): Slot[] {
  const place = placeOf(one);

  return itemsOn(items, dayOf(one.starts))
    .filter((other) => placeOf(other) === place)
    .map((other) => ({
      id: other.id,
      title: other.title,
      start: minutesAt(other.starts),
      length: other.lasts,
      fixed: other.fixed,
      started: marks[other.id] != null,
      ...(marks[other.id] === 'running' ? { since: minutesAt(other.starts) } : {}),
      ...(marks[other.id] === 'skipped' ? { skipped: true } : {}),
    }));
}

/** A moved start stays within the event's times and on its own event day (sc-3894, Decided 11 Dec). */
export function fitsOn(day: string): (start: number) => boolean {
  return (start) => {
    const wall = wallAt(start);

    return wall >= EARLIEST && wall <= LATEST && dayOf(wall) === day;
  };
}

export function withChanges(items: readonly Item[], changes: readonly Change[]): Item[] {
  return items.map((one) => {
    const change = changes.find((other) => other.id === one.id);

    return change == null ? one : { ...one, starts: wallAt(change.to) };
  });
}

export function endOf(one: Item): string {
  return wallOf(wallMinutes(one.starts) + (one.lasts ?? 0) * 60_000);
}

export function placeOf(one: Item): string {
  return one.place ?? MAIN;
}

/** The id of a place's table heading. */
export const placeHeadingId = (place: string): string =>
  `ro-place-${place.replace(/\W+/g, '-').toLowerCase()}`;

/** The page title, which a Move's way out lands on when no item is left beside the deleted one (sc-3894). */
export const SCHEDULE_TITLE = 'ro-page-title';

/** sc-3894, #154583: the moved item deleted under an open Move. Move keeps its title, and its way out lands on the item that followed it on its track, else the one before it, else the page title: the place's table goes with its last item. */
export function goneOf(
  items: readonly Item[],
  one: Item,
  marks: Readonly<Record<string, Mark>> = {},
): { title: string; back: string } {
  const track = trackOf(items, one, marks);
  const at = track.findIndex((slot) => slot.id === one.id);
  const near = track[at + 1] ?? track[at - 1];

  return {
    title: one.title,
    back: near == null ? SCHEDULE_TITLE : `ro-open-${near.id}`,
  };
}

/** Items that start together keep the order they are kept in, which a move sets (pm, 12 Dec). */
const byStart = (a: Item, b: Item): number =>
  a.starts === b.starts ? 0 : a.starts < b.starts ? -1 : 1;

export function itemsOn(items: readonly Item[], day: string): Item[] {
  return items.filter((one) => dayOf(one.starts) === day).sort(byStart);
}

export interface Table {
  place: string;
  items: Item[];
}

export function tablesOn(items: readonly Item[], day: string): Table[] {
  const tables = new Map<string, Item[]>();
  for (const one of itemsOn(items, day)) {
    const place = placeOf(one);
    tables.set(place, [...(tables.get(place) ?? []), one]);
  }

  return [...tables.entries()]
    .map(([place, rows]) => ({ place, items: rows }))
    .sort((a, b) => byStart(a.items[0] as Item, b.items[0] as Item));
}

export function placesOn(items: readonly Item[], day: string): string[] {
  return tablesOn(items, day).map((table) => table.place);
}

export function placeKey(typed: string, known: readonly string[] = []): string | null {
  const trimmed = typed.trim();
  if (trimmed === '' || trimmed.toLowerCase() === MAIN.toLowerCase()) return null;

  return known.find((one) => one.toLowerCase() === trimmed.toLowerCase()) ?? trimmed;
}

/** The places on the event day the form's start falls on, so a typed place matches that day's tables. */
export function formPlaces(items: readonly Item[], form: Form): string[] {
  if (form.date === '') return [];
  const day = form.time === '' ? form.date : dayOf(`${form.date}T${form.time}`);

  return placesOn(items, day);
}

export interface Reader {
  locale: string;
  zone: string;
}

export const HOME_READER: Reader = { locale: 'en-GB', zone: EVENT_ZONE };

const asUtc = (wall: string): Date => new Date(wallMinutes(wall));

export function timeOf(wall: string, reader: Reader): string {
  return writtenTime(wall, reader.locale);
}

export function dayName(day: string, reader: Reader): string {
  return new Intl.DateTimeFormat(reader.locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(asUtc(`${day}T12:00`));
}

export function dayAndTime(wall: string, reader: Reader): string {
  return `${dayName(wall.slice(0, 10), reader)}, ${timeOf(wall, reader)}`;
}

export function isNextDay(one: Item, day: string): boolean {
  return one.starts.slice(0, 10) !== day;
}

/** A start after midnight carries its weekday, since it sits on the tab of the day before. */
export function startsCell(one: Item, day: string, reader: Reader): string {
  if (!isNextDay(one, day)) return timeOf(one.starts, reader);
  const weekday = new Intl.DateTimeFormat(reader.locale, {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(asUtc(one.starts));

  return `${weekday} ${timeOf(one.starts, reader)}`;
}

export function zoneNamed(reader: Reader): string | null {
  if (reader.zone === EVENT_ZONE) return null;
  const part = new Intl.DateTimeFormat(reader.locale, {
    timeZone: EVENT_ZONE,
    timeZoneName: 'longGeneric',
  })
    .formatToParts(new Date(Date.UTC(2026, 10, 6, 12)))
    .find((one) => one.type === 'timeZoneName');

  return part?.value ?? EVENT_ZONE;
}

export function headingLine(items: readonly Item[], day: string, reader: Reader): string | null {
  const rows = itemsOn(items, day);
  if (rows.length === 0) return null;
  const first = (rows[0] as Item).starts;
  const last = rows.map(endOf).sort().at(-1) as string;
  const places = placesOn(items, day).length;
  const zone = zoneNamed(reader);

  return [
    RW.items(rows.length),
    `${timeOf(first, reader)} to ${timeOf(last, reader)}`,
    `${places} ${places === 1 ? 'place' : 'places'}`,
    ...(zone == null ? [] : [zone]),
  ].join(' · ');
}

export function lastsCell(one: Item): string {
  return one.lasts == null ? RW.noLength : RW.minutes(one.lasts);
}

export function underLine(one: Item, ownersErased = false): string {
  return [
    one.lasts == null ? null : RW.minutes(one.lasts),
    one.role,
    one.owner ?? (ownersErased ? null : RW.noOwner),
  ]
    .filter((part): part is string => part != null && part !== '')
    .join(' · ');
}

export function blankForm(day: string): Form {
  return {
    title: '',
    date: day,
    time: '',
    lasts: '',
    place: '',
    owner: '',
    role: '',
    note: '',
    fixed: false,
    guests: false,
    course: null,
  };
}

export function formOf(one: Item): Form {
  return {
    title: one.title,
    date: one.starts.slice(0, 10),
    time: one.starts.slice(11, 16),
    lasts: one.lasts == null ? '' : String(one.lasts),
    place: one.place ?? '',
    owner: one.owner ?? '',
    role: one.role ?? '',
    note: one.note ?? '',
    fixed: one.fixed,
    guests: one.guests,
    course: one.course,
  };
}

const blankToNull = (typed: string): string | null => (typed.trim() === '' ? null : typed.trim());

export function itemOf(id: string, form: Form, known: readonly string[] = []): Item {
  return {
    id,
    title: form.title.trim(),
    starts: `${form.date}T${form.time}`,
    lasts: form.lasts.trim() === '' ? null : Number(form.lasts),
    place: placeKey(form.place, known),
    owner: blankToNull(form.owner),
    role: blankToNull(form.role),
    note: blankToNull(form.note),
    fixed: form.fixed,
    guests: form.guests,
    course: form.course,
  };
}

/** The event's menu, in the Menu demo's order and with its own times (menuCourses.ts sampleCourses). */
export function sampleCourses(): Course[] {
  return [
    { id: 'k1', name: 'Starter', servedAt: '18:30' },
    { id: 'k2', name: 'Main', servedAt: '20:00' },
    { id: 'k3', name: 'Dessert', servedAt: '21:30' },
    { id: 'k4', name: 'Late-night bites', servedAt: null },
  ];
}

/** Dinner is the Starter and Mains go out the Main; Late food has no course yet. */
export function linkedItems(): Item[] {
  return [
    ...sampleItems().map((one) => (one.id === 'dinner' ? { ...one, course: 'k1' } : one)),
    item('mains', 'Mains go out', '2026-11-06T19:50', 20, 'Ballroom', 'Amara Eze', 'Kitchen', {
      course: 'k2',
    }),
  ];
}

export function courseOf(id: string | null, courses: readonly Course[]): Course | null {
  return id == null ? null : (courses.find((one) => one.id === id) ?? null);
}

/** The other item holding a course, so choosing it asks before the link moves. */
export function holderOf(
  courseId: string,
  items: readonly Item[],
  editingId: string | null,
): Item | null {
  return items.find((one) => one.course === courseId && one.id !== editingId) ?? null;
}

/** A linked course is served at its item's planned start; an unlinked one at its own time, if it has one (Decided 28 Nov). */
export function servedTime(course: Course, items: readonly Item[], reader: Reader): string | null {
  const holder = items.find((one) => one.course === course.id);
  if (holder != null) return timeOf(holder.starts, reader);

  return course.servedAt;
}

/** The item being edited at the time typed on its form, so the picker shows the time its course will be served at on Save. */
export function withTypedStart(
  items: readonly Item[],
  editingId: string | null,
  form: Pick<Form, 'date' | 'time'>,
): readonly Item[] {
  if (editingId == null || form.date === '' || form.time === '') return items;
  const starts = `${form.date}T${form.time}`;

  return items.map((one) => (one.id === editingId ? { ...one, starts } : one));
}

export function courseLine(
  course: Course,
  items: readonly Item[],
  editingId: string | null,
  reader: Reader,
): string | null {
  const time = servedTime(course, items, reader);
  const holder = holderOf(course.id, items, editingId);

  return (
    [time == null ? null : RW.served(time), holder == null ? null : RW.linkedTo(holder.title)]
      .filter((part): part is string => part != null)
      .join(' · ') || null
  );
}

/** Saving an item with a course takes that course from whichever item held it. A saved item keeps its place in the order unless its start or Place changed, which puts it after the items already starting then (pm, 12 Dec). */
export function withCourseKept(items: readonly Item[], saved: Item): Item[] {
  const was = items.find((one) => one.id === saved.id);
  const stays = was != null && was.starts === saved.starts && placeOf(was) === placeOf(saved);
  const rest = items.map((one) =>
    one.id !== saved.id && saved.course != null && one.course === saved.course
      ? { ...one, course: null }
      : one,
  );

  return stays
    ? rest.map((one) => (one.id === saved.id ? saved : one))
    : [...rest.filter((one) => one.id !== saved.id), saved];
}

/** A deleted item's Undo puts it back where it was in the order, or last when that is unknown. */
export function restoredAt(items: readonly Item[], back: Item, at: number): Item[] {
  return at < 0 || at > items.length
    ? [...items, back]
    : [...items.slice(0, at), back, ...items.slice(at)];
}

export function windowLine(reader: Reader): string {
  return RW.window(dayAndTime(EARLIEST, reader), dayAndTime(LATEST, reader));
}

export function moveWindow(reader: Reader): string {
  return `${dayAndTime(EARLIEST, reader)} and ${dayAndTime(LATEST, reader)}`;
}

export function check(form: Form, reader: Reader): Errors {
  const errors: Errors = {};
  const title = form.title.trim();
  if (title === '') errors.title = RW.blankTitle;
  else if (title.length > TITLE_MAX) errors.title = RW.longTitle(title.length);

  if (form.date === '') errors.date = RW.noStart;
  else if (form.time === '') errors.time = RW.noStart;
  else {
    const starts = `${form.date}T${form.time}`;
    if (starts < EARLIEST || starts > LATEST) errors.date = windowLine(reader);
  }

  const lasts = form.lasts.trim();
  if (lasts !== '' && !(/^\d+$/.test(lasts) && Number(lasts) <= LASTS_MAX))
    errors.lasts = RW.badLength;

  const owner = form.owner.trim();
  if (owner.length > OWNER_MAX) errors.owner = RW.longOwner(owner.length);
  const role = form.role.trim();
  if (role.length > ROLE_MAX) errors.role = RW.longRole(role.length);
  if (form.note.length > NOTE_MAX) errors.note = RW.longNote(form.note.length);

  return errors;
}

export function firstWrong(errors: Errors): Field | null {
  return FIELD_ORDER.find((field) => errors[field] != null) ?? null;
}

export function lastsHelp(form: Form, reader: Reader): string | null {
  const lasts = form.lasts.trim();
  if (lasts === '') return RW.runsOn;
  if (form.date === '' || form.time === '' || !/^\d+$/.test(lasts)) return null;
  if (Number(lasts) > LASTS_MAX) return null;

  return RW.endsAt(
    timeOf(wallOf(wallMinutes(`${form.date}T${form.time}`) + Number(lasts) * 60_000), reader),
  );
}

export function placeHelp(items: readonly Item[], form: Form, editing: Item | null): string | null {
  const known = formPlaces(items, form);
  const typed = placeKey(form.place, known);
  if (typed != null && !known.includes(typed)) return RW.newPlace(typed);
  if (editing != null && typed !== editing.place) return RW.moves(typed ?? MAIN);

  return null;
}

export interface Difference {
  field: string;
  theirs: string;
  yours: string;
}

export function differences(theirs: Item, yours: Form, reader: Reader): Difference[] {
  const mine = itemOf(theirs.id, yours);
  const rows: [string, string, string][] = [
    [RW.titleLabel, theirs.title, mine.title],
    [RW.starts, dayAndTime(theirs.starts, reader), dayAndTime(mine.starts, reader)],
    [RW.lasts, lastsCell(theirs), lastsCell(mine)],
    [RW.place, placeOf(theirs), placeOf(mine)],
    [RW.ownerLabel, theirs.owner ?? RW.noOwner, mine.owner ?? RW.noOwner],
    [RW.role, theirs.role ?? '', mine.role ?? ''],
    [RW.note, theirs.note ?? '', mine.note ?? ''],
    [RW.fixed, theirs.fixed ? 'On' : 'Off', mine.fixed ? 'On' : 'Off'],
    [RW.showToGuests, theirs.guests ? 'On' : 'Off', mine.guests ? 'On' : 'Off'],
  ];

  return rows
    .filter(([, a, b]) => a !== b)
    .map(([field, a, b]) => ({ field, theirs: a, yours: b }));
}

export const THEIRS: Item = {
  ...(sampleItems().find((one) => one.id === 'speeches') as Item),
  starts: '2026-11-06T19:30',
  owner: 'Tunde Bakare',
  role: 'Groom',
};

export type Failure = 'save' | 'delete' | 'undo' | 'gone';

export type Panel = { kind: 'add' } | { kind: 'edit'; id: string } | null;

export interface ScheduleStart {
  name: string;
  /** sc-220063: the running day, so the Schedule / Run of show switch shows as the page opens. */
  running?: boolean;
  items: Item[];
  days: readonly string[];
  day: string;
  manage: boolean;
  panel: Panel;
  form: Form | null;
  pressed: boolean;
  limit: boolean;
  conflict: Item | null;
  asking: boolean;
  deleted: Item | null;
  unrestored: string | null;
  picking: boolean;
  failed: Failure | null;
  focus: Field | 'limit' | 'conflict' | 'ask' | 'failed' | 'course' | 'move' | 'dismiss' | null;
  screens: ScreensStart | null;
  cues: CuesStart | null;
  courses: Course[];
  menuRead: boolean;
  courseOpen: boolean;
  moveTo: string | null;
  unlinked: string[];
  notDismissed: NotDismissed[];
  failsNext: DismissFailure[];
  /** sc-3894: the item whose Move is open, and the place chosen; `stale` once a 412, a 409 or a live update has come back; `offline` once a press never reached the API. */
  moving: MoveOpen | null;
  /** The moved item deleted by someone else: the next Move press gets the 412 without it. */
  deletedNext: boolean;
  /** The schedule as someone else left it: the next Move press gets the 412 and this list. */
  staleNext: Item[] | null;
  /** The night as someone else left it: the next Move press gets the 409 `item_started` or `place_not_offered`. */
  marksNext: Readonly<Record<string, Mark>> | null;
  offlineNext: boolean;
  moved: Change[] | null;
  /** The moved item, which counts in the toast even when only its place in the order changed. */
  movedId: string | null;
  changedSince: { title: string; deleted: boolean } | null;
  undoOffline: boolean;
  marks: Readonly<Record<string, Mark>>;
  /** sc-206154: whether there is an earlier schedule to start from. */
  earlier: boolean;
  /** sc-206154: back from Start from an earlier schedule, with its items or refused by someone else's. */
  copy: 'added' | 'refused' | null;
  /** The sample clock, `YYYY-MM-DDTHH:mm`, which Move reads as a place is chosen (pm, 20 Dec). None: before the event, so Move judges the plan alone. */
  clock: string | null;
  /** sc-206777: every owner's name erased a year on, so a role stands alone and nobody reads as missing. */
  ownersErased: boolean;
  /** Finished or called off (sc-212706): the header has no Schedule links. `finishing` ends the event while the page is open. */
  terminal: 'finished' | 'calledOff' | 'finishing' | null;
  /** sc-210538: open since before the erasure, so a save that names an owner is refused. */
  staleErased: boolean;
}

/** sc-3894: an open Move. `gone` once the moved item itself was deleted under it (#154583). */
export interface MoveOpen {
  id: string;
  place: Place | null;
  stale: boolean;
  /** The clock as the place was chosen, or as a 412 or live update refreshed the list: the flag holds to it. */
  read?: string | null;
  offline?: boolean;
  gone?: { title: string; back: string };
}

/** Why a Dismiss on a no-longer-linked notice did not go through (sc-128276). */
export type DismissFailure = 'offline' | 'refused';

/** A notice whose Dismiss failed, and why: its line shows under that notice only, until it ends (sc-134826). */
export interface NotDismissed {
  title: string;
  why: DismissFailure;
}

/** Where Schedule links opens (sc-212706), on the crew link or on an owner's cue link (sc-3896). */
export type CuesStart =
  | 'list'
  | 'replace'
  | 'replaced'
  | 'refused'
  | 'loading'
  | 'failed'
  | 'replaceFailed'
  | 'crewCopied'
  | 'crewRefused'
  | 'crewReplace'
  | 'crewReplaced'
  | 'crewReplaceFailed';

/** Where Show on a screen opens (sc-3897). */
export type ScreensStart =
  'list' | 'replace' | 'replaced' | 'refused' | 'loading' | 'failed' | 'replaceFailed';

const FRIDAY = DAYS[1];

export const ownerless = (items: readonly Item[]): Item[] =>
  items.map((one) => ({ ...one, owner: null }));

const withoutOwners = (): Item[] => ownerless(sampleItems());

function start(over: Partial<ScheduleStart> & { name: string }): ScheduleStart {
  return {
    items: sampleItems(),
    days: DAYS,
    day: FRIDAY,
    manage: true,
    panel: null,
    form: null,
    pressed: false,
    limit: false,
    conflict: null,
    asking: false,
    deleted: null,
    unrestored: null,
    picking: false,
    failed: null,
    focus: null,
    screens: null,
    cues: null,
    courses: sampleCourses(),
    menuRead: true,
    courseOpen: false,
    moveTo: null,
    unlinked: [],
    notDismissed: [],
    failsNext: [],
    moving: null,
    deletedNext: false,
    staleNext: null,
    marksNext: null,
    ownersErased: false,
    terminal: null,
    staleErased: false,
    offlineNext: false,
    moved: null,
    movedId: null,
    changedSince: null,
    undoOffline: false,
    marks: {},
    earlier: true,
    copy: null,
    clock: null,
    ...over,
  };
}

const speeches = (): Item => sampleItems().find((one) => one.id === 'speeches') as Item;

/** sc-3898's notices for Dinner and Mains go out, both courses gone from the menu. */
function twoUnlinked(over: Partial<ScheduleStart> & { name: string }): ScheduleStart {
  return start({
    items: linkedItems().map((one) =>
      one.id === 'mains' || one.id === 'dinner' ? { ...one, course: null } : one,
    ),
    courses: sampleCourses().filter((one) => one.id !== 'k1' && one.id !== 'k2'),
    unlinked: ['Dinner', 'Mains go out'],
    ...over,
  });
}

/** sc-3898's notice for Mains go out, its Dismiss just failed (sc-128276). */
function unlinkedFailed(name: string, why: DismissFailure): ScheduleStart {
  return start({
    name,
    items: linkedItems().map((one) => (one.id === 'mains' ? { ...one, course: null } : one)),
    courses: sampleCourses().filter((one) => one.id !== 'k2'),
    unlinked: ['Mains go out'],
    notDismissed: [{ title: 'Mains go out', why }],
    focus: 'dismiss',
  });
}

/** One word wider than the page can give it: the Owner field takes 120 characters (sc-63743). */
function ownedBy(owner: string, name: string): ScheduleStart {
  const items = sampleItems().map((one) => (one.id === 'seated' ? { ...one, owner } : one));
  const seated = items.find((one) => one.id === 'seated') as Item;

  return start({ name, items, panel: { kind: 'edit', id: 'seated' }, form: formOf(seated) });
}

const lateFood = (items: readonly Item[]): Item => items.find((one) => one.id === 'late') as Item;

function editingLate(over: Partial<ScheduleStart> & { name: string }): ScheduleStart {
  const items = over.items ?? linkedItems();

  return start({
    items,
    panel: { kind: 'edit', id: 'late' },
    form: formOf(lateFood(items)),
    ...over,
  });
}

const LONG_FR = 'Plat principal : filet de bœuf et purée de patates douces';
const LONG_PT = 'Prato principal: filé ao molho de pimenta com purê e farofa';

function longCourse(name: string, label: string): ScheduleStart {
  return start({
    name: label,
    items: linkedItems(),
    courses: sampleCourses().map((one) => (one.id === 'k2' ? { ...one, name } : one)),
  });
}

export const LONG_COURSE_NAMES = [LONG_FR, LONG_PT];

/** sc-216033's rows: plain, both pills, a long course name, a long title with a long hyphenated owner, and both pills after midnight. */
export function narrowItems(): Item[] {
  return [
    item('plain', 'Doors open', '2026-11-06T17:00', 30, null, 'Ebele Nwosu', 'Venue'),
    item('pills', 'Grand entrance', '2026-11-06T17:30', 15, null, 'Ngozi Obi', 'Aunt', {
      fixed: true,
      guests: true,
    }),
    item('course', 'Dinner', '2026-11-06T18:00', 75, null, 'Femi Ade', 'Host', { course: 'k2' }),
    item(
      'long',
      'The bride’s and the groom’s families thank everybody who travelled',
      '2026-11-06T19:30',
      30,
      null,
      'Oluwaseun Okonkwo-Williams',
      'Father of the bride',
    ),
    item('late', 'Late food', '2026-11-07T00:30', 30, null, 'Amara Eze', 'Kitchen', {
      fixed: true,
      guests: true,
    }),
  ];
}

const narrow = (name: string, over: Partial<ScheduleStart> = {}): ScheduleStart =>
  start({ ...longCourse(LONG_PT, name), items: narrowItems(), ...over });

/** sc-220062's rows from 641 to 720 px, and sc-221811's to 1022 px: plain, a long course name, a short one that fits, and a long title with a long hyphenated owner. */
const cardItems = (): Item[] => [
  ...narrowItems().filter((one) => ['plain', 'course'].includes(one.id)),
  item('short', 'Cake', '2026-11-06T19:15', 15, null, 'Ngozi Obi', 'Aunt', { course: 'k3' }),
  ...narrowItems().filter((one) => one.id === 'long'),
];

/** The table's own words as the product writes them, so the demo is measured on the real lengths (sc-216033). */
export function tableWords(locale: string): {
  starts: string;
  lasts: string;
  item: string;
  owner: string;
  role: string;
  fixed: string;
  shown: string;
  move: string;
  moveOf: (title: string) => string;
  courseTag: (name: string) => string;
  marks: Readonly<Record<Mark, string>>;
} {
  const t = i18next.getFixedT(locale.slice(0, 2));

  return {
    starts: t('schedule.starts'),
    lasts: t('schedule.lasts'),
    item: t('schedule.item'),
    owner: t('schedule.owner'),
    role: t('schedule.role'),
    fixed: t('schedule.fixed'),
    shown: t('schedule.shown'),
    move: t('runMove.move'),
    moveOf: (title) => t('runMove.moveOf', { title }),
    courseTag: (name) => t('schedule.courseTag', { name }),
    marks: { done: t('runView.done'), running: t('night.now'), skipped: t('night.rowSkipped') },
  };
}

/** The breadcrumb's and the switch's words as the product writes them, so 320 px is measured on the real lengths (sc-220063). */
export function crumbWords(locale: string): {
  crumb: string;
  events: string;
  title: string;
  run: string;
  views: string;
  assistant: { assistant: string; unavailable: string };
} {
  const t = i18next.getFixedT(locale.slice(0, 2));

  return {
    crumb: t('schedule.crumb'),
    events: t('schedule.events'),
    title: t('schedule.title'),
    run: t('runView.title'),
    views: t('night.switch'),
    assistant: { assistant: t('assistant.title'), unavailable: t('assistant.unavailable') },
  };
}

const after = (id: string, title: string): Place => ({ kind: 'after', id, title });

/** sc-3894: Speeches lasts 45 minutes now, as someone else saved it after the list was shown. */
const speechesLonger = (): Item[] =>
  sampleItems().map((one) => (one.id === 'speeches' ? { ...one, lasts: 45 } : one));

/** sc-3894: two cues with no length at 20:00, ahead of First dance, so a move among them changes the order and no time (pm, 12 Dec). */
function cueItems(): Item[] {
  const items = sampleItems();
  const at = items.findIndex((one) => one.id === 'dance');

  return [
    ...items.slice(0, at),
    item('lights', 'Lights down', '2026-11-06T20:00', 0, 'Ballroom', 'Femi Ade', 'DJ'),
    item('sparklers', 'Sparklers out', '2026-11-06T20:00', 0, 'Ballroom', 'Ebele Nwosu', 'Venue'),
    ...items.slice(at),
  ];
}

const ACTED: Readonly<Record<string, Mark>> = {
  entrance: 'done',
  dinner: 'done',
  speeches: 'done',
  dance: 'skipped',
  dancing: 'running',
};

/** sc-3894's live update on the night: the Grand entrance and Dinner done, Speeches done, First dance running. */
const DANCE_RUNNING: Readonly<Record<string, Mark>> = {
  entrance: 'done',
  dinner: 'done',
  speeches: 'done',
  dance: 'running',
};

/** sc-3894's clock case (pm, 20 Dec): Dinner 19:00 for 30 minutes, started on time and still running, First dance fixed at 20:00. */
function dinnerLate(): Item[] {
  return [
    item('dinner', 'Dinner', '2026-11-06T19:00', 30, 'Ballroom', 'Amara Eze', 'Kitchen'),
    item('speeches', 'Speeches', '2026-11-06T19:30', 10, 'Ballroom', 'Ngozi Obi', 'Aunt'),
    item('dance', 'First dance', '2026-11-06T20:00', 15, 'Ballroom', null, null, { fixed: true }),
    item('cake', 'Cake', '2026-11-06T20:15', 10, 'Ballroom', 'Ebele Nwosu', 'Venue'),
  ];
}

const DINNER_RUNNING: Readonly<Record<string, Mark>> = { dinner: 'running' };

/** sc-3894's refusal: a Saturday in the Garden where a long lunch moved earlier pushes the Farewell toast past the event's end. */
function lateLunch(): Item[] {
  return [
    ...sampleItems(),
    item('brunch', 'Brunch', '2026-11-07T11:00', 60, 'Garden', 'Ebele Nwosu', 'Venue'),
    item('games', 'Lawn games', '2026-11-07T12:00', 120, 'Garden', 'Femi Ade', 'Host'),
    item('toast', 'Farewell toast', '2026-11-07T14:00', 30, 'Garden', 'Ngozi Obi', 'Aunt'),
    item('lunch', 'Long lunch', '2026-11-07T14:30', 120, 'Garden', 'Amara Eze', 'Kitchen'),
  ];
}

const dinnerMoved = (): Change[] => [
  {
    id: 'speeches',
    title: 'Speeches',
    from: minutesAt('2026-11-06T19:15'),
    to: minutesAt('2026-11-06T17:45'),
  },
  {
    id: 'dinner',
    title: 'Dinner',
    from: minutesAt('2026-11-06T17:30'),
    to: minutesAt('2026-11-06T18:15'),
  },
];

const STATES = {
  populated: () => start({ name: 'Friday, three places' }),
  onePlace: () => start({ name: 'Thursday, one place, headed Main', day: DAYS[0] }),
  emptyDay: () => start({ name: 'Saturday, a day with no items', day: DAYS[2] }),
  empty: () =>
    start({ name: 'Nothing scheduled yet, with Start from an earlier schedule', items: [] }),
  emptyNoEarlier: () =>
    start({ name: 'Nothing scheduled yet, and no earlier schedule', items: [], earlier: false }),
  emptyReadOnly: () =>
    start({ name: 'Nothing scheduled yet, read only', items: [], manage: false }),
  copied: () => start({ name: 'Back from an earlier schedule: 13 items added', copy: 'added' }),
  copyRefused: () =>
    start({
      name: 'Back from an earlier schedule: someone else added first',
      items: sampleItems().filter((one) => one.id === 'seated'),
      copy: 'refused',
    }),
  addBlank: () =>
    start({
      name: 'Add item, Save pressed with nothing filled in',
      panel: { kind: 'add' },
      form: blankForm(FRIDAY),
      pressed: true,
      focus: 'title',
    }),
  startOutside: () =>
    start({
      name: 'Add item, a start outside the event',
      panel: { kind: 'add' },
      form: {
        ...blankForm(DAYS[2]),
        title: 'Fireworks',
        time: '22:00',
        lasts: '15',
        place: 'Garden',
      },
      pressed: true,
      focus: 'date',
    }),
  tooLong: () =>
    start({
      name: 'Add item, too long in four fields',
      panel: { kind: 'add' },
      form: {
        ...blankForm(FRIDAY),
        title:
          'Cutting of the cake, with the couple’s families on the stage and the band playing the song both mothers chose',
        time: '21:00',
        lasts: '800',
        owner: 'Kemi Adebayo',
        role: 'Master of ceremonies for the whole evening',
        note: 'Ask the band for the song. '.repeat(20).trim(),
      },
      pressed: true,
      focus: 'lasts',
    }),
  editing: () =>
    start({
      name: 'Editing Speeches, the row tinted',
      panel: { kind: 'edit', id: 'speeches' },
      form: formOf(speeches()),
    }),
  ownerHyphenLong: () =>
    ownedBy(
      'Oluwadamilareoluwatobiloba-Adekunleogundipeadeyemi',
      'Editing Guests seated, an owner one long hyphenated word',
    ),
  ownerOneWord: () =>
    ownedBy(
      'Oluwadamilareoluwatobilobaadekunleogundipeadeyemi',
      'Editing Guests seated, an owner one long word with no hyphen',
    ),
  placeMoved: () =>
    start({
      name: 'Editing, Place changed to another table',
      panel: { kind: 'edit', id: 'speeches' },
      form: { ...formOf(speeches()), place: 'Garden' },
    }),
  newPlace: () =>
    start({
      name: 'Add item, a new place typed',
      panel: { kind: 'add' },
      form: { ...blankForm(FRIDAY), title: 'Sparkler send-off', time: '23:30', place: 'Terrace' },
    }),
  conflict: () =>
    start({
      name: 'Someone else changed it, 412',
      panel: { kind: 'edit', id: 'speeches' },
      form: { ...formOf(speeches()), title: 'Speeches and toasts' },
      conflict: THEIRS,
      focus: 'conflict',
    }),
  deleteConfirm: () =>
    start({
      name: 'Delete item, asking',
      panel: { kind: 'edit', id: 'speeches' },
      form: formOf(speeches()),
      asking: true,
      focus: 'ask',
    }),
  undo: () =>
    start({
      name: 'Deleted, with Undo for 10 seconds',
      items: sampleItems().filter((one) => one.id !== 'speeches'),
      deleted: speeches(),
    }),
  saveFailed: () =>
    start({
      name: 'Save failed on the network',
      panel: { kind: 'edit', id: 'speeches' },
      form: { ...formOf(speeches()), title: 'Speeches and toasts' },
      failed: 'save',
      focus: 'failed',
    }),
  deleteFailed: () =>
    start({
      name: 'Delete failed on the network',
      panel: { kind: 'edit', id: 'speeches' },
      form: formOf(speeches()),
      failed: 'delete',
      focus: 'failed',
    }),
  undoFailed: () =>
    start({
      name: 'Undo failed, the item stays deleted',
      items: sampleItems().filter((one) => one.id !== 'speeches'),
      unrestored: speeches().title,
      failed: 'undo',
      focus: 'failed',
    }),
  gone: () =>
    start({
      name: 'Someone else deleted it, 404 on Save',
      items: sampleItems().filter((one) => one.id !== 'speeches'),
      panel: { kind: 'edit', id: 'speeches' },
      form: { ...formOf(speeches()), title: 'Speeches and toasts' },
      failed: 'gone',
      focus: 'failed',
    }),
  atLimit: () =>
    start({
      name: 'Add item when the event holds 200',
      items: atLimit(),
      panel: { kind: 'add' },
      form: { ...blankForm(FRIDAY), title: 'Fireworks', time: '23:00', place: 'Garden' },
      limit: true,
      focus: 'limit',
    }),
  readOnly: () => start({ name: 'Read only, without run_of_show.manage', manage: false }),
  narrow: () => narrow('Five rows that fit 320 px, with Move'),
  narrowReadOnly: () => narrow('The same rows, read only', { manage: false }),
  narrowNight: () =>
    narrow('The same rows on the night: two done, one running, one skipped', {
      running: true,
      marks: { plain: 'done', pills: 'running', course: 'skipped', late: 'done' },
    }),
  card: () => narrow('Four rows inside the card, with Move', { items: cardItems() }),
  cardReadOnly: () =>
    narrow('The same four rows, read only', { items: cardItems(), manage: false }),
  courseEmpty: () => editingLate({ name: 'Editing Late food, Course empty: No course' }),
  coursePicker: () =>
    editingLate({
      name: 'The course list open, in menu order, two linked elsewhere',
      courseOpen: true,
      focus: 'course',
    }),
  courseMove: () =>
    editingLate({
      name: 'Main chosen, linked to Mains go out: asking before the link moves',
      moveTo: 'k2',
      focus: 'move',
    }),
  courseMoving: () => {
    const items = linkedItems();
    return editingLate({
      name: 'Move the link pressed: Main waits for Save',
      items,
      form: { ...formOf(lateFood(items)), course: 'k2' },
    });
  },
  courseLinked: () =>
    start({ name: 'Linked items: the course beside the title', items: linkedItems() }),
  courseNone: () =>
    editingLate({
      name: 'No courses on the menu: the list points to the Menu page',
      items: sampleItems(),
      courses: [],
      courseOpen: true,
      focus: 'course',
    }),
  courseRefused: () =>
    editingLate({
      name: 'Without menu.read: no Course field, the rest as before',
      menuRead: false,
    }),
  courseUnlinked: () =>
    start({
      name: 'Main removed from the menu: Mains go out no longer linked',
      items: linkedItems().map((one) => (one.id === 'mains' ? { ...one, course: null } : one)),
      courses: sampleCourses().filter((one) => one.id !== 'k2'),
      unlinked: ['Mains go out'],
    }),
  dismissOffline: () =>
    unlinkedFailed('Dismiss with no connection: the notice stays and says so', 'offline'),
  dismissRefused: () =>
    unlinkedFailed('Dismiss refused by the server: the notice stays and says so', 'refused'),
  dismissRefusedAgain: () =>
    start({
      ...unlinkedFailed(
        'Press Dismiss again: it is refused again, a new line that is read again, then goes through',
        'refused',
      ),
      failsNext: ['refused'],
    }),
  dismissFails: () =>
    start({
      ...unlinkedFailed(
        'Press Dismiss: it fails once with no connection, then goes through',
        'offline',
      ),
      notDismissed: [],
      failsNext: ['offline'],
      focus: null,
    }),
  dismissTwo: () =>
    twoUnlinked({
      name: 'Two notices: the line only under the one whose Dismiss failed',
      notDismissed: [{ title: 'Dinner', why: 'offline' }],
      focus: 'dismiss',
    }),
  dismissTwoFailed: () =>
    twoUnlinked({
      name: 'Two notices, both Dismiss failed: each keeps its own line (press Mains go out’s Dismiss: it fails with no connection, then goes through)',
      notDismissed: [
        { title: 'Mains go out', why: 'refused' },
        { title: 'Dinner', why: 'offline' },
      ],
      failsNext: ['offline'],
      focus: 'dismiss',
    }),
  dismissTwoFails: () =>
    twoUnlinked({
      name: 'Press Dismiss on Mains go out (refused), then on Dinner (no connection): each keeps its own line, then presses go through',
      failsNext: ['refused', 'offline'],
    }),
  dismissFormOpen: () =>
    start({
      ...unlinkedFailed(
        'Dismiss failed with an item’s form open, at desktop width: the form says nothing',
        'offline',
      ),
      panel: { kind: 'edit', id: 'speeches' },
      form: formOf(speeches()),
    }),
  courseLongFr: () => longCourse(LONG_FR, 'A long course name, cut short on the row, in fr-FR'),
  courseLongPt: () => longCourse(LONG_PT, 'A long course name, cut short on the row, in pt-BR'),
  sevenDays: () =>
    start({
      name: 'Seven days, the tabs wrap to a second row',
      items: sevenDayItems(),
      days: SEVEN_DAYS,
    }),
  placePicker: () => start({ name: 'The place picker open (at 40rem and under)', picking: true }),
  formPage: () =>
    start({
      name: 'The form as its own page (at 40rem and under)',
      panel: { kind: 'edit', id: 'speeches' },
      form: formOf(speeches()),
    }),
  screens: () => start({ name: 'Show on a screen: a link for each place', screens: 'list' }),
  screensReplace: () =>
    start({ name: 'Replace link, asking first in the row', screens: 'replace' }),
  screensReplaced: () => start({ name: 'The Ballroom’s link replaced', screens: 'replaced' }),
  screensRefused: () =>
    start({ name: 'Copy refused by the browser: the link selected', screens: 'refused' }),
  screensLoading: () =>
    start({ name: 'The links loading: three rows held at their height', screens: 'loading' }),
  screensFailed: () => start({ name: 'The links did not load, with Try again', screens: 'failed' }),
  screensReplaceFailed: () =>
    start({ name: 'Replace link failed: the old link kept', screens: 'replaceFailed' }),
  cues: () =>
    start({
      name: 'Schedule links: the crew link first, then a cue link for each owner',
      cues: 'list',
    }),
  cuesReplace: () =>
    start({ name: 'Replace link for Kemi Adebayo, asking first in the row', cues: 'replace' }),
  cuesReplaced: () => start({ name: 'Kemi Adebayo’s cue link replaced', cues: 'replaced' }),
  cuesRefused: () =>
    start({ name: 'Copy refused by the browser: Kemi Adebayo’s link selected', cues: 'refused' }),
  cuesLoading: () => start({ name: 'The links loading', cues: 'loading' }),
  cuesFailed: () => start({ name: 'The links did not load, with Try again', cues: 'failed' }),
  cuesReplaceFailed: () =>
    start({ name: 'Replace link failed: Kemi Adebayo’s old link kept', cues: 'replaceFailed' }),
  ownersErased: () =>
    start({
      name: 'Owner names erased a year on: the role stands alone, and a Finished event has no Schedule links',
      items: withoutOwners(),
      ownersErased: true,
      marks: ACTED,
    }),
  ownersErasedEditing: () =>
    start({
      name: 'Editing an item whose owner name was erased: Role stays, no Owner field',
      items: withoutOwners(),
      ownersErased: true,
      marks: ACTED,
      panel: { kind: 'edit', id: 'speeches' },
      form: formOf(withoutOwners().find((one) => one.id === 'speeches') as Item),
    }),
  ownersErasedReadOnly: () =>
    start({
      name: 'Owner names erased, read only',
      items: withoutOwners(),
      ownersErased: true,
      marks: ACTED,
      manage: false,
    }),
  ownersErasedStale: () =>
    start({
      name: 'A page left open across the run: Save item is refused, then Close',
      staleErased: true,
      marks: ACTED,
      panel: { kind: 'edit', id: 'speeches' },
      form: { ...formOf(speeches()), title: 'Speeches and toasts', owner: 'Bisi Adeleke' },
    }),
  noOwners: () =>
    start({
      name: 'No item has an owner: Schedule links still offered',
      items: sampleItems().map((one) => ({ ...one, owner: null, role: null })),
    }),
  crewNoOwners: () =>
    start({
      name: 'Schedule links with no owners: the crew link alone',
      items: withoutOwners(),
      cues: 'list',
    }),
  crewFinished: () =>
    start({ name: 'The event Finished: no Schedule links, owners or not', terminal: 'finished' }),
  crewCalledOff: () =>
    start({ name: 'The event called off: no Schedule links', terminal: 'calledOff' }),
  crewFinishing: () =>
    start({
      name: 'The event Finished while Schedule links is open: it closes by itself after 5 seconds here',
      terminal: 'finishing',
      cues: 'list',
    }),
  crewCopied: () =>
    start({ name: 'The crew link copied: the line names which link', cues: 'crewCopied' }),
  crewRefused: () =>
    start({
      name: 'Copy refused by the browser: the crew link selected',
      cues: 'crewRefused',
    }),
  crewReplace: () =>
    start({ name: 'Replace link for the crew link, asking first', cues: 'crewReplace' }),
  crewReplaced: () =>
    start({ name: 'The crew link replaced, the cue links untouched', cues: 'crewReplaced' }),
  crewReplaceFailed: () =>
    start({
      name: 'Replace link failed: the old crew link kept',
      cues: 'crewReplaceFailed',
    }),
  movePlaces: () =>
    start({
      name: 'Move on Dinner: the places on the Ballroom’s track',
      moving: { id: 'dinner', place: null, stale: false },
    }),
  moveChanges: () =>
    start({
      name: 'Dinner After Speeches: the list of changed times, Move and Cancel · Esc',
      moving: { id: 'dinner', place: after('speeches', 'Speeches'), stale: false },
    }),
  moveCollision: () =>
    start({
      name: 'Speeches After Dancing: First dance keeps its fixed time, and the collision flag',
      moving: { id: 'speeches', place: after('dancing', 'Dancing'), stale: false },
    }),
  moveClock: () =>
    start({
      name: 'At 19:40, Dinner running over: Cake After Dinner, no flag',
      items: dinnerLate(),
      marks: DINNER_RUNNING,
      clock: '2026-11-06T19:40',
      moving: {
        id: 'cake',
        place: after('dinner', 'Dinner'),
        stale: false,
        read: '2026-11-06T19:40',
      },
    }),
  moveClockHeld: () =>
    start({
      name: 'The same list still open at 19:50: no flag, as the clock was read at 19:40',
      items: dinnerLate(),
      marks: DINNER_RUNNING,
      clock: '2026-11-06T19:50',
      moving: {
        id: 'cake',
        place: after('dinner', 'Dinner'),
        stale: false,
        read: '2026-11-06T19:40',
      },
    }),
  moveClockAgain: () =>
    start({
      name: 'At 19:50, Cake After Dinner chosen again: Speeches would run into First dance',
      items: dinnerLate(),
      marks: DINNER_RUNNING,
      clock: '2026-11-06T19:50',
      moving: {
        id: 'cake',
        place: after('dinner', 'Dinner'),
        stale: false,
        read: '2026-11-06T19:50',
      },
    }),
  moveStaleNext: () =>
    start({
      name: 'Dinner After Speeches, someone changes Speeches first: press Move for the 412',
      moving: { id: 'dinner', place: after('speeches', 'Speeches'), stale: false },
      staleNext: speechesLonger(),
    }),
  moveStale: () =>
    start({
      name: 'The 412: the list again as the schedule now stands, Move and Cancel · Esc',
      items: speechesLonger(),
      moving: { id: 'dinner', place: after('speeches', 'Speeches'), stale: true },
    }),
  moveOutside: () =>
    start({
      name: 'Long lunch After Brunch: Farewell toast would start after the event, Cancel · Esc only',
      items: lateLunch(),
      day: DAYS[2],
      moving: { id: 'lunch', place: after('brunch', 'Brunch'), stale: false },
    }),
  moveGoneNext: () =>
    start({
      name: 'Late food After Speeches, First dance starts first: press Move for the 409',
      moving: { id: 'late', place: after('speeches', 'Speeches'), stale: false },
      marksNext: DANCE_RUNNING,
    }),
  moveGone: () =>
    start({
      name: 'The 409: After Speeches is gone, the places again under the amber line',
      marks: DANCE_RUNNING,
      moving: { id: 'late', place: null, stale: true },
    }),
  moveNoneLeft: () =>
    start({
      name: 'Dinner’s place gone and none left: the amber line, No place is left, Cancel · Esc',
      marks: { entrance: 'done', speeches: 'running' },
      moving: { id: 'dinner', place: null, stale: true },
    }),
  moveDeletedNext: () =>
    start({
      name: 'Dinner After Speeches, someone deletes Dinner first: press Move for the 412',
      moving: { id: 'dinner', place: after('speeches', 'Speeches'), stale: false },
      deletedNext: true,
    }),
  moveDeleted: () => {
    const items = sampleItems();
    const dinner = items.find((one) => one.id === 'dinner');

    return start({
      name: 'Dinner deleted under its Move: the amber line and Cancel · Esc only',
      items: items.filter((one) => one.id !== 'dinner'),
      moving: {
        id: 'dinner',
        place: null,
        stale: true,
        ...(dinner == null ? {} : { gone: goneOf(items, dinner) }),
      },
    });
  },
  moveOfflineNext: () =>
    start({
      name: 'Dinner After Speeches, the connection drops: press Move for the line, again to move',
      moving: { id: 'dinner', place: after('speeches', 'Speeches'), stale: false },
      offlineNext: true,
    }),
  moveOffline: () =>
    start({
      name: 'Not moved: check your connection, Move and Cancel · Esc again',
      moving: { id: 'dinner', place: after('speeches', 'Speeches'), stale: false, offline: true },
    }),
  moveNoTimes: () =>
    start({
      name: 'Lights down After Sparklers out: No times change, Move and Cancel · Esc',
      items: cueItems(),
      moving: { id: 'lights', place: after('sparklers', 'Sparklers out'), stale: false },
    }),
  moveMoved: () =>
    start({
      name: '2 items moved, with Undo for 10 seconds',
      items: withChanges(sampleItems(), dinnerMoved()),
      moved: dinnerMoved(),
      movedId: 'dinner',
    }),
  moveUndoRefused: () =>
    start({
      name: '2 items moved, Speeches edited since: Undo restores nothing and says so',
      items: withChanges(sampleItems(), dinnerMoved()),
      moved: dinnerMoved(),
      movedId: 'dinner',
      changedSince: { title: 'Speeches', deleted: false },
    }),
  moveUndoDeleted: () =>
    start({
      name: '2 items moved, Speeches deleted since: Undo names it from the move’s own list',
      items: withChanges(sampleItems(), dinnerMoved()).filter((one) => one.id !== 'speeches'),
      moved: dinnerMoved(),
      movedId: 'dinner',
      changedSince: { title: 'Speeches', deleted: true },
    }),
  moveUndoOffline: () =>
    start({
      name: '2 items moved, the connection drops: press Undo for the line, Undo again to restore',
      items: withChanges(sampleItems(), dinnerMoved()),
      moved: dinnerMoved(),
      movedId: 'dinner',
      undoOffline: true,
    }),
  moveUnderWay: () =>
    start({
      name: 'On the night: Dinner done, Speeches running, so places begin after Speeches',
      marks: { entrance: 'done', dinner: 'done', speeches: 'running' },
    }),
  moveLate: () =>
    start({
      name: 'Later on the night: First dance skipped, Dancing running, so Late food has no place',
      marks: ACTED,
    }),
} satisfies Record<string, () => ScheduleStart>;

export type ScheduleStateName = keyof typeof STATES;

export const SCHEDULE_STATES = Object.keys(STATES) as ScheduleStateName[];

export function scheduleStart(raw: string | null): ScheduleStart {
  const name: ScheduleStateName =
    raw != null && Object.hasOwn(STATES, raw) ? (raw as ScheduleStateName) : 'populated';

  return STATES[name]();
}

const LOCALES = ['en-GB', 'en-US', 'fr-FR', 'es-ES', 'pt-BR'] as const;

export function readerOf(locale: string | null, zone: string | null): Reader {
  return {
    locale: LOCALES.find((one) => one === locale) ?? HOME_READER.locale,
    zone: zone === 'away' ? 'America/New_York' : EVENT_ZONE,
  };
}

export function scheduleAt(state?: ScheduleStateName, extra = ''): string {
  const query = [state == null ? null : `state=${state}`, extra === '' ? null : extra]
    .filter(Boolean)
    .join('&');

  return `/demo/events/${SCHEDULE_EVENT}/schedule${query === '' ? '' : `?${query}`}`;
}

function link(state: ScheduleStateName): DemoLink {
  return { to: scheduleAt(state), name: STATES[state]().name };
}

export const SCHEDULE_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The page: day tabs, a table per place, empty',
    states: (
      [
        'populated',
        'onePlace',
        'emptyDay',
        'empty',
        'emptyNoEarlier',
        'emptyReadOnly',
        'copied',
        'copyRefused',
        'readOnly',
      ] as const
    ).map(link),
  },
  {
    name: 'The item form and its refusals',
    states: (
      [
        'addBlank',
        'startOutside',
        'tooLong',
        'editing',
        'ownerHyphenLong',
        'ownerOneWord',
        'placeMoved',
        'newPlace',
        'atLimit',
      ] as const
    ).map(link),
  },
  {
    name: 'Course, a menu course linked to an item (sc-3898)',
    states: [
      ...(
        [
          'courseEmpty',
          'coursePicker',
          'courseMove',
          'courseMoving',
          'courseLinked',
          'courseNone',
          'courseRefused',
          'courseUnlinked',
        ] as const
      ).map(link),
      ...(
        [
          'dismissOffline',
          'dismissRefused',
          'dismissRefusedAgain',
          'dismissFails',
          'dismissTwo',
          'dismissTwoFailed',
          'dismissTwoFails',
          'dismissFormOpen',
        ] as const
      ).map(link),
      {
        to: scheduleAt('dismissOffline'),
        name: 'Dismiss failed at 320 CSS px: the line wraps under the notice (narrow the window)',
      },
      {
        to: scheduleAt('dismissTwoFailed'),
        name: 'Both Dismiss failed at 320 CSS px: each line wraps under its own notice (narrow the window)',
      },
      { to: scheduleAt('courseLongFr', 'locale=fr-FR'), name: STATES.courseLongFr().name },
      { to: scheduleAt('courseLongPt', 'locale=pt-BR'), name: STATES.courseLongPt().name },
      {
        to: scheduleAt('coursePicker'),
        name: 'The course list as a sheet at 40rem and under (narrow the window)',
      },
    ],
  },
  {
    name: 'Move, with the places, the changed times and Undo (sc-3894)',
    states: [
      { to: scheduleAt('populated'), name: 'Drag a Ballroom row by its handle onto another row' },
      ...(
        [
          'movePlaces',
          'moveChanges',
          'moveCollision',
          'moveClock',
          'moveClockHeld',
          'moveClockAgain',
          'moveStaleNext',
          'moveStale',
          'moveGoneNext',
          'moveGone',
          'moveNoneLeft',
          'moveDeletedNext',
          'moveDeleted',
          'moveOfflineNext',
          'moveOffline',
          'moveNoTimes',
          'moveOutside',
          'moveMoved',
          'moveUndoRefused',
          'moveUndoDeleted',
          'moveUndoOffline',
          'moveUnderWay',
          'moveLate',
        ] as const
      ).map(link),
      { to: scheduleAt('readOnly'), name: 'Read only: no Move and no handle' },
      { to: scheduleAt('movePlaces', 'locale=fr-FR'), name: 'The places, read in fr-FR' },
      {
        to: scheduleAt('moveChanges'),
        name: 'The list at 320 CSS px (narrow the window)',
      },
    ],
  },
  {
    name: 'Someone else’s change, delete and Undo',
    states: (['conflict', 'deleteConfirm', 'undo'] as const).map(link),
  },
  {
    name: 'When the network or someone else gets in the way',
    states: (['saveFailed', 'deleteFailed', 'undoFailed', 'gone'] as const).map(link),
  },
  {
    name: 'Show on a screen, the room screen’s links (sc-3897)',
    states: (
      [
        'screens',
        'screensReplace',
        'screensReplaced',
        'screensRefused',
        'screensLoading',
        'screensFailed',
        'screensReplaceFailed',
      ] as const
    ).map(link),
  },
  {
    name: 'Schedule links: one link for the whole crew, then each owner’s cue link (sc-212706, sc-3896)',
    states: [
      ...(
        [
          'cues',
          'crewNoOwners',
          'crewFinished',
          'crewCalledOff',
          'crewFinishing',
          'crewCopied',
          'crewRefused',
          'crewReplace',
          'crewReplaced',
          'crewReplaceFailed',
          'cuesReplace',
          'cuesReplaced',
          'cuesRefused',
          'cuesReplaceFailed',
          'cuesLoading',
          'cuesFailed',
          'noOwners',
        ] as const
      ).map(link),
      { to: scheduleAt('cues', 'locale=es-ES'), name: 'Schedule links, read in es-ES' },
      { to: scheduleAt('cues', 'locale=fr-FR'), name: 'Schedule links, read in fr-FR' },
      { to: scheduleAt('cues', 'locale=pt-BR'), name: 'Schedule links, read in pt-PT' },
      { to: scheduleAt('empty'), name: 'An empty schedule: no Schedule links' },
      { to: scheduleAt('readOnly'), name: 'Read only: no Schedule links, as no Show on a screen' },
    ],
  },
  {
    name: 'Once owner names are erased (Schedule-OwnerErased, sc-206777)',
    states: (
      ['ownersErased', 'ownersErasedEditing', 'ownersErasedReadOnly', 'ownersErasedStale'] as const
    ).map(link),
  },
  {
    name: 'At 40rem and under (narrow the window)',
    states: (['placePicker', 'formPage'] as const).map(link),
  },
  {
    name: 'At 320, nothing scrolls sideways and words stay whole (sc-216033)',
    states: (['narrow', 'narrowReadOnly', 'narrowNight'] as const).flatMap((state) => [
      link(state),
      ...(['es-ES', 'fr-FR', 'pt-BR'] as const).map((locale) => ({
        to: scheduleAt(state, `locale=${locale}`),
        name: `${STATES[state]().name}, in ${locale}`,
      })),
    ]),
  },
  {
    name: 'At 641, 750 and 799, the breadcrumb and switch beside the sidebar (sc-223248)',
    states: [
      link('narrowNight'),
      ...(['es-ES', 'fr-FR', 'pt-BR'] as const).map((locale) => ({
        to: scheduleAt('narrowNight', `locale=${locale}`),
        name: `${STATES.narrowNight().name}, in ${locale}`,
      })),
    ],
  },
  {
    name: 'At 641, 680 and 720, long rows stay inside the card (sc-220062)',
    states: (['card', 'cardReadOnly'] as const).flatMap((state) => [
      link(state),
      ...(['es-ES', 'fr-FR', 'pt-BR'] as const).map((locale) => ({
        to: scheduleAt(state, `locale=${locale}`),
        name: `${STATES[state]().name}, in ${locale}`,
      })),
    ]),
  },
  {
    name: 'At 721, 1000 and 1022, the same rows stay inside the card (sc-221811)',
    states: (['card', 'cardReadOnly'] as const).flatMap((state) => [
      link(state),
      ...(['es-ES', 'fr-FR', 'pt-BR'] as const).map((locale) => ({
        to: scheduleAt(state, `locale=${locale}`),
        name: `${STATES[state]().name}, in ${locale}`,
      })),
    ]),
  },
  {
    name: 'At 1023, 1030 and 1040 in French, five rows keep the owner inside the card (sc-224581)',
    states: (['narrow', 'narrowReadOnly'] as const).map((state) => ({
      to: scheduleAt(state, 'locale=fr-FR'),
      name: `${STATES[state]().name}, in fr-FR`,
    })),
  },
  {
    name: 'From 1061 to 1100, the planning day’s five rows need no sideways scroll (sc-225354)',
    states: [
      link('narrow'),
      ...(['es-ES', 'fr-FR', 'pt-BR'] as const).map((locale) => ({
        to: scheduleAt('narrow', `locale=${locale}`),
        name: `${STATES.narrow().name}, in ${locale}`,
      })),
    ],
  },
  {
    name: 'From 1023 to 1060, the running night’s five rows stay inside the card (sc-224983)',
    states: [
      link('narrowNight'),
      ...(['es-ES', 'fr-FR', 'pt-BR'] as const).map((locale) => ({
        to: scheduleAt('narrowNight', `locale=${locale}`),
        name: `${STATES.narrowNight().name}, in ${locale}`,
      })),
    ],
  },
  {
    name: 'The day tabs keep their words whole, from 375 to 1440 (sc-64803)',
    states: [
      { to: scheduleAt('populated', 'locale=fr-FR'), name: 'Three days, read in fr-FR' },
      { to: scheduleAt('editing', 'locale=fr-FR'), name: 'Three days, Edit item open, in fr-FR' },
      { to: scheduleAt('populated', 'locale=es-ES'), name: 'Three days, read in es-ES' },
      { to: scheduleAt('populated', 'locale=pt-BR'), name: 'Three days, read in pt-BR' },
      { to: scheduleAt('sevenDays'), name: STATES.sevenDays().name },
      { to: scheduleAt('sevenDays', 'locale=fr-FR'), name: 'Seven days, read in fr-FR' },
    ],
  },
  {
    name: 'Times in the reader’s locale and zone',
    states: [
      { to: scheduleAt('populated', 'locale=en-US'), name: 'Read in en-US' },
      { to: scheduleAt('populated', 'locale=fr-FR'), name: 'Read in fr-FR' },
      { to: scheduleAt('populated', 'zone=away'), name: 'The reader in New York, the zone named' },
      { to: scheduleAt('addBlank', 'zone=away'), name: 'The form, the reader in New York' },
    ],
  },
];

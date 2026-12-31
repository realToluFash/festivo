import { type OwnShift, asOwnShift } from './myNight.ts';
import { type PhoneHint, asPhoneHint } from './phoneHint.ts';

/** An event's roster (sc-3906), with its jobs and shifts (sc-3908), as the API answers and the hub publishes it. Every time is an instant with the event's offset. */

/** How far a person's own link got (sc-3912), or why none can be given; Copied and Shared (the app's share sheet, sc-77903) are both handed out and not yet marked as sent. */
export type StaffLink = 'none' | 'copied' | 'shared' | 'sent' | 'opened' | 'no_mobile' | 'erased';

export interface StaffLinkText {
  state: 'sending' | 'held' | 'waits';
  until: string | null;
}

/** Send the briefing to {n} texts `unsent`, Send to {n} changed `changed` (sc-95657). */
export type BriefingTextScope = 'unsent' | 'changed';

/** What a briefing send started, and who it held for credits, each with their own Copy link. */
export interface BriefingTextSent {
  result: StaffTextResult;
  heldPeople: { id: string; fullName: string }[];
}

/** sc-3931's check before Text the link or Text links to {n} (sc-77904); `people` is the {n}. */
export interface StaffTextCheck {
  people: number;
  noMobile: number;
  stopped: number;
  messages: number;
  credits: { used: number; after: number };
  waitForCredits: number;
  quiet: { people: number; until: string | null } | null;
  /** Those with no price to send at (sc-148721), in none of the other counts: a press for them alone records on their rows why. */
  unpriced: number;
  /** The prices this check was worked out at, sealed (sc-148721): given back on the press, so no text is held above them. */
  rates: string | null;
}

/** What a press started, each person in one count only. */
export interface StaffTextResult {
  sending: number;
  held: number;
  waits: number;
  until: string | null;
  noMobile: number;
  stopped: number;
}

const LINK_TEXT_STATES: readonly StaffLinkText['state'][] = ['sending', 'held', 'waits'];

function asLinkText(raw: unknown): StaffLinkText | null | undefined {
  if (raw === null) return null;
  if (
    !isRecord(raw) ||
    !LINK_TEXT_STATES.includes(raw.state as StaffLinkText['state']) ||
    !(raw.until === null || typeof raw.until === 'string')
  )
    return undefined;

  return { state: raw.state as StaffLinkText['state'], until: raw.until };
}

export function asStaffTextCheck(raw: unknown): StaffTextCheck | null {
  if (!isRecord(raw) || !isRecord(raw.credits)) return null;
  const { people, noMobile, stopped, messages, waitForCredits, quiet } = raw;
  const { used, after } = raw.credits;
  const counts = [people, noMobile, stopped, messages, waitForCredits, used, after];

  if (!counts.every((one) => typeof one === 'number')) return null;
  if (
    quiet !== null &&
    (!isRecord(quiet) ||
      typeof quiet.people !== 'number' ||
      !(quiet.until === null || typeof quiet.until === 'string'))
  )
    return null;

  return {
    people: people as number,
    noMobile: noMobile as number,
    stopped: stopped as number,
    messages: messages as number,
    credits: { used: used as number, after: after as number },
    waitForCredits: waitForCredits as number,
    quiet:
      quiet === null
        ? null
        : { people: quiet.people as number, until: quiet.until as string | null },
    unpriced: typeof raw.unpriced === 'number' ? raw.unpriced : 0,
    rates: typeof raw.rates === 'string' ? raw.rates : null,
  };
}

export function asBriefingTextSent(raw: unknown): BriefingTextSent | null {
  if (!isRecord(raw) || !Array.isArray(raw.heldPeople)) return null;
  const result = asStaffTextResult(raw.result);
  const heldPeople = raw.heldPeople.flatMap((one: unknown) =>
    isRecord(one) && typeof one.id === 'string' && typeof one.fullName === 'string'
      ? [{ id: one.id, fullName: one.fullName }]
      : [],
  );

  return result == null || heldPeople.length !== raw.heldPeople.length
    ? null
    : { result, heldPeople };
}

export function asStaffTextResult(raw: unknown): StaffTextResult | null {
  if (!isRecord(raw)) return null;
  const { sending, held, waits, until, noMobile, stopped } = raw;

  return [sending, held, waits, noMobile, stopped].every((one) => typeof one === 'number') &&
    (until === null || typeof until === 'string')
    ? {
        sending: sending as number,
        held: held as number,
        waits: waits as number,
        until,
        noMobile: noMobile as number,
        stopped: stopped as number,
      }
    : null;
}

/** Where a person's briefing stands (sc-3917): Changed since sent is a briefed person whose station, shift or lead moved since. */
export type StaffBriefing = 'none' | 'sent' | 'read' | 'changed';

/** The last copy of a person's link from the briefing, and whether it was then marked as sent; `by` is who copied or marked it. */
export interface StaffBriefingCopy {
  by: string | null;
  at: string;
  marked: boolean;
}

export type StaffChangeKind =
  | 'start_time'
  | 'end_time'
  | 'shift_added'
  | 'shift_removed'
  | 'shift_retimed'
  | 'more_changes'
  | 'no_shift_left'
  | 'job'
  | 'date'
  | 'venue';

const CHANGE_KINDS: readonly StaffChangeKind[] = [
  'start_time',
  'end_time',
  'shift_added',
  'shift_removed',
  'shift_retimed',
  'more_changes',
  'no_shift_left',
  'job',
  'date',
  'venue',
];

/** One line of a change notice waiting to go (sc-4333): shift lines carry instants, a start or end time line its new time in `start` and its old in `oldStart`, the job and venue lines names, the date line days, More changes a count. */
export interface StaffChange {
  kind: StaffChangeKind;
  start: string | null;
  end: string | null;
  oldStart: string | null;
  oldEnd: string | null;
  /** On a start or end time line, a time on another day than this one names its day; every time does when null. */
  on: string | null;
  /** The shift moved a week or more, so each weekday on the line carries its date. */
  dated: boolean;
  new: string | null;
  old: string | null;
  count: number;
}

/** Where a person's change notice stands (sc-4333), for the roster's Briefing column; null before their briefing went and whenever nothing has reached them, so the row stays sc-3917's. By text (sc-96965), `quiet` is held for quiet hours until `goesAt`, with the recipient's own offset, and `failed` was not delivered while the row reads Changed since sent. */
export type StaffNotice =
  | { state: 'waiting'; goesAt: string; changes: StaffChange[] }
  | { state: 'quiet'; goesAt: string }
  | { state: 'told'; at: string; channel: string; ending: StaffNoticeEnding | null }
  | { state: 'failed'; reason: StaffNoticeFailure; code: string | null };

/** Why a change notice's text was not delivered: no credits left, or the carrier's reason as sc-3946 words it. */
export type StaffNoticeFailure =
  | 'no_credits'
  | 'number_not_in_use'
  | 'number_cannot_receive_texts'
  | 'phone_off'
  | 'blocked_by_network'
  | 'no_country_price'
  | 'no_reason_given';

const NOTICE_FAILURES: readonly StaffNoticeFailure[] = [
  'no_credits',
  'number_not_in_use',
  'number_cannot_receive_texts',
  'phone_off',
  'blocked_by_network',
  'no_country_price',
  'no_reason_given',
];

/** How a change notice reaches a person (sc-96965): push, else a text, never both; `stopped` is a number that stopped texts, `none` neither push nor a number. */
export type StaffNoticeReach = 'push' | 'text' | 'stopped' | 'none';

const NOTICE_REACHES: readonly StaffNoticeReach[] = ['push', 'text', 'stopped', 'none'];

/** The call-off's or End now's notice, when that is what told them. */
export type StaffNoticeEnding = 'called_off' | 'ended';

export type StaffAccess = 'view' | 'check_in' | 'floor' | 'pass' | 'run';

export const STAFF_ACCESS: readonly StaffAccess[] = ['view', 'check_in', 'floor', 'pass', 'run'];

export interface StaffEntryShift {
  id: string;
  startsAt: string;
  endsAt: string;
  /** They said from their link they can't make it (sc-112434); they stay on it. */
  cantMakeIt: boolean;
}

export type StationKind = 'place' | 'section';

/** A seating table, by the seating plan's id and name. */
export interface StationTable {
  id: string;
  name: string;
}

/** A section's `name` is bare ("Section A"); the client writes its table count beside it. A place has no tables. */
export interface StationRef {
  id: string;
  name: string;
  kind: StationKind;
  tables: StationTable[];
}

export interface StaffEntry {
  id: string;
  fullName: string;
  mobile: string | null;
  email: string | null;
  job: { id: string; name: string } | null;
  station: StationRef | null;
  stations: StationRef[];
  stationRemoved: string | null;
  leads: boolean;
  floorLead: boolean;
  shifts: StaffEntryShift[];
  link: StaffLink;
  /** Who copied or marked it as sent; null for Opened and No link yet. */
  linkBy: string | null;
  linkAt: string | null;
  /** `text` when a text of the link made it Link sent (sc-77904): "Sent by", not "Marked as sent by". */
  linkVia: 'text' | null;
  /** Their last text of the link still sending or waiting (sc-77904); `until` is "HH:mm" their time. */
  linkText: StaffLinkText | null;
  linkTextNotDeliveredAt: string | null;
  /** Why that text never went, where its number's country has no price to send at (sc-148721). */
  linkTextNotDeliveredReason: 'no_country_price' | 'no_reason_given' | null;
  textsStopped: boolean;
  briefing: StaffBriefing;
  briefingCopy: StaffBriefingCopy | null;
  contactsErased: boolean;
  notice: StaffNotice | null;
  /** Signed in to the app with notifications allowed, so a change notice reaches them by push (sc-4333). */
  inApp: boolean;
  noticeReach: StaffNoticeReach;
}

export interface StaffJob {
  id: string;
  name: string;
  access: StaffAccess;
}

export interface StaffShift {
  id: string;
  job: string;
  startsAt: string;
  endsAt: string;
  needed: number;
  people: string[];
  /** Those on it who said they can't make it (sc-112434): still in `people`, and counted out of Coverage. */
  cantMakeIt: string[];
}

export interface StationPlace {
  id: string;
  name: string;
  pass: boolean;
  people: string[];
  lead: string | null;
  dishes: number;
}

export interface StationSection {
  id: string;
  name: string;
  tables: StationTable[];
  people: string[];
  lead: string | null;
}

/** `dishedAt` is a place id, the Pass's when the item has none. */
export interface StationCourse {
  id: string;
  name: string;
  /** When the course was first fired during service (sc-4009); null before. From then its items' stations can't change. */
  firedAt: string | null;
  items: { name: string; dishedAt: string }[];
}

/** Places come Pass first; `walk` is the kitchen places after the Pass, never the Pass itself. */
export interface StaffStations {
  places: StationPlace[];
  sections: StationSection[];
  floorLead: string | null;
  courses: StationCourse[];
  walk: string[];
}

export interface StaffPlan {
  staff: StaffEntry[];
  jobs: StaffJob[];
  shifts: StaffShift[];
  stations: StaffStations;
  /** The house rules (sc-3917), shown as Before you start on everyone's shift page. */
  rules: string | null;
  /** Once the retention run erased who worked it (sc-206777): the plan stays, and its empty places say nothing. */
  erased?: boolean;
}

/** `job` and `shift` by id; on an edit, `job` left out keeps the person's. */
export interface StaffDetails {
  fullName: string;
  mobile?: { countryCode: string; number: string } | null;
  email?: string | null;
  job?: string | null;
  shift?: string | null;
  allowShared?: boolean;
}

/** One reviewed row of a pasted list (sc-209812): `sharedWith` the roster entries, and `allowShared` the batch's other rows, confirmed as sharing the number. */
export interface StaffBatchPerson extends StaffDetails {
  sharedWith?: string[];
}

/** The API's StaffBatchRules::PEOPLE_MAXIMUM. */
export const STAFF_BATCH_MAXIMUM = 200;

/** Times are wall-clock in the event's zone, `2026-11-07T16:00`. */
export interface ShiftDetails {
  startsAt: string;
  endsAt: string;
  needed: number;
}

export interface StaffAnswer {
  staff: StaffEntry;
  member: string | null;
}

/** The API's StaffMember::NAME_MAXIMUM, in visible characters. */
export const STAFF_NAME_MAXIMUM = 200;

/** The API's StaffJob::NAME_MAXIMUM, in visible characters. */
export const JOB_NAME_MAXIMUM = 60;

/** The API's station place name limit, in visible characters (sc-3910). */
export const STATION_NAME_MAXIMUM = 60;

/** The API's Event::STAFF_RULES_MAXIMUM, in code points (sc-3917). */
export const STAFF_RULES_MAXIMUM = 2000;

/** The API's StaffShift::NEEDED_MAXIMUM. */
export const SHIFT_NEEDED_MAXIMUM = 50;

const LINKS: readonly StaffLink[] = [
  'none',
  'copied',
  'shared',
  'sent',
  'opened',
  'no_mobile',
  'erased',
];

const KINDS: readonly StationKind[] = ['place', 'section'];

const BRIEFINGS: readonly StaffBriefing[] = ['none', 'sent', 'read', 'changed'];

function asBriefingCopy(raw: unknown): StaffBriefingCopy | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;
  const { by, at, marked } = raw;

  return text(by) && typeof at === 'string' && typeof marked === 'boolean'
    ? { by, at, marked }
    : undefined;
}

function asChange(raw: unknown): StaffChange | null {
  if (!isRecord(raw)) return null;
  const { kind, start, end, oldStart, oldEnd, count } = raw;
  const on = raw.on ?? null;
  const dated = raw.dated ?? false;

  return CHANGE_KINDS.includes(kind as StaffChangeKind) &&
    text(start) &&
    text(end) &&
    text(oldStart) &&
    text(oldEnd) &&
    text(raw.new) &&
    text(raw.old) &&
    text(on) &&
    typeof count === 'number' &&
    typeof dated === 'boolean'
    ? {
        kind: kind as StaffChangeKind,
        start,
        end,
        oldStart,
        oldEnd,
        new: raw.new,
        old: raw.old,
        count,
        on,
        dated,
      }
    : null;
}

function asNotice(raw: unknown): StaffNotice | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) return undefined;

  switch (raw.state) {
    case 'waiting': {
      const changes = every(raw.changes, asChange);

      return typeof raw.goesAt === 'string' && changes != null
        ? { state: 'waiting', goesAt: raw.goesAt, changes }
        : undefined;
    }
    case 'quiet':
      return typeof raw.goesAt === 'string' ? { state: 'quiet', goesAt: raw.goesAt } : undefined;
    case 'failed': {
      const reason = NOTICE_FAILURES.find((one) => one === raw.reason);
      const code = raw.code ?? null;

      return reason != null && (code === null || typeof code === 'string')
        ? { state: 'failed', reason, code }
        : undefined;
    }
    case 'told': {
      const ending = raw.ending ?? null;

      return typeof raw.at === 'string' &&
        typeof raw.channel === 'string' &&
        (ending === null || ending === 'called_off' || ending === 'ended')
        ? { state: 'told', at: raw.at, channel: raw.channel, ending }
        : undefined;
    }
    default:
      return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value);
}

const text = (value: unknown): value is string | null =>
  value === null || typeof value === 'string';

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');

function asEntryShift(raw: unknown): StaffEntryShift | null {
  if (!isRecord(raw)) return null;
  const { id, startsAt, endsAt, cantMakeIt } = raw;

  return typeof id === 'string' &&
    typeof startsAt === 'string' &&
    typeof endsAt === 'string' &&
    typeof cantMakeIt === 'boolean'
    ? { id, startsAt, endsAt, cantMakeIt }
    : null;
}

function asStationTable(raw: unknown): StationTable | null {
  if (!isRecord(raw)) return null;
  const { id, name } = raw;

  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
}

function asStationRef(raw: unknown): StationRef | null {
  if (!isRecord(raw)) return null;
  const { id, name, kind } = raw;
  const tables = every(raw.tables, asStationTable);

  return typeof id === 'string' &&
    typeof name === 'string' &&
    KINDS.includes(kind as StationKind) &&
    tables != null
    ? { id, name, kind: kind as StationKind, tables }
    : null;
}

function asJobRef(raw: unknown): { id: string; name: string } | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string')
    return undefined;

  return { id: raw.id, name: raw.name };
}

/** An answer from before sc-96965 names no reach: push for one in the app, else a text to a number that has not stopped them. */
function reachOf(inApp: unknown, mobile: unknown, stopped: unknown): StaffNoticeReach {
  if (inApp === true) return 'push';
  if (typeof mobile !== 'string') return 'none';

  return stopped === true ? 'stopped' : 'text';
}

export function asStaffEntry(raw: unknown): StaffEntry | null {
  if (!isRecord(raw)) return null;
  const {
    id,
    fullName,
    mobile,
    email,
    stationRemoved,
    leads,
    floorLead,
    link,
    linkBy,
    linkAt,
    linkVia,
    linkTextNotDeliveredAt,
    linkTextNotDeliveredReason = null,
    textsStopped,
    briefing,
    contactsErased,
    inApp,
  } = raw;
  const linkText = asLinkText(raw.linkText);
  const job = asJobRef(raw.job);
  const briefingCopy = asBriefingCopy(raw.briefingCopy);
  const notice = asNotice(raw.notice);
  const noticeReach =
    raw.noticeReach === undefined
      ? reachOf(inApp, mobile, textsStopped)
      : NOTICE_REACHES.find((one) => one === raw.noticeReach);
  const station = raw.station === null ? null : asStationRef(raw.station);
  const stations = every(raw.stations, asStationRef);
  const shifts = Array.isArray(raw.shifts) ? raw.shifts.map(asEntryShift) : null;

  if (
    typeof id !== 'string' ||
    typeof fullName !== 'string' ||
    !text(mobile) ||
    !text(email) ||
    job === undefined ||
    (raw.station !== null && station == null) ||
    stations == null ||
    !text(stationRemoved) ||
    typeof leads !== 'boolean' ||
    typeof floorLead !== 'boolean' ||
    shifts == null ||
    shifts.some((one) => one == null) ||
    !LINKS.includes(link as StaffLink) ||
    !text(linkBy) ||
    !text(linkAt) ||
    (linkVia !== null && linkVia !== 'text') ||
    linkText === undefined ||
    !text(linkTextNotDeliveredAt) ||
    (linkTextNotDeliveredReason !== null &&
      linkTextNotDeliveredReason !== 'no_country_price' &&
      linkTextNotDeliveredReason !== 'no_reason_given') ||
    typeof textsStopped !== 'boolean' ||
    !BRIEFINGS.includes(briefing as StaffBriefing) ||
    briefingCopy === undefined ||
    notice === undefined ||
    typeof contactsErased !== 'boolean' ||
    typeof inApp !== 'boolean' ||
    noticeReach == null
  )
    return null;

  return {
    id,
    fullName,
    mobile,
    email,
    job,
    station,
    stations,
    stationRemoved,
    leads,
    floorLead,
    shifts: shifts as StaffEntryShift[],
    link: link as StaffLink,
    linkBy,
    linkAt,
    linkVia,
    linkText,
    linkTextNotDeliveredAt,
    linkTextNotDeliveredReason,
    textsStopped,
    briefing: briefing as StaffBriefing,
    briefingCopy,
    contactsErased,
    notice,
    inApp,
    noticeReach,
  };
}

function asStaffJob(raw: unknown): StaffJob | null {
  if (!isRecord(raw)) return null;
  const { id, name, access } = raw;

  return typeof id === 'string' &&
    typeof name === 'string' &&
    STAFF_ACCESS.includes(access as StaffAccess)
    ? { id, name, access: access as StaffAccess }
    : null;
}

function asStaffShift(raw: unknown): StaffShift | null {
  if (!isRecord(raw)) return null;
  const { id, job, startsAt, endsAt, needed, people, cantMakeIt } = raw;

  return typeof id === 'string' &&
    typeof job === 'string' &&
    typeof startsAt === 'string' &&
    typeof endsAt === 'string' &&
    typeof needed === 'number' &&
    strings(people) &&
    strings(cantMakeIt)
    ? { id, job, startsAt, endsAt, needed, people, cantMakeIt }
    : null;
}

function every<T>(raw: unknown, read: (one: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw.map(read);

  return rows.every((row) => row != null) ? (rows as T[]) : null;
}

function asStationPlace(raw: unknown): StationPlace | null {
  if (!isRecord(raw)) return null;
  const { id, name, pass, people, lead, dishes } = raw;

  return typeof id === 'string' &&
    typeof name === 'string' &&
    typeof pass === 'boolean' &&
    strings(people) &&
    text(lead) &&
    typeof dishes === 'number'
    ? { id, name, pass, people, lead, dishes }
    : null;
}

function asStationSection(raw: unknown): StationSection | null {
  if (!isRecord(raw)) return null;
  const { id, name, people, lead } = raw;
  const tables = every(raw.tables, asStationTable);

  return typeof id === 'string' &&
    typeof name === 'string' &&
    tables != null &&
    strings(people) &&
    text(lead)
    ? { id, name, tables, people, lead }
    : null;
}

function asCourseItem(raw: unknown): { name: string; dishedAt: string } | null {
  if (!isRecord(raw)) return null;
  const { name, dishedAt } = raw;

  return typeof name === 'string' && typeof dishedAt === 'string' ? { name, dishedAt } : null;
}

function asStationCourse(raw: unknown): StationCourse | null {
  if (!isRecord(raw)) return null;
  const { id, name } = raw;
  const items = every(raw.items, asCourseItem);
  const firedAt = typeof raw.firedAt === 'string' ? raw.firedAt : null;

  return typeof id === 'string' && typeof name === 'string' && items != null
    ? { id, name, firedAt, items }
    : null;
}

export function asStaffStations(raw: unknown): StaffStations | null {
  if (!isRecord(raw)) return null;
  const places = every(raw.places, asStationPlace);
  const sections = every(raw.sections, asStationSection);
  const courses = every(raw.courses, asStationCourse);
  const { floorLead, walk } = raw;

  return places == null || sections == null || courses == null || !text(floorLead) || !strings(walk)
    ? null
    : { places, sections, floorLead, courses, walk };
}

/** The roster, jobs, shifts and stations, or null when any row is not one this client knows. */
export function asStaffPlan(raw: unknown): StaffPlan | null {
  if (!isRecord(raw)) return null;
  const staff = every(raw.staff, asStaffEntry);
  const jobs = every(raw.jobs, asStaffJob);
  const shifts = every(raw.shifts, asStaffShift);
  const stations = asStaffStations(raw.stations);
  const { rules } = raw;

  return staff == null || jobs == null || shifts == null || stations == null || !text(rules)
    ? null
    : { staff, jobs, shifts, stations, rules, erased: raw.erased === true };
}

/** The whole roster in roster order, or null when any row is not one this client knows. */
export function asStaffRoster(raw: unknown): StaffEntry[] | null {
  if (!isRecord(raw) || !Array.isArray(raw.staff)) return null;
  const rows = raw.staff.map(asStaffEntry);

  return rows.every((row) => row != null) ? (rows as StaffEntry[]) : null;
}

/** Who a link's open page is read by (sc-4235): the entry's own account, another one, or nobody signed in. */
export type StaffLinkReader = 'yours' | 'other' | null;

/** An open link before its code (sc-4235): the event and the job, the number masked, and the roster entry's name only for another signed-in account. */
export interface OpenStaffLink {
  state: 'open';
  event: string;
  job: string | null;
  mobile: PhoneHint | null;
  reader: StaffLinkReader;
  name: string | null;
  /** Read by the entry's own account in a browser: when its session ends, in the event's offset (sc-4235). */
  signedOutAt: string | null;
  /** The event's zone, for the entry's own account alone. */
  timeZone: string | null;
  /** Past the person's access while still clocked in (sc-234): the link opens their clock card alone. */
  pastAccess: boolean;
}

/** Where a person's own link stands (sc-3912). Nothing about the person or the event reaches a caller before sign-in (sc-4235) beyond what an open link shows, and when one opens, in the event's offset; `from` is null while they have no shift. */
export type StaffLinkWindow =
  OpenStaffLink | { state: 'ended' } | { state: 'not_yet'; from: null } | ClosedStaffLink;

/** A link not open yet for someone with a shift (sc-112434): their shifts still to start, soonest first, and what the sign-in on the way shows, as an open link's. */
export interface ClosedStaffLink extends Pick<OpenStaffLink, 'job' | 'mobile' | 'reader' | 'name'> {
  state: 'not_yet';
  from: string;
  event: string;
  /** Who runs the event, for the entry's own account alone. */
  organisation: string | null;
  shifts: OwnShift[];
  longEvent: boolean;
}

export function asStaffLinkWindow(raw: unknown): StaffLinkWindow | null {
  if (typeof raw !== 'object' || raw == null || !('state' in raw)) return null;
  if (raw.state === 'open') return asOpenStaffLink(raw as Record<string, unknown>);
  if (raw.state === 'ended') return { state: raw.state };
  if (raw.state === 'not_yet') {
    if (!('from' in raw)) return { state: 'not_yet', from: null };
    if (typeof raw.from === 'string') return asClosedStaffLink(raw as Record<string, unknown>);
  }

  return null;
}

function asClosedStaffLink(raw: Record<string, unknown>): ClosedStaffLink | null {
  const event = raw.event as Record<string, unknown> | null | undefined;
  const shifts = Array.isArray(raw.shifts) ? raw.shifts.map(asOwnShift) : null;
  if (
    typeof raw.from !== 'string' ||
    typeof event?.name !== 'string' ||
    shifts == null ||
    !shifts.every((one) => one != null) ||
    typeof raw.longEvent !== 'boolean'
  )
    return null;
  const reader = raw.reader === 'yours' || raw.reader === 'other' ? raw.reader : null;

  return {
    state: 'not_yet',
    from: raw.from,
    event: event.name,
    organisation:
      reader === 'yours' && typeof raw.organisation === 'string' ? raw.organisation : null,
    shifts: shifts as OwnShift[],
    longEvent: raw.longEvent,
    job: typeof raw.job === 'string' ? raw.job : null,
    mobile: asPhoneHint(raw.mobile),
    reader,
    name: reader === 'other' && typeof raw.name === 'string' ? raw.name : null,
  };
}

function asOpenStaffLink(raw: Record<string, unknown>): OpenStaffLink | null {
  const event = raw.event as Record<string, unknown> | null | undefined;
  if (typeof event?.name !== 'string') return null;
  const reader = raw.reader === 'yours' || raw.reader === 'other' ? raw.reader : null;

  return {
    state: 'open',
    event: event.name,
    job: typeof raw.job === 'string' ? raw.job : null,
    mobile: asPhoneHint(raw.mobile),
    reader,
    name: reader === 'other' && typeof raw.name === 'string' ? raw.name : null,
    signedOutAt: reader === 'yours' && typeof raw.signedOutAt === 'string' ? raw.signedOutAt : null,
    timeZone: reader === 'yours' && typeof raw.timeZone === 'string' ? raw.timeZone : null,
    pastAccess: raw.pastAccess === true,
  };
}

/** The staffing page's Reminder the day before card (sc-4333): days are the event's calendar days, `next.date` the day the reminder goes, and `sent` only once the last day's reminder has gone. */
export interface StaffReminder {
  on: boolean;
  time: string;
  next: { date: string; count: number } | null;
  notBriefed: number;
  unreachable: number;
  sent: { date: string; count: number } | null;
  concluded: 'called_off' | 'ended' | null;
  /** The next reminder's texts, priced by sc-3931's preview, until one has gone (sc-96965); `short` how many the credits do not cover. */
  texts: { count: number; credits: number; short: number } | null;
  /** The end-of-shift reminders still to come by text, one for each person on each shift (sc-12923). */
  clockOutTexts: number;
}

function asTexts(raw: unknown): StaffReminder['texts'] | undefined {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw)) return undefined;

  return typeof raw.count === 'number' &&
    typeof raw.credits === 'number' &&
    typeof raw.short === 'number'
    ? { count: raw.count, credits: raw.credits, short: raw.short }
    : undefined;
}

function asDayCount(raw: unknown): { date: string; count: number } | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;

  return typeof raw.date === 'string' && typeof raw.count === 'number'
    ? { date: raw.date, count: raw.count }
    : undefined;
}

export function asStaffReminder(raw: unknown): StaffReminder | null {
  if (!isRecord(raw)) return null;
  const { on, time, notBriefed, unreachable, concluded, clockOutTexts } = raw;
  const next = asDayCount(raw.next);
  const sent = asDayCount(raw.sent);
  const texts = asTexts(raw.texts);

  if (
    texts === undefined ||
    typeof on !== 'boolean' ||
    typeof time !== 'string' ||
    next === undefined ||
    sent === undefined ||
    typeof notBriefed !== 'number' ||
    typeof unreachable !== 'number' ||
    typeof clockOutTexts !== 'number' ||
    !(concluded === null || concluded === 'called_off' || concluded === 'ended')
  )
    return null;

  return { on, time, next, notBriefed, unreachable, sent, concluded, texts, clockOutTexts };
}

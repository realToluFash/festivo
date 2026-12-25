import type { FloorRead, FloorTable, ServiceFlags } from './serviceFloor.ts';
import type { Freshness } from './serviceFreshness.ts';
import { visibleLength } from './visibleText.ts';

/** Guest requests from the table (sc-4023), closed Done or Declined with a reason (sc-105569), and Change a plate (sc-105404). */
export const REQUEST_KINDS = ['table', 'plate', 'moment', 'other'] as const;

export type RequestKind = (typeof REQUEST_KINDS)[number];

export const REQUEST_WORDS_MAX = 200;

export const DECLINE_REASON_MAX = 200;

export type RequestOutcome = 'done' | 'declined';

export interface RequestClosed {
  outcome: RequestOutcome;
  /** Null once the account that closed it is gone. */
  by: { name: string; you: boolean } | null;
  at: string;
  reason: string | null;
}

export interface PlateNamed {
  name: string;
  variant: string | null;
}

/** Why Done can't make a change now: the order has left To serve, or a flag rules the dish out. */
export type PlateBlocked = 'stage' | 'flag';

export interface RequestPlate {
  course: { id: string; name: string };
  now: PlateNamed | null;
  next: PlateNamed;
  flags: ServiceFlags;
  blocked: PlateBlocked | null;
}

export type DishRefused = { why: 'allergen'; flag: string } | { why: 'notStated' };

export interface DishOption {
  dish: string;
  variant: string | null;
  name: string;
  variantName: string | null;
  /** Null when the menu never stated its allergens. */
  contains: string[] | null;
  suitable: string[];
  choices: string[];
  refused: DishRefused | null;
}

export interface CoursePlateOptions {
  id: string;
  name: string;
  fired: boolean;
  stage: string | null;
  now: PlateNamed | null;
  changeable: boolean;
  dishes: DishOption[];
}

export interface SeatPlateOptions {
  seat: string;
  guestId: string;
  name: string | null;
  flags: ServiceFlags;
  courses: CoursePlateOptions[];
}

export interface GuestRequestRead {
  id: string;
  table: string;
  seat: string | null;
  kind: RequestKind;
  words: string;
  openedAt: string;
  takenBy: { name: string; you: boolean } | null;
  takenAt: string | null;
  closed: RequestClosed | null;
  canTake: boolean;
  canDone: boolean;
  canDecline: boolean;
  /** Change a plate's card, while it is open. */
  plate?: RequestPlate;
}

export interface RequestForm {
  kind: RequestKind | null;
  /** A seat's name at the table, or null for the whole table. */
  seat: string | null;
  /** Change a plate's new dish and its variant. */
  dish: { dish: string; variant: string | null } | null;
  words: string;
}

export const EMPTY_REQUEST_FORM: RequestForm = { kind: null, seat: null, dish: null, words: '' };

export type RequestField = 'kind' | 'seat' | 'dish' | 'words';

/** Change a plate's dishes as the form has them: `unread` when the read failed, so no new dish can be chosen; `seatRuledOut` when the picked seat has nothing that can change, which marks the seat rather than clearing it. */
export interface PlateDishes {
  unread: boolean;
  seatRuledOut: boolean;
}

/** The fields still missing or too long, in the form’s order: focus goes to the first. */
export function missingRequestFields(
  form: RequestForm,
  dishes: PlateDishes = { unread: false, seatRuledOut: false },
): RequestField[] {
  const missing: RequestField[] = [];
  if (form.kind == null) missing.push('kind');
  if (form.kind === 'plate' && (form.seat == null || dishes.seatRuledOut)) missing.push('seat');
  if (form.kind === 'plate' && (form.dish == null || dishes.unread)) missing.push('dish');
  const words = form.words.trim();
  if (words === '' || visibleLength(words) > REQUEST_WORDS_MAX) missing.push('words');

  return missing;
}

/** Every request at the table, open and closed, oldest first. */
export function requestsAt(floor: FloorRead, tableKey: string): GuestRequestRead[] {
  return (floor.requests ?? []).filter((one) => one.table === tableKey);
}

export function openRequestsAt(floor: FloorRead, tableKey: string): GuestRequestRead[] {
  return requestsAt(floor, tableKey).filter((one) => one.closed == null);
}

export function closedRequestsAt(floor: FloorRead, tableKey: string): GuestRequestRead[] {
  return requestsAt(floor, tableKey).filter((one) => one.closed != null);
}

/** The open list as the card shows it: a request somebody closed first keeps its slot, longest open first, until the person leaves the table (sc-105569). */
export function openSlotsAt(
  floor: FloorRead,
  tableKey: string,
  closedFirst: (request: GuestRequestRead) => boolean,
): GuestRequestRead[] {
  return requestsAt(floor, tableKey).filter((one) => one.closed == null || closedFirst(one));
}

export type RequestAction = 'take' | 'done' | 'decline';

/** The buttons a card offers, in the order it shows them: the API says which the reader may press, and a change of plate that can't be made, as read or as `refused` on a Done, offers Decline only (sc-4026, Decided 7 Dec). */
export function requestActions(
  request: GuestRequestRead,
  refused: PlateBlocked | null = null,
): RequestAction[] {
  if (request.closed != null) return [];
  if ((refused ?? request.plate?.blocked) != null) return request.canDecline ? ['decline'] : [];
  const actions: RequestAction[] = [];
  if (request.canTake) actions.push('take');
  if (request.canDone) actions.push('done');
  if (request.canDecline) actions.push('decline');

  return actions;
}

/** Whole minutes open, from when it was opened to `at`, never negative. */
export function minutesOpen(openedAt: string, at: Date): number {
  return Math.max(0, Math.floor((at.getTime() - new Date(openedAt).getTime()) / 60_000));
}

export type OwnerLine =
  | { kind: 'nobody'; minutes: number }
  | { kind: 'you'; minutes: number }
  | { kind: 'other'; name: string; minutes: number }
  | { kind: 'lead'; lead: string | null; minutes: number };

/** One owner line. A device with No connection counts minutes to the moment it last held the room, so its cards read "as of" that time. */
export function ownerLine(
  request: GuestRequestRead,
  floor: FloorRead,
  freshness: Freshness,
  now: Date,
): OwnerLine {
  const at = freshness.state === 'noConnection' && freshness.asOf != null ? freshness.asOf : now;
  const minutes = minutesOpen(request.openedAt, at);
  if (request.kind === 'moment') return { kind: 'lead', lead: floor.floorLead, minutes };
  if (request.takenBy == null) return { kind: 'nobody', minutes };
  if (request.takenBy.you) return { kind: 'you', minutes };

  return { kind: 'other', name: request.takenBy.name, minutes };
}

export type RouteLine =
  | { kind: 'section'; section: string; people: { name: string; you: boolean }[] }
  | { kind: 'lead'; lead: string | null; section: string | null }
  | { kind: 'moment'; lead: string | null };

/** Where a new request goes, by the rule of who owns one nobody has taken: the people on the table's section, else the floor lead. A moment is the lead's. */
export function routeLine(
  floor: FloorRead,
  table: FloorTable,
  kind: RequestKind | null,
): RouteLine {
  if (kind === 'moment') return { kind: 'moment', lead: floor.floorLead };
  if (table.section != null && table.people.length > 0)
    return {
      kind: 'section',
      section: table.section.name,
      people: table.people.map((one) => ({ name: one.name, you: one.you === true })),
    };

  return { kind: 'lead', lead: floor.floorLead, section: table.section?.name ?? null };
}

/** What pressing Add request does now: stops at a missing field, is refused with No connection (nothing is kept to send later), or sends. */
export function addAttempt(
  form: RequestForm,
  freshness: Freshness,
): { kind: 'missing'; fields: RequestField[] } | { kind: 'offline' } | { kind: 'send' } {
  const fields = missingRequestFields(form);
  if (fields.length > 0) return { kind: 'missing', fields };

  return freshness.state === 'noConnection' ? { kind: 'offline' } : { kind: 'send' };
}

/** I'll do it is sent online and refused with No connection: a kept take would show a request as yours while somebody else has it. */
export function takeAttempt(freshness: Freshness): 'send' | 'offline' {
  return freshness.state === 'noConnection' ? 'offline' : 'send';
}

/** What pressing Decline request does now: stops at a blank or too long reason, is refused with No connection (nothing is kept to send later), or sends. */
export function declineAttempt(reason: string, freshness: Freshness): 'blank' | 'offline' | 'send' {
  const trimmed = reason.trim();
  if (trimmed === '' || visibleLength(trimmed) > DECLINE_REASON_MAX) return 'blank';

  return freshness.state === 'noConnection' ? 'offline' : 'send';
}

/** Seats with a course whose plate can still change. */
export function changeableSeats(seats: readonly SeatPlateOptions[]): SeatPlateOptions[] {
  return seats.filter((seat) => seat.courses.some((course) => course.changeable));
}

import type { FloorRead, FloorTable } from './serviceFloor.ts';
import type { Freshness } from './serviceFreshness.ts';
import { visibleLength } from './visibleText.ts';

/** Guest requests from the table (sc-4023), closed Done or Declined with a reason (sc-105569). Change a plate joins the kinds with sc-105404. */
export const REQUEST_KINDS = ['table', 'moment', 'other'] as const;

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
}

export interface RequestForm {
  kind: RequestKind | null;
  /** A seat's name at the table, or null for the whole table. */
  seat: string | null;
  words: string;
}

export const EMPTY_REQUEST_FORM: RequestForm = { kind: null, seat: null, words: '' };

export type RequestField = 'kind' | 'words';

/** The fields still missing or too long, in the form’s order: focus goes to the first. */
export function missingRequestFields(form: RequestForm): RequestField[] {
  const missing: RequestField[] = [];
  if (form.kind == null) missing.push('kind');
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

export type RequestAction = 'take' | 'done' | 'decline';

/** The buttons a card offers, in the order it shows them: the API says which the reader may press. */
export function requestActions(request: GuestRequestRead): RequestAction[] {
  if (request.closed != null) return [];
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

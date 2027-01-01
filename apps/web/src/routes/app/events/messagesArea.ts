import type {
  AutomaticSendRow,
  GuestMessageDetails,
  GuestMessageRow,
  GuestMessageState,
} from '@soirely/api-client';
import { type Who, byGuest, overLimits } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { HANDLED_FOCUS } from '../../../pageArrival.ts';

export const NOT_REPLIED: Who = {
  kind: 'conditions',
  conditions: [{ type: 'notReplied' }],
  pick: 'notReplied',
};

/** Write to them on the Guests card opens New message to Hasn't replied. */
export function writingToNotReplied(eventId: string) {
  return {
    to: `/app/events/${encodeURIComponent(eventId)}/messages`,
    state: { write: 'notReplied' },
  } as const;
}

export function writesToNotReplied(state: unknown): boolean {
  return (
    typeof state === 'object' && state != null && 'write' in state && state.write === 'notReplied'
  );
}

/** Invite the new guests after an import (sc-3781) opens New message to exactly the guests it created. */
export function writingToGuests(eventId: string, ids: readonly string[]) {
  return {
    to: `/app/events/${encodeURIComponent(eventId)}/messages`,
    state: { write: 'chosen', ids: [...ids] },
  } as const;
}

/** Who Send reminder left out of the selection, by reason (sc-3981). */
export interface LeftOut {
  replied: number;
  notInvited: number;
}

/** Send reminder (sc-3981) opens New message to the guests it chose, carrying who it left out for the line under To. */
export function remindingGuests(eventId: string, ids: readonly string[], left: LeftOut) {
  const write = writingToGuests(eventId, ids);

  return {
    to: write.to,
    state: { ...write.state, leftOut: { replied: left.replied, notInvited: left.notInvited } },
  } as const;
}

/** Which Who hasn't picked a message was opened from: every course, or one course's own. */
export interface FromPicks {
  course: string | null;
}

/** Write to them on Who hasn't picked (sc-216604) opens New message to the party leads it chose, with ‹ See picks back to that list. */
export function writingFromPicks(eventId: string, ids: readonly string[], from: FromPicks) {
  const write = writingToGuests(eventId, ids);

  return {
    to: write.to,
    state: { ...write.state, picks: { course: from.course }, ...HANDLED_FOCUS },
  } as const;
}

export function fromPicks(state: unknown): FromPicks | null {
  if (typeof state !== 'object' || state == null || !('picks' in state)) return null;
  const picks = state.picks;

  if (typeof picks !== 'object' || picks == null || !('course' in picks)) return null;

  return { course: typeof picks.course === 'string' ? picks.course : null };
}

export function backToPicks(eventId: string, { course }: FromPicks) {
  const list = `/app/events/${encodeURIComponent(eventId)}/menu/picks`;

  return {
    to: course == null ? list : `${list}?course=${encodeURIComponent(course)}`,
    state: { wrote: true, ...HANDLED_FOCUS },
  } as const;
}

export function wroteFromPicks(state: unknown): boolean {
  return typeof state === 'object' && state != null && 'wrote' in state && state.wrote === true;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0;
}

/** Who Send reminder left out, or null when New message was not opened by it or it left nobody out. */
export function leftOutOf(state: unknown): LeftOut | null {
  if (typeof state !== 'object' || state == null || !('leftOut' in state)) return null;
  const left = state.leftOut;

  if (typeof left !== 'object' || left == null) return null;
  const replied = count('replied' in left ? left.replied : 0);
  const notInvited = count('notInvited' in left ? left.notInvited : 0);

  return replied + notInvited === 0 ? null : { replied, notInvited };
}

/** One sentence per reason that applies, each with its own count, joined by a space. */
export function leftOutWords(t: TFunction, { replied, notInvited }: LeftOut): string | null {
  const sentences = [
    ...(replied > 0 ? [t('eventMessages.leftOutReplied', { count: replied })] : []),
    ...(notInvited > 0 ? [t('eventMessages.leftOutNotInvited', { count: notInvited })] : []),
  ];

  return sentences.length === 0 ? null : sentences.join(' ');
}

export function sameIds(one: readonly string[], other: readonly string[]): boolean {
  const others = new Set(other);

  return one.length === other.length && one.every((id) => others.has(id));
}

export function writesToGuests(state: unknown): Who | null {
  if (typeof state !== 'object' || state == null || !('write' in state) || !('ids' in state))
    return null;
  const ids = Array.isArray(state.ids)
    ? state.ids.filter((id): id is string => typeof id === 'string')
    : [];

  return state.write === 'chosen' && ids.length > 0 ? { kind: 'chosen', ids } : null;
}

/** An invitation's To from Send invitations (sc-3971), a quick pick on an invitation only. */
export const NOT_YET_INVITED: Who = {
  kind: 'conditions',
  conditions: [{ type: 'notInvited' }],
  pick: 'notInvited',
};

/** Send invitations on Guests opens New message on the invitation to Not yet invited; Send invitation on a guest's details, to that guest. */
export function sendingInvitations(eventId: string, guestId: string | null = null) {
  return {
    to: `/app/events/${encodeURIComponent(eventId)}/messages`,
    state: { invite: guestId ?? 'notInvited' },
  } as const;
}

/** The selection bar's Send invitations (sc-166734) opens New message on the invitation to exactly the guests it holds. */
export function invitingGuests(eventId: string, ids: readonly string[]) {
  return {
    to: `/app/events/${encodeURIComponent(eventId)}/messages`,
    state: { invite: 'chosen', ids: [...ids] },
  } as const;
}

/** Who an invitation arriving from Guests is to, or null when the composer was not opened on one. */
export function invitationTo(state: unknown): Who | null {
  if (typeof state !== 'object' || state == null || !('invite' in state)) return null;

  const invite = state.invite;
  if (typeof invite !== 'string' || invite === '') return null;
  if (invite === 'notInvited') return NOT_YET_INVITED;
  if (invite !== 'chosen') return { kind: 'chosen', ids: [invite] };

  return writesToGuests({ write: 'chosen', ids: 'ids' in state ? state.ids : [] });
}

/** Whether the invitation came from the bar, whose Who gets it lists the chosen as chips even for one, as Send reminder's does. */
export function invitesChosen(state: unknown): boolean {
  return (
    typeof state === 'object' && state != null && 'invite' in state && state.invite === 'chosen'
  );
}

/** An invitation's note: optional, and never over the message's limit, counted as the API counts it. */
export function noteTooLong(note: string): boolean {
  return overLimits('', note).message != null;
}

export type Field = 'who' | 'subject' | 'message';

/** The form's order, which focus follows to the first refusal (sc-3942). */
export const FIELDS: readonly Field[] = ['who', 'subject', 'message'];

export type Refusal = 'chooseOne' | 'subjectTooLong' | 'enterMessage' | 'messageTooLong';

export type Refusals = Partial<Record<Field, Refusal>>;

/** What Send refuses before asking the API, counted as the API counts, with the ends trimmed; text past a limit stays in the field. */
export function refusalsOf(who: Who, subject: string, message: string): Refusals {
  const refusals: Refusals = overLimits(subject, message);

  if (who.kind === 'chosen' && who.ids.length === 0) refusals.who = 'chooseOne';
  if (message.trim() === '') refusals.message = 'enterMessage';

  return refusals;
}

export function firstRefused(refusals: Refusals): Field | null {
  return FIELDS.find((field) => refusals[field] != null) ?? null;
}

/** The API's 422 names `guestIds` for an empty choice, and `audience` for an event with no guests at all; `conditions` is said beside Send instead. */
export function fieldOfPath(path: string): Field | null {
  if (path === 'guestIds' || path === 'audience') return 'who';
  if (path === 'subject' || path === 'message') return path;

  return null;
}

export type ListItem<C> =
  | { kind: 'conversation'; at: string; conversation: C }
  | { kind: 'automatic'; at: string; row: AutomaticSendRow };

/** A section's rows: each conversation at its latest message, and each day's automatic send among them, newest first (sc-3974). */
export function newestFirst<C extends { messages: readonly { sentAt: string }[] }>(
  conversations: readonly C[],
  automatic: readonly AutomaticSendRow[],
): ListItem<C>[] {
  const items: ListItem<C>[] = [
    ...conversations.map((conversation) => ({
      kind: 'conversation' as const,
      at: conversation.messages[conversation.messages.length - 1]?.sentAt ?? '',
      conversation,
    })),
    ...automatic.map((row) => ({ kind: 'automatic' as const, at: row.sentAt, row })),
  ];

  return items.sort((one, other) => Date.parse(other.at) - Date.parse(one.at));
}

/** A message that has not gone and will not go as it stands: Scheduled, or ended without going (sc-3963). */
export function unsent(state: GuestMessageState): boolean {
  return (
    state === 'scheduled' ||
    state === 'cancelled' ||
    state === 'too_late' ||
    state === 'nobody_matched'
  );
}

/** A message as one read found it, and when that read started, so of two reads of it the one started later wins. */
export type MessageRead = { message: GuestMessageDetails; at: number };

export function peopleOf(message: Pick<GuestMessageDetails, 'deliveries' | 'untold'>): number {
  return new Set([
    ...byGuest(message.deliveries).map((lines) => lines[0]?.guestId),
    ...(message.untold ?? []).map((one) => one.guestId),
  ]).size;
}

function summaryOf(message: GuestMessageDetails): GuestMessageRow {
  const { message: _message, guestIds: _guestIds, deliveries: _deliveries, ...summary } = message;

  return { ...summary, deliveries: peopleOf(message) };
}

/** Each message in its row's place, or, when the list no longer holds it, among the rest by when it was sent. */
export function withMessages(
  rows: readonly GuestMessageRow[],
  messages: readonly GuestMessageDetails[],
): GuestMessageRow[] {
  const all = [...rows];

  for (const message of messages) {
    const row = summaryOf(message);
    const at = all.findIndex((one) => one.id === message.id);
    const older = all.findIndex((one) => Date.parse(one.sentAt) <= Date.parse(message.sentAt));

    if (at !== -1) all[at] = row;
    else all.splice(older === -1 ? all.length : older, 0, row);
  }

  return all;
}

/** The list as its read started at `readAt` found it, each message a conversation has read since standing in for its row, and one the list has yet to hold above the rest, newest first, of two sent in the same second the one heard later: a row counts down, goes back to Scheduled or out of the list with its stream, however long the list's own read waits (lead's review of #6741 on sc-134137). */
export function withStream(
  rows: readonly GuestMessageRow[],
  readAt: number,
  stream: ReadonlyMap<string, MessageRead>,
): GuestMessageRow[] {
  const newer = new Map<string, GuestMessageRow>();

  for (const { message, at } of stream.values())
    if (at > readAt) newer.set(message.id, summaryOf(message));

  const listed = new Set(rows.map((row) => row.id));

  return [
    ...[...newer.values()]
      .reverse()
      .filter((row) => !listed.has(row.id))
      .sort((one, other) => Date.parse(other.sentAt) - Date.parse(one.sentAt)),
    ...rows.map((row) => newer.get(row.id) ?? row),
  ];
}

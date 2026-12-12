import { eventPhase } from '@soirely/domain';

import type { Guest } from './guests.ts';
import { figure } from './guestsWords.ts';

/** sc-3981's English, kept in the demo; [en] owns the words and the developer puts them in the four locales. */
export const RDW = {
  sendReminder: 'Send reminder',
  sendReminderLine: 'Opens New message with them chosen.',
  nobody: 'Nobody to remind.',
} as const;

const repliedLeftOut = (count: number) =>
  count === 1
    ? '1 guest who has replied was left out.'
    : `${figure(count)} guests who have replied were left out.`;

const notInvitedLeftOut = (count: number) =>
  count === 1
    ? '1 guest who was never sent an invitation was left out.'
    : `${figure(count)} guests who were never sent an invitation were left out.`;

const selectedReplied = (count: number) =>
  count === 1 ? '1 selected guest has replied.' : `${figure(count)} selected guests have replied.`;

const selectedNotInvited = (count: number) =>
  count === 1
    ? '1 selected guest was never sent an invitation.'
    : `${figure(count)} selected guests were never sent an invitation.`;

/** Who Send reminder left out, by reason: replied (Coming, Not sure yet, Not coming) and never sent an invitation (not yet invited, or a walk-in). */
export interface LeftOut {
  replied: number;
  notInvited: number;
}

export interface Reminder extends LeftOut {
  chosen: Guest[];
}

/** A guest Send reminder can remind: invited and no reply, as the No reply tab holds them (sc-3788). Companions are rows inside their guest and never reach here. */
export function remindable(guest: Pick<Guest, 'reply'>): boolean {
  return guest.reply === 'noReply';
}

function hasReplied(guest: Pick<Guest, 'reply'>): boolean {
  return guest.reply === 'coming' || guest.reply === 'notSure' || guest.reply === 'notComing';
}

export function reminderOf(list: readonly Guest[], selected: ReadonlySet<string>): Reminder {
  const picked = list.filter((one) => selected.has(one.id));

  return {
    chosen: picked.filter(remindable),
    replied: picked.filter(hasReplied).length,
    notInvited: picked.filter((one) => one.reply === 'notYet' || one.reply === 'walkIn').length,
  };
}

/** One sentence per reason that applies, joined by a space. Null with nobody left out. */
export function leftOutLine({ replied, notInvited }: LeftOut): string | null {
  const sentences = [
    ...(replied > 0 ? [repliedLeftOut(replied)] : []),
    ...(notInvited > 0 ? [notInvitedLeftOut(notInvited)] : []),
  ];

  return sentences.length === 0 ? null : sentences.join(' ');
}

export function nobodyWords({ replied, notInvited }: LeftOut): string[] {
  return [
    RDW.nobody,
    ...(replied > 0 ? [selectedReplied(replied)] : []),
    ...(notInvited > 0 ? [selectedNotInvited(notInvited)] : []),
  ];
}

const DAY_MS = 86_400_000;
export const SENDS_AFTER_DAYS = 30;

/** Whether the event can send: not a Draft, not deleted, and not finished more than 30 days ago (sc-3942). */
export function eventSends(
  event: { status: Parameters<typeof eventPhase>[0]['status']; startsAt: string; endsAt: string },
  now: Date,
  deleted = false,
): boolean {
  if (deleted || event.status === 'draft') return false;
  if (eventPhase(event, now) !== 'finished') return true;

  return now.getTime() - Date.parse(event.endsAt) <= SENDS_AFTER_DAYS * DAY_MS;
}

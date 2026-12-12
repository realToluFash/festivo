import { eventPhase } from '@soirely/domain';

import type { Guest } from './guests.ts';
import { figure } from './guestsWords.ts';

/** sc-3981's English, kept in the demo; [en] owns the words and the developer puts them in the four locales. */
export const RDW = {
  sendReminder: 'Send reminder',
  sendReminderLine: 'Opens New message with them chosen.',
  nobody: 'Nobody to remind.',
} as const;

const haveReplied = (count: number) =>
  count === 1 ? '1 has replied' : `${figure(count)} have replied`;

const neverInvited = (count: number) =>
  count === 1 ? '1 was never sent an invitation' : `${figure(count)} were never sent an invitation`;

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

/** The reasons that apply, joined: "2 have replied and 1 was never sent an invitation". Null with nobody left out. */
export function leftOutReasons({ replied, notInvited }: LeftOut): string | null {
  const reasons = [
    ...(replied > 0 ? [haveReplied(replied)] : []),
    ...(notInvited > 0 ? [neverInvited(notInvited)] : []),
  ];

  return reasons.length === 0 ? null : reasons.join(' and ');
}

export function leftOutLine(left: LeftOut): string | null {
  const reasons = leftOutReasons(left);

  return reasons == null ? null : `Left out: ${reasons}.`;
}

export function nobodyWords(left: LeftOut): string[] {
  const reasons = leftOutReasons(left);

  return [
    RDW.nobody,
    ...(reasons == null ? [] : [`${reasons.charAt(0).toUpperCase()}${reasons.slice(1)}.`]),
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

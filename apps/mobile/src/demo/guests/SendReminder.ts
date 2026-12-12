import type { Closed } from '@soirely/domain';

import type { Messages } from '../messages/MessagesModel.ts';
import type { SampleGuest } from './GuestsSample.ts';

/** sc-155983: who a guest's details offer Send reminder to: an invited guest with no reply, to a member with messages.manage, on an event that can send. A companion has no reply of their own, so their row never has it. */
export function remindOffered(
  kind: SampleGuest['kind'] | 'held',
  managesMessages: boolean,
  closed: Closed | null,
): boolean {
  return managesMessages && closed == null && kind === 'noreply';
}

/** sc-155983: the guest a reminder was opened from, and the reminder's own thread. */
export interface WayBack {
  guest: string;
  thread: string;
}

export function wayBackOf(guest: string, before: Messages, after: Messages): WayBack | null {
  return after === before || after.thread == null ? null : { guest, thread: after.thread.id };
}

/** The guest New message's ‹ Back returns to: only while the open draft is the reminder itself, not a New message or another draft opened since. */
export function leavesTo(way: WayBack | null, m: Messages): string | null {
  return way != null && m.open?.kind === 'draft' && m.thread?.id === way.thread ? way.guest : null;
}

/** Guests shows a guest's details, or none: the way back lasts while that guest stays open, and ends once the host closes them or opens another. */
export function stillOpen(way: WayBack | null, open: string | null): WayBack | null {
  return way != null && way.guest === open ? way : null;
}

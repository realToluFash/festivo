import type { Closed } from '@soirely/domain';

import type { SampleGuest } from './GuestsSample.ts';

/** sc-155983: who a guest's details offer Send reminder to: an invited guest with no reply, to a member with messages.manage, on an event that can send. A companion has no reply of their own, so their row never has it. */
export function remindOffered(
  kind: SampleGuest['kind'] | 'held',
  managesMessages: boolean,
  closed: Closed | null,
): boolean {
  return managesMessages && closed == null && kind === 'noreply';
}

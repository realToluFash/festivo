import { type InvitationId, reconnect } from './model.ts';
import { swap } from './nav.ts';
import { change, guestState } from './store.ts';

/** Every way to connect from an open invitation, because the host may have withdrawn it meanwhile. */
export function checkAgain(id: InvitationId): void {
  const { withdrawing } = guestState();
  change(reconnect);
  if (withdrawing === id) swap('withdrawn');
}

import type { AccountDeletionReceipt } from '@soirely/api-client';

/** What the signed-out screen says: the receipt, or the day an account already being deleted is gone by. */
export type HeldDeletion = { receipt: AccountDeletionReceipt } | { goneBy: string | null };

/** In memory only: the session it belonged to is over, and the next launch opens at Welcome. */
let held: HeldDeletion | null = null;

export function holdDeletion(deletion: HeldDeletion): void {
  held = deletion;
}

export function heldDeletion(): HeldDeletion | null {
  return held;
}

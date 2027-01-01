import { type DeletionState, deletionStart } from '@soirely/api-client';
import { Redirect } from 'expo-router';
import { useState } from 'react';

import { type HeldDeletion, heldDeletion } from '../src/accountDeleted.ts';
import { DeleteEnd } from '../src/components/DeleteEnd.tsx';
import { useDrawnStep } from '../src/components/DeleteAccount.tsx';

/** Signed out by now, so no app around it: the receipt, or what signing in again says until the account is gone (sc-206806). */
export default function AccountDeleted() {
  const [state] = useState(() => {
    const held = heldDeletion();

    return held == null ? null : ended(held);
  });
  const step = useDrawnStep(state);

  return step == null ? <Redirect href="/welcome" /> : <DeleteEnd step={step} to="/welcome" />;
}

function ended(held: HeldDeletion): DeletionState {
  const start = deletionStart(false);

  return 'receipt' in held
    ? { ...start, step: { at: 'receipt' }, receipt: held.receipt }
    : { ...start, step: { at: 'pending' }, goneBy: held.goneBy };
}

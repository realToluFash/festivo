import { type DeletionFlow, deletionStart } from '@soirely/api-client';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { accountDeletion, heldDeletion, resumed } from './accountDeletion.ts';
import { focusWhenFree } from './layers.ts';
import { refreshAccount } from './session.ts';
import { type Deletion, useDeletion } from './useDeletion.ts';

/** What sends somebody to Your account to delete it, as /delete-account does with a member signed in. */
export const TO_DELETION = { deleteAccount: true };

const quietly = () => undefined;

/** Deleting the account from inside Your account (sc-206806): its receipt is on /delete-account, as the session has ended. */
export function useAccountDeletion(): {
  deletion: Deletion | null;
  /** Pressed, and what the account takes is still being read. */
  checking: boolean;
  start: () => void;
} {
  const navigate = useNavigate();
  const location = useLocation();
  const [held] = useState(() => {
    const back = heldDeletion();

    return back?.place === 'account' ? back : null;
  });
  const asked = (location.state as Partial<typeof TO_DELETION> | null)?.deleteAccount === true;
  const [flow, setFlow] = useState<DeletionFlow | null>(() => {
    if (held != null) return resumed(held, quietly);

    return asked ? accountDeletion('account', quietly) : null;
  });
  const deletion = useDeletion(flow, {
    trip: held?.trip,
    onKeep: () => {
      if (deletion?.state.owned.some((one) => one.done != null)) void refreshAccount();
      setFlow(null);
      focusWhenFree(() => document.querySelector<HTMLElement>('#delete-account button'));
    },
  });
  const receipt = deletion?.state.receipt ?? null;

  useEffect(() => {
    if (receipt != null) void navigate('/delete-account', { replace: true, state: { receipt } });
  }, [navigate, receipt]);

  useEffect(() => {
    if (!asked) return;
    void navigate({ pathname: location.pathname }, { replace: true, state: null });
  }, [asked, location.pathname, navigate]);

  // A flow with nothing read yet is one just started, from the button or from /delete-account.
  useEffect(() => {
    if (flow != null && flow.state().account == null && flow.state().turn === 0) void flow.begin();
  }, [flow]);

  return {
    deletion,
    checking: deletion != null && deletion.state.turn === 0,
    start: () => {
      if (flow == null) setFlow(accountDeletion('account', quietly, deletionStart(false)));
    },
  };
}

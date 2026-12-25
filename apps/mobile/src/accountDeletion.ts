import {
  type DeletionAct,
  DeletionFlow,
  type DeletionPhrase,
  type DeletionState,
  type DeletionTyped,
  deletionStart,
} from '@soirely/api-client';
import { formatEventWeekday, formatTimeOfDay } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { api } from './api.ts';
import { dateLocale } from './i18n/index.ts';
import { askPasskey, passkeysHere } from './passkey.ts';
import { confirmForDeletion } from './providerSignIn.ts';
import { deletedHere, reloadSignedIn } from './signedIn.ts';
import { singleSignOnHandle } from './ssoSignIn.ts';

export const APPLE_STEPS = 'https://support.apple.com/en-us/102571';

const still = () => () => undefined;
const none = () => null;

function made(): DeletionFlow {
  return new DeletionFlow(
    {
      api,
      // Only the web's signed-out page is given a session of its own.
      as: () => api,
      provider: confirmForDeletion,
      sso: (email) => singleSignOnHandle(email, true),
      passkeys: passkeysHere(),
      passkey: askPasskey,
      accepted: () => undefined,
    },
    deletionStart(false),
  );
}

export interface AccountDeletion {
  flow: DeletionFlow | null;
  /** Null at rest, and while what the account takes is still being read. */
  state: DeletionState | null;
  checking: boolean;
  open: () => void;
  act: (act: DeletionAct, typed: DeletionTyped) => void;
  keep: () => void;
}

/** Deleting the signed-in account (sc-206806), over the page it was started from; accepting it signs this device out. */
export function useAccountDeletion(): AccountDeletion {
  const [flow, setFlow] = useState<DeletionFlow | null>(null);
  const state = useSyncExternalStore<DeletionState | null>(
    flow?.subscribe ?? still,
    flow?.state ?? none,
  );
  const receipt = state?.receipt ?? null;

  useEffect(() => flow?.start(), [flow]);

  useEffect(() => {
    if (receipt != null) deletedHere(receipt);
  }, [receipt]);

  return {
    flow,
    state: state == null || state.turn === 0 ? null : state,
    checking: state?.turn === 0,
    open: () => {
      if (flow != null) return;
      const next = made();
      setFlow(next);
      void next.begin();
    },
    act: (act, typed) => void flow?.press(act, typed),
    keep: () => {
      flow?.leave();
      if (state?.owned.some((one) => one.done != null) === true) void reloadSignedIn();
      setFlow(null);
    },
  };
}

export function deletionWords(phrase: DeletionPhrase, t: TFunction): string {
  const locale = dateLocale();

  return t(`deleteAccount.${phrase.key}`, {
    ...phrase.values,
    ...(phrase.day == null
      ? {}
      : { date: formatEventWeekday(`${phrase.day}T00:00:00Z`, 'UTC', locale) }),
    ...(phrase.time == null ? {} : { time: formatTimeOfDay(phrase.time, locale) }),
  });
}

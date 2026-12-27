import {
  type DeletionApi,
  DeletionFlow,
  type DeletionPhrase,
  type DeletionState,
  type DeletionTrip,
  ProviderFailed,
  deletionStart,
} from '@soirely/api-client';
import { formatEventWeekday, formatTimeOfDay } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { api, apiAs } from './api.ts';
import { dateLocale } from './i18n/index.ts';
import { askPasskey, canUsePasskeys } from './passkey.ts';
import { dropProviderReturn, heldProviderReturn, startProviderSignIn } from './providerSignIn.ts';
import { leaveForSingleSignOn, takeVerifier } from './ssoSignIn.ts';

export const APPLE_STEPS = 'https://support.apple.com/en-us/102571';

const KEPT = 'soirely.deletion.kept';

/** Where the deletion was started, which is where a trip to a provider comes back to. */
export type DeletionPlace = 'account' | 'page';

interface Kept {
  place: DeletionPlace;
  state: DeletionState;
  trip?: DeletionTrip;
}

function keep(kept: Kept): void {
  sessionStorage.setItem(KEPT, JSON.stringify(kept));
}

/** A page's own client is made once for its token, so what reads through it is not read again on each render. */
function sessions(): (token: string) => DeletionApi {
  let held: { token: string; api: DeletionApi } | null = null;

  return (token) => {
    if (held?.token !== token) held = { token, api: apiAs(token) };

    return held.api;
  };
}

const gone = (): Promise<never> => new Promise(() => undefined);

export function accountDeletion(
  place: DeletionPlace,
  accepted: () => void,
  start: DeletionState = deletionStart(place === 'page'),
): DeletionFlow {
  return new DeletionFlow(
    {
      api,
      as: sessions(),
      provider: async (provider, state) => {
        keep({ place, state });
        try {
          await startProviderSignIn(provider, { kind: 'deleteAccount' });
        } catch (error) {
          dropDeletion();
          throw error;
        }

        return gone();
      },
      sso: async (email, state) => {
        keep({ place, state });
        try {
          if (!(await leaveForSingleSignOn(email, true)))
            throw new ProviderFailed('no single sign-on for this address');
        } catch (error) {
          dropDeletion();
          throw error;
        }

        return gone();
      },
      passkeys: canUsePasskeys(),
      passkey: askPasskey,
      accepted,
    },
    start,
  );
}

function tripBack(search: URLSearchParams): DeletionTrip | null {
  const returned = heldProviderReturn(['deleteAccount']);
  if (returned != null) {
    dropProviderReturn();

    return 'signIn' in returned
      ? { provider: returned.provider, signIn: returned.signIn }
      : { failed: returned.failed === 'cancelled' ? 'closed' : 'failed' };
  }
  const handle = search.get('handle');
  if (handle == null) return search.has('error') ? { failed: 'failed' } : null;
  const codeVerifier = takeVerifier();

  return codeVerifier == null ? { failed: 'failed' } : { sso: { handle, codeVerifier } };
}

/** Every trip comes back to /delete-account: what it brought joins what was kept, and the answer is whose it is to finish. */
export function deletionReturn(search: URLSearchParams): DeletionPlace | null {
  const trip = tripBack(search);
  if (trip != null) {
    const kept = read();
    if (kept != null) keep({ ...kept, trip });
  }

  return heldDeletion()?.place ?? null;
}

function read(): Kept | null {
  const kept = sessionStorage.getItem(KEPT);

  return kept == null ? null : (JSON.parse(kept) as Kept);
}

/** Only once a trip has come back: a page opened afresh in between starts again, and what was kept for the trip goes. */
export function heldDeletion(): Required<Kept> | null {
  const kept = read();
  if (kept?.trip != null) return { ...kept, trip: kept.trip };
  dropDeletion();

  return null;
}

export function dropDeletion(): void {
  sessionStorage.removeItem(KEPT);
}

/** The flow as it was left; `useDeletion` hands it the trip. */
export function resumed({ place, state }: Required<Kept>, accepted: () => void): DeletionFlow {
  const lockedUntil = state.lockedUntil == null ? null : new Date(state.lockedUntil);

  return accountDeletion(place, accepted, { ...state, lockedUntil, busy: false });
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

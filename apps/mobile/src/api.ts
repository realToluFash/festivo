/**
 * The API client. One instance, the same package the web client uses.
 *
 * Shared rather than reimplemented: base URL, the auth header, token refresh,
 * the correlation id and the error shape are decided once. Written per client,
 * each grows its own error path and most of those are never exercised.
 */
import { type Account, ApiClient, type Problem, gateOf, heldByDevice } from '@soirely/api-client';
import { type NetworkKind, connection } from '@soirely/domain';
import {
  type NetworkState,
  NetworkStateType,
  addNetworkStateListener,
  getNetworkStateAsync,
} from 'expo-network';
import { getCalendars } from 'expo-localization';
import { router } from 'expo-router';

import { appAgent } from './appAgent.ts';
import { holdDeletion } from './accountDeleted.ts';
import { heardFrom, readsMe } from './colourScheme.ts';
import { config } from './config.ts';
import { dateLocale } from './i18n/index.ts';
import { forgetEventsRead } from './eventsRead.ts';
import { installId } from './installId.ts';
import {
  acceptsSession,
  dropUncheckedScreen,
  sessionAccepted,
  sessionRefused,
} from './heldScreen.ts';
import { landingFor } from './landing.ts';
import { leaveWithoutAsking } from './leaveHeld.ts';
import { ruleRefusal, signInRoute } from './kit/signInRules.ts';
import { dropRegistration } from './pendingRegistration.ts';
import { signedOutHold } from './signedOutHold.ts';
import { tokens } from './tokens.ts';
import { signInOver } from './steps/signInOver.ts';

const hold = signedOutHold((why) => {
  leaveWithoutAsking();
  signInOver(false);
  router.replace(signInRoute(ruleRefusal(why), true));
});

export const api = new ApiClient({
  baseUrl: () => config.apiBaseUrl,
  locale: () => dateLocale(),
  timeZone: () => getCalendars()[0]?.timeZone ?? null,
  userAgent: appAgent,
  device: () => installId(),
  tokens,
  // Stated rather than defaulted: the web client states the opposite deliberately.
  refreshTokenIn: 'body',
  onSignedOut: (why) => {
    forgetEventsRead();
    sessionRefused();
    hold.onSignedOut(why);
  },
  // Held for getting back to a code with no session (sc-512); a session on this device means they went another way.
  onSignedIn: () => {
    forgetEventsRead();
    hold.onSignedIn();
    dropUncheckedScreen();
    return dropRegistration();
  },
  // A refusal names the gate but not whether the email or a phone is unproved, so ask the account.
  // A door code's account is refused everything but its events and itself (sc-72), and stays where it is.
  onGate: () => {
    void api
      .me()
      .then((account) => {
        if (!heldByDevice(account)) router.replace(landingFor(gateOf(account)));
      })
      .catch(() => router.replace('/'));
  },
  onBeingDeleted: (goneBy) => {
    holdDeletion({ goneBy });
    router.replace('/account-deleted');
  },
  // Every request tells the offline band whether Soirely answered (sc-22586).
  fetch: (input, init) => {
    const answer = fetch(input, init);
    connection.observe(answer, init);
    // A link opened on a stored session is held only while the API has not yet accepted it (sc-150336).
    void answer
      .then((response) => {
        if (acceptsSession(input, init, response.status)) sessionAccepted();
      })
      .catch(() => {});

    return readsMe(input, init) ? answer.then(heardFrom) : answer;
  },
});

function kindOf(type: NetworkState['type']): NetworkKind | null {
  if (type === NetworkStateType.WIFI) return 'wifi';
  if (type === NetworkStateType.CELLULAR) return 'cellular';

  return null;
}

function reported({ isConnected, type }: NetworkState) {
  if (isConnected === false) connection.deviceOffline();
  else if (isConnected === true) connection.deviceOnline(kindOf(type));
}

let heardChange = false;
addNetworkStateListener((state) => {
  heardChange = true;
  reported(state);
});
// The kind in use at launch, so the first move from it counts; a change heard first is newer.
void getNetworkStateAsync()
  .then((state) => {
    if (!heardChange) reported(state);
  })
  .catch(() => {});

/** The root navigator has mounted, so a redirect from here on lands (sc-151702). */
export function navigatorReady(): void {
  hold.ready();
}

/** Asks the API whether this device's session still stands, so a link held until it answers is settled now (sc-150336). */
export function checkSession(): void {
  void api.me().catch(() => {});
}

/** Launch's own `me()`: an ended session is reported back rather than redirected (sc-927). */
export async function meAtLaunch(): Promise<
  { account: Account } | { error: unknown; ended: boolean; why?: Problem }
> {
  const answer = await hold.during(() => api.me());

  return 'value' in answer ? { account: answer.value } : answer;
}

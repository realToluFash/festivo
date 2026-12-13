import { config, load } from './config.ts';
import { initI18n } from './i18n/index.ts';
import { requireSameSiteApi } from './sameSite.ts';

/** How long a start waits for its configuration before it says it could not open (sc-162066). */
export const START_WAIT_MS = 15_000;

/** Configuration, then language, so a French reader sees no flash of English; false, the cause in the console only, when it fails or waits too long. */
export async function tryStart(
  fetcher: typeof fetch = fetch,
  wait = START_WAIT_MS,
): Promise<boolean> {
  try {
    await load(fetcher, AbortSignal.timeout(wait));
    requireSameSiteApi(window.location.origin, config().apiBaseUrl);
    await initI18n();

    return true;
  } catch (error) {
    console.error('Soirely could not start.', error);

    return false;
  }
}

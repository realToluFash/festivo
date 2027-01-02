import { isSupported, narrowLocale } from '@soirely/domain';

/** The owner's browser language when it is one of the four, else the event's organisation's (sc-3790's rule without the guest steps). The page has no language menu. */
export function cueLanguage(browser: readonly string[], organisation: string): string {
  const own = browser.find((one) => isSupported(one));

  return narrowLocale(own ?? organisation);
}

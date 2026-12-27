import { DEFAULT_LOCALE, type LocaleCode, isSupported, narrowLocale } from '@soirely/domain';

import { LANGUAGE_KEY, RESOURCES } from './i18n/index.ts';

/** The start-up failure's words, from the bundled catalogues: they show with no connection, so nothing about them is fetched (sc-162066). */
export interface StartWords {
  line: string;
  tryAgain: string;
  trying: string;
}

const CATALOGUES: Partial<Record<LocaleCode, { startFailed: StartWords }>> = RESOURCES;

export function startWords(language: LocaleCode): StartWords {
  return (CATALOGUES[language] ?? RESOURCES.en).startFailed;
}

/** The AC's order: `lang` in the address on the policy pages, Soirely's own choice on this browser, the browser's, then English. */
export function startLanguage({
  path,
  search,
  chosen,
  browser,
}: {
  path: string;
  search: string;
  chosen: string | null;
  browser: readonly string[];
}): LocaleCode {
  const legal = /^\/(terms|privacy|refund-policy)\/?$/.test(path);
  const fromAddress = legal ? new URLSearchParams(search).get('lang') : null;
  const first = [fromAddress, chosen, ...browser].find(isSupported);

  return narrowLocale(first ?? DEFAULT_LOCALE);
}

/** This page's, read before i18n exists. */
export function pageStartLanguage(): LocaleCode {
  let chosen: string | null = null;

  try {
    chosen = localStorage.getItem(LANGUAGE_KEY);
  } catch {
    chosen = null;
  }

  return startLanguage({
    path: window.location.pathname,
    search: window.location.search,
    chosen,
    browser: navigator.languages,
  });
}

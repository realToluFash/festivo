import { LOCALE_CODES, type LocaleCode } from '@soirely/domain';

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

/** A tag Soirely offers, by its language: `pt-BR` is Portuguese; `de` is none. */
export function offered(tag: string | null | undefined): LocaleCode | null {
  const language = tag?.trim().toLowerCase().split(/[-_]/)[0] ?? '';

  return LOCALE_CODES.find((code) => code === language) ?? null;
}

/** The AC's order: `lang` in the address on /terms and /privacy, Soirely's own choice on this browser, the browser's, then English. */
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
  const legal = /^\/(terms|privacy)\/?$/.test(path);
  const fromAddress = legal ? offered(new URLSearchParams(search).get('lang')) : null;
  const fromBrowser = browser.map(offered).find((code) => code != null) ?? null;

  return fromAddress ?? offered(chosen) ?? fromBrowser ?? 'en';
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

export type LegalDoc = 'terms' | 'privacy';

/** The web's /terms or /privacy, from the place this build talks to, in the app's language (sc-29938, "Decided, 8 Nov 2026"). */
export function legalAddress(webBase: string, doc: LegalDoc, language: string): string {
  return `${webBase}/${doc}?lang=${encodeURIComponent(language)}`;
}

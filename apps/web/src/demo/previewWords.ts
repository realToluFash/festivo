import type { TFunction } from 'i18next';
import i18next from 'i18next';

import { PROOF_MINUTES, type Provider } from './security.ts';
import type { PricingLang } from './pricing.ts';

/** The groups whose wrong-password line has a second wording for the preview, where a reset is closed. */
const PREVIEW_LINES = [
  ['passwordCard', 'wrongCurrent'],
  ['waysCard', 'passwordWrong'],
  ['ownership', 'passwordWrong'],
] as const;

/** The product's words in one language, with its preview lines in place of the usual ones. */
export function previewWords(lang: PricingLang): typeof i18next {
  const local = i18next.cloneInstance({ lng: lang, forkResourceStore: true });
  const bundle = local.getResourceBundle(lang, 'translation') as Record<
    string,
    Record<string, unknown>
  >;
  const groups = Object.fromEntries(
    PREVIEW_LINES.map(([group, leaf]) => [
      group,
      { ...bundle[group], [leaf]: bundle[group]?.[`${leaf}Preview`] },
    ]),
  );
  // The fork copies only to the namespace, so a group is replaced whole rather than written into.
  local.addResourceBundle(lang, 'translation', groups, false, true);

  return local;
}

/** Confirm it's you around its fields, in the product's own words: Security's demo has them in English only. */
export function proveWords(
  t: TFunction,
  purpose: 'link' | 'unlink' | 'everywhere',
  provider: Provider | null,
  email: string,
): { lead: string; note: string | null; codeHelp: string } {
  if (purpose === 'everywhere' || provider == null)
    return {
      lead: t('devices.everywhereWhy'),
      note: null,
      codeHelp: t('devices.everywhereCodeHelp'),
    };

  return {
    lead: t(purpose === 'link' ? 'waysCard.proveLink' : 'waysCard.proveUnlink', {
      provider,
      count: PROOF_MINUTES,
    }),
    note: purpose === 'link' ? t('waysCard.linkNote', { provider, email }) : null,
    codeHelp: t('waysCard.codeHelp'),
  };
}

import type { TFunction } from 'i18next';
import i18next from 'i18next';

import { PROOF_MINUTES, type Provider } from './security.ts';
import type { PricingLang } from './pricing.ts';

type WrongPassword =
  'passwordCard.wrongCurrent' | 'waysCard.passwordWrong' | 'ownership.passwordWrong';

/** l10n's wrong-password lines for the preview, where a reset is closed: Words on sc-202137. */
export const PREVIEW_WRONG: Record<PricingLang, Record<WrongPassword, string>> = {
  en: {
    'passwordCard.wrongCurrent': 'That is not your current password. Try again.',
    'waysCard.passwordWrong': 'The password is incorrect. Try again.',
    'ownership.passwordWrong': 'The password is incorrect. Nothing was changed. Try again.',
  },
  es: {
    'passwordCard.wrongCurrent': 'La contraseña actual es incorrecta. Inténtelo de nuevo.',
    'waysCard.passwordWrong': 'La contraseña es incorrecta. Inténtelo de nuevo.',
    'ownership.passwordWrong':
      'La contraseña es incorrecta. No se ha cambiado nada. Inténtelo de nuevo.',
  },
  fr: {
    'passwordCard.wrongCurrent': 'Le mot de passe actuel est incorrect. Réessayez.',
    'waysCard.passwordWrong': 'Le mot de passe est incorrect. Réessayez.',
    'ownership.passwordWrong': 'Le mot de passe est incorrect. Rien n’a été modifié. Réessayez.',
  },
  pt: {
    'passwordCard.wrongCurrent': 'A palavra-passe atual está incorreta. Tente novamente.',
    'waysCard.passwordWrong': 'A palavra-passe está incorreta. Tente novamente.',
    'ownership.passwordWrong':
      'A palavra-passe está incorreta. Nada foi alterado. Tente novamente.',
  },
};

/** The product's words in one language, with the lines above in place of its own. */
export function previewWords(lang: PricingLang): typeof i18next {
  const local = i18next.cloneInstance({ lng: lang, forkResourceStore: true });
  const bundle = local.getResourceBundle(lang, 'translation') as Record<string, object>;
  const groups: Record<string, object> = {};
  for (const [key, line] of Object.entries(PREVIEW_WRONG[lang])) {
    const [group, leaf] = key.split('.') as [string, string];
    groups[group] = { ...bundle[group], [leaf]: line };
  }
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

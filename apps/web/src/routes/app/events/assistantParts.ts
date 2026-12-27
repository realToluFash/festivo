import type { AssistantDrafting } from '@soirely/api-client';
import type { TFunction } from 'i18next';

/** The assistant's switch and country are read again this often, so a change shows within a minute without a reload (sc-3991, sc-159250). */
export const OFF_CHECK_MS = 45_000;

export function costWords(t: TFunction, drafting: AssistantDrafting): string | null {
  const { includedLeft, includedTotal } = drafting;

  if (includedTotal === 'unlimited' || includedLeft === 'unlimited') return null;
  if (includedLeft > 0)
    return t('assistant.draftsLeft', { left: includedLeft, count: includedTotal });

  return t('assistant.draftCosts', {
    cost: t('assistant.credits', { count: drafting.creditsPerDraft }),
    balance: t('assistant.creditsLeft', { count: drafting.creditsLeft }),
  });
}

export function backOnWords(backOn: string, locale: string, today: Date = new Date()): string {
  const day = new Date(`${backOn}T00:00:00Z`);

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(day.getUTCFullYear() === today.getUTCFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(day);
}

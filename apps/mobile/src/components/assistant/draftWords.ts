import {
  type AssistantDrafting,
  type DraftChip,
  type DraftedMessage,
  type MessageCard,
  whoOf,
} from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

export function chipWords(t: TFunction, chip: DraftChip): string {
  return t(chip === 'reminder' ? 'draftAssist.reminder' : 'draftAssist.thanks');
}

/** "3 of 5 included drafts left this month", then the price of one past them (sc-3989); nothing on a plan without a cap. */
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

/** The draft's audience as New message's To names it, with the server's count. */
export function draftToWords(t: TFunction, draft: DraftedMessage, locale: string): string {
  const who = whoOf(draft.conditions);
  const count = numberFormat(locale).format(draft.count);

  if (who.kind === 'all') return `${t('eventMessages.allGuests')} · ${count}`;
  if (who.kind === 'conditions' && who.pick === 'coming')
    return `${t('eventMessages.coming')} · ${count}`;
  if (who.kind === 'conditions' && who.pick === 'notReplied')
    return `${t('eventMessages.hasntReplied')} · ${count}`;
  const matched =
    draft.count === 0
      ? t('eventMessages.nobodyMatches')
      : t('eventMessages.guests', { count: draft.count });

  return `${t('eventMessages.guestsWho')} · ${matched}`;
}

export function leftOutWords(t: TFunction, reason: string): string {
  return `${t('draftAssist.leftOut')} ${reason === '' ? t('draftAssist.incomplete') : reason}`;
}

/** What the screen reader says once the card arrives. */
export function cardWords(t: TFunction, card: MessageCard, locale: string): string {
  return card.proposal.kind === 'draft'
    ? `${t('draftAssist.draftFor')} ${draftToWords(t, card.proposal.draft, locale)}`
    : leftOutWords(t, card.proposal.reason);
}

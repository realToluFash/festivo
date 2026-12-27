import type { DraftedMessage } from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { currentLocale } from '../../../i18n/index.ts';
import { type DraftChip, whoOf } from '@soirely/api-client';
import { countWords } from './MessagesTo.tsx';

export function chipWords(t: TFunction, chip: DraftChip): string {
  return t(chip === 'reminder' ? 'draftAssist.reminder' : 'draftAssist.thanks');
}

/** The draft's audience as New message's To names it, with the server's count. */
export function draftToWords(t: TFunction, draft: DraftedMessage): string {
  const who = whoOf(draft.conditions);
  const count = numberFormat(currentLocale()).format(draft.count);

  if (who.kind === 'all') return `${t('eventMessages.allGuests')} · ${count}`;
  if (who.kind === 'conditions' && who.pick === 'coming')
    return `${t('eventMessages.coming')} · ${count}`;
  if (who.kind === 'conditions' && who.pick === 'notReplied')
    return `${t('eventMessages.hasntReplied')} · ${count}`;

  return `${t('eventMessages.guestsWho')} · ${countWords(draft.count, t)}`;
}

export function leftOutWords(t: TFunction, reason: string): string {
  return `${t('draftAssist.leftOut')} ${reason === '' ? t('draftAssist.incomplete') : reason}`;
}

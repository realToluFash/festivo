import type { TFunction } from 'i18next';

import type { FrameIn } from '../assistant/assistantModel.ts';
import type { Closed, Messages } from './MessagesModel.ts';
import { W } from './MessagesWords.ts';

/** The language Messages' title row is drawn in: its own ?state='s when that sets one (sc-107762), else the frame's (sc-190507). */
export function messagesHeaderIn(own: Messages['titleIn'], frameIn: FrameIn): FrameIn {
  return own === 'en' ? frameIn : own;
}

export function headerWordsOf(
  headerIn: FrameIn,
  closed: string | null,
  closedAs: Closed | null,
  t: TFunction,
): { heading: string; newWord: string; why: string | null } {
  if (headerIn === 'en') return { heading: W.messages, newWord: W.newButton, why: closed };

  return {
    heading: t('eventNav.messages'),
    newWord: t('eventMessages.new'),
    why:
      closed == null
        ? null
        : t(closedAs === 'draft' ? 'eventMessages.closedDraft' : 'eventMessages.closedEnded'),
  };
}

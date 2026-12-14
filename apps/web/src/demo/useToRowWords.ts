import { narrowLocale } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import type { AssistantWords } from './AssistantPanel.tsx';
import { MW } from './messages.ts';
import { type Audience, type Book, MESSAGES_WORLD, chipWords } from './messagesTo.ts';

export interface ToRowWords {
  lang: string;
  to: string;
  pill: (to: Audience, book: Book) => string;
  assistant: AssistantWords | undefined;
}

/** New message's To row in the product's own words, in English unless `?locale=` names another language, so the row can be checked at 1024 px in every language (sc-162660). A saved audience's name is the host's own and stays as written. */
export function useToRowWords(): ToRowWords {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const asked = params.get('locale');

  if (asked == null)
    return { lang: 'en', to: MW.to, pill: (to, book) => chipWords(to, book), assistant: undefined };

  const lng = narrowLocale(asked);
  const number = new Intl.NumberFormat(lng);
  const allGuests = t('eventMessages.allGuests', { lng });

  return {
    lang: lng,
    to: t('eventMessages.to', { lng }),
    pill: (to, book) =>
      to.kind === 'all'
        ? `${allGuests} · ${number.format(MESSAGES_WORLD.all)}`
        : chipWords(to, book),
    assistant: {
      assistant: t('assistant.title', { lng }),
      unavailable: t('assistant.unavailable', { lng }),
    },
  };
}

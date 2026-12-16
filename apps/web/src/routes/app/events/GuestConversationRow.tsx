import type { Conversation } from '@soirely/api-client';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../../api.ts';
import { Chevron, Head, RowWords } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { IconLead } from './GuestInvitation.tsx';
import { guestConversationSummary } from './messagesConversations.ts';

export function GuestConversationRow({ eventId, guestId }: { eventId: string; guestId: string }) {
  const { t } = useTranslation();
  const heading = useId();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  useEffect(() => {
    const read = new AbortController();
    api.conversation(eventId, `guest:${guestId}`, { signal: read.signal }).then(
      (conversation) => {
        if (!read.signal.aborted) setConversation(conversation);
      },
      () => undefined,
    );
    return () => read.abort();
  }, [eventId, guestId]);

  const summary =
    conversation?.key === `guest:${guestId}`
      ? guestConversationSummary(conversation, currentLocale(), t)
      : null;
  if (!summary) return null;
  return (
    <section className="desk-block" aria-labelledby={heading}>
      <Head level={3} title={<span id={heading}>{t('guestList.theirConversation')}</span>} />
      <ul className="desk-rows gs-rows">
        <li>
          <Link
            className="desk-row"
            to={`/app/events/${encodeURIComponent(eventId)}/messages?guest=${encodeURIComponent(guestId)}`}
          >
            <IconLead name="messages" />
            <RowWords
              title={t('guestList.conversationMessages', { count: summary.count })}
              lines={[summary.line]}
            />
            <Chevron />
          </Link>
        </li>
      </ul>
    </section>
  );
}

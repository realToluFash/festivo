import type { ConversationItem } from '@soirely/api-client';
import { DELIVERY_STATE_KEY } from '@soirely/domain';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../../api.ts';
import { Chevron, Head, RowWords } from '../../../components/SettingsParts.tsx';
import { IconLead } from './GuestInvitation.tsx';
import { channelWord } from './messagesConversations.ts';

export function GuestConversationRow({ eventId, guestId }: { eventId: string; guestId: string }) {
  const { t } = useTranslation();
  const heading = useId();
  const [items, setItems] = useState<ConversationItem[]>([]);
  useEffect(() => {
    const read = new AbortController();
    api.conversation(eventId, `guest:${guestId}`, { signal: read.signal }).then(
      (conversation) => {
        if (!read.signal.aborted) setItems(conversation.items);
      },
      () => undefined,
    );
    return () => read.abort();
  }, [eventId, guestId]);

  const messages = items.filter((item) => item.type === 'answer' || item.kind === 'message');
  const latest = messages.at(-1);
  if (!latest) return null;
  const delivery =
    latest.type === 'answer' && latest.deliveries.length === 1 ? latest.deliveries[0] : null;
  const lines = delivery
    ? [
        [
          latest.text.split('\n')[0],
          channelWord(delivery.channel, t),
          t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`),
        ].join(' · '),
      ]
    : [];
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
              title={t('guestList.conversationMessages', { count: messages.length })}
              lines={lines}
            />
            <Chevron />
          </Link>
        </li>
      </ul>
    </section>
  );
}

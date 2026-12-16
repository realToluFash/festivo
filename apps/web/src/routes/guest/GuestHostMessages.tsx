import { ApiError, type GuestPage, type GuestPageHostMessage } from '@soirely/api-client';
import {
  fillMessage,
  formatEventClock,
  hasTokens,
  messageSegments,
  tokenValues,
} from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useEffect } from 'react';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import { readerZone } from './GuestParts.tsx';
import { inMessageOrder } from './hostMessageOrder.ts';
import './guestHostMessages.css';

export function HostMessage({
  id,
  header,
  when,
  text,
  lines = [],
}: {
  id: string;
  header: string;
  when: string;
  text: string;
  lines?: readonly string[];
}) {
  return (
    <article id={id} className="gp-message">
      {lines.length > 0 && (
        <div className="gp-change">
          <Glyph name="clock" size={16} weight={2.2} />
          <div className="gp-change-lines">
            {lines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>
        </div>
      )}
      <p className="gp-meta">{`${header} · ${when}`}</p>
      <p className="gp-bubble" dir="auto">
        {text}
      </p>
    </article>
  );
}

export function GuestHostMessages({
  page,
  hosts,
  token,
}: {
  page: GuestPage;
  hosts: string;
  token?: string | undefined;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const zone = readerZone() ?? page.event.timeZone;
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const entries = inMessageOrder(page.hostMessages ?? []);
  const shownIds = entries.map((message) => message.id).join(' ');
  useEffect(() => {
    if (token == null || shownIds === '') return;
    let closed = false;
    let recording = false;

    async function record() {
      if (document.visibilityState !== 'visible' || recording || token == null) return;
      recording = true;
      try {
        try {
          await api.me();
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error;
        }
        if (!closed && document.visibilityState === 'visible') {
          await api.markGuestMessagesSeen(token, shownIds.split(' '));
          document.removeEventListener('visibilitychange', record);
        }
      } catch {
        recording = false;
      }
    }

    document.addEventListener('visibilitychange', record);
    void record();
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', record);
    };
  }, [token, shownIds]);
  if (entries.length === 0) return null;

  function textOf(message: GuestPageHostMessage): string {
    if (message.kind !== 'message' && message.kind !== 'answer') return message.text;

    const segments = messageSegments(message.text);
    if (!hasTokens(segments)) return message.text;

    return fillMessage(
      segments,
      tokenValues(
        page.guest,
        { ...page.event, endsAt: page.event.endsAt ?? page.event.startsAt },
        locale,
        new Date(message.at),
      ),
    );
  }

  return (
    <section className="gp-messages" id="messages" aria-labelledby="gp-messages-h">
      <h2 className="gp-h2" id="gp-messages-h">
        {t('eventNav.messages')}
      </h2>
      {entries.map((message) => (
        <HostMessage
          key={message.id}
          id={message.id}
          header={
            message.kind === 'invitation' || message.kind === 'change'
              ? t('eventMessages.invite.noteFrom', { hosts })
              : hosts
          }
          when={`${day.format(new Date(message.at))} · ${formatEventClock(message.at, zone, locale)}`}
          text={textOf(message)}
          lines={message.lines[currentLocale()] ?? message.lines.en}
        />
      ))}
    </section>
  );
}

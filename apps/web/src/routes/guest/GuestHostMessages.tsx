import type { GuestPage, GuestPageHostMessage } from '@soirely/api-client';
import {
  fillMessage,
  formatEventClock,
  hasTokens,
  messageSegments,
  tokenValues,
} from '@soirely/domain';
import { useTranslation } from 'react-i18next';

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

export function GuestHostMessages({ page, hosts }: { page: GuestPage; hosts: string }) {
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

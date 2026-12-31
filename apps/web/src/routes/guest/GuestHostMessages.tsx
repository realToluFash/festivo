import {
  ApiError,
  type GuestPage,
  type GuestPageHostMessage,
  type GuestPageSentMessage,
} from '@soirely/api-client';
import {
  codePoints,
  GUEST_PAGE_MESSAGE_MAXIMUM,
  fillMessage,
  firstAndLastDay,
  formatEventClock,
  hasTokens,
  messageSegments,
  tokenValues,
  wallDay,
} from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import { useFocusWhenGone } from '../../stepFocus.ts';
import { readerZone } from './GuestParts.tsx';
import { GuestMessageComposer, GuestWrittenMessage } from './GuestMessageComposer.tsx';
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
  lines?: readonly string[] | undefined;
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

type GuestHostMessagesProps = {
  page: GuestPage;
  hosts: string;
  token?: string | undefined;
};

export function GuestHostMessages(props: GuestHostMessagesProps) {
  return <GuestMessageHistory key={props.token} {...props} />;
}

function GuestMessageHistory({ page, hosts, token }: GuestHostMessagesProps) {
  const { t } = useTranslation();
  const [sent, setSent] = useState<GuestPageSentMessage[]>([]);
  const [holdsWords, setHoldsWords] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const locale = dateLocale();
  const zone = readerZone() ?? page.event.timeZone;
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const saved = new Map((page.guestMessages ?? []).map((message) => [message.id, message]));
  for (const message of sent) {
    if (!saved.has(message.id)) saved.set(message.id, message);
  }
  const entries = inMessageOrder([
    ...(page.hostMessages ?? []).map((message) => ({
      id: message.id,
      at: message.at,
      follows: message.follows,
      host: message,
    })),
    ...Array.from(saved.values(), (message) => ({
      id: `guest:${message.id}`,
      at: message.at,
      mine: message,
    })),
  ]);
  const canWrite = token != null && page.canWrite !== false;
  const showsBox = token != null && (canWrite || holdsWords);
  useFocusWhenGone(
    showsBox,
    () => heading.current ?? document.querySelector<HTMLElement>('.guest-page [data-focus="h1"]'),
  );
  const shownIds = entries.flatMap((entry) => ('host' in entry ? [entry.id] : [])).join(' ');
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
  if (entries.length === 0 && !showsBox) return null;

  function textOf(message: GuestPageHostMessage): string {
    if (message.kind !== 'message' && message.kind !== 'answer') return message.text;

    const segments = messageSegments(message.text);
    if (!hasTokens(segments)) return message.text;

    return fillMessage(
      segments,
      tokenValues(
        page.guest,
        page.event,
        message.eventDays ?? { ...firstAndLastDay(page.event), timeZone: page.event.timeZone },
        locale,
        new Date(message.at),
      ),
    );
  }

  return (
    <section className="gp-messages" id="messages" aria-labelledby="gp-messages-h">
      <h2 ref={heading} className="gp-h2" id="gp-messages-h" tabIndex={-1}>
        {t('eventNav.messages')}
      </h2>
      {entries.map((entry) => {
        const when = `${day.format(new Date(entry.at))} · ${formatEventClock(entry.at, zone, locale)}`;
        if ('mine' in entry) {
          return (
            <GuestWrittenMessage
              key={entry.id}
              text={entry.mine.text}
              when={when}
              sent={t('guest.messageSent')}
              sending={t('guest.messageSending')}
            />
          );
        }

        const message = entry.host;
        return (
          <HostMessage
            key={message.id}
            id={message.id}
            header={
              message.kind === 'invitation' || message.kind === 'change'
                ? t('eventMessages.invite.noteFrom', { hosts })
                : hosts
            }
            when={when}
            text={textOf(message)}
            lines={message.lines[currentLocale()] ?? message.lines.en}
          />
        );
      })}
      {showsBox && (
        <WriteToHosts
          token={token}
          canSend={canWrite}
          onHoldsWords={setHoldsWords}
          hosts={hosts}
          zone={zone}
          onSent={({ id, text, at }) =>
            setSent((previous) => [...previous, { id: id ?? `local:${previous.length}`, text, at }])
          }
        />
      )}
    </section>
  );
}

function WriteToHosts({
  token,
  canSend,
  onHoldsWords,
  hosts,
  zone,
  onSent,
}: {
  token: string;
  canSend: boolean;
  onHoldsWords: (holds: boolean) => void;
  hosts: string;
  zone: string;
  onSent: (message: Omit<GuestPageSentMessage, 'id'> & { id: string | undefined }) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [draft, setDraft] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState<string>();
  const sendingNow = useRef(false);
  const holdsWords = draft !== '' || sending != null;
  useEffect(() => onHoldsWords(holdsWords), [holdsWords, onHoldsWords]);
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  async function send() {
    const body = draft.trim();
    if (!canSend || sendingNow.current || body === '') return;
    if (codePoints(draft) > GUEST_PAGE_MESSAGE_MAXIMUM) {
      setTried(true);
      document.getElementById('gp-box')?.focus();
      return;
    }

    sendingNow.current = true;
    setFailure(undefined);
    setTried(false);
    setSending(body);
    setDraft('');
    try {
      const { id, receivedAt } = await api.sendGuestPageMessage(token, body);
      onSent({ id, text: body, at: receivedAt });
    } catch (error) {
      setDraft(draft);
      if (error instanceof ApiError && error.status === 429) {
        const seconds = Number(error.response?.headers.get('Retry-After'));
        const now = new Date();
        const at = new Date(Math.ceil((now.getTime() + seconds * 1000) / 60000) * 60000);
        if (seconds > 0 && Number.isFinite(at.getTime())) {
          const time = formatEventClock(at.toISOString(), zone, locale);
          setFailure(
            wallDay(at, zone) === wallDay(now, zone)
              ? t('guest.messageRateLimitToday', { time })
              : t('guest.messageRateLimitOnDay', { day: day.format(at), time }),
          );
        } else {
          setFailure(t('guest.messageRateLimitLater'));
        }
      } else {
        setFailure(t('guest.messageSendFailed'));
      }
    } finally {
      sendingNow.current = false;
      setSending(undefined);
    }
  }

  return (
    <>
      {sending != null && (
        <GuestWrittenMessage
          text={sending}
          sent={t('guest.messageSent')}
          sending={t('guest.messageSending')}
        />
      )}
      <GuestMessageComposer
        draft={draft}
        tried={tried}
        failure={failure}
        busy={sending != null}
        canSend={canSend}
        words={{
          writeTo: t('guest.writeToHosts', { hosts }),
          sendMessage: t('guest.sendMessage'),
          messageTooLong: t('guest.messageTooLong', { most: GUEST_PAGE_MESSAGE_MAXIMUM }),
          messageCount: (count) =>
            t('guest.messageCharacterCount', { count, most: GUEST_PAGE_MESSAGE_MAXIMUM }),
        }}
        onDraft={setDraft}
        onSend={() => void send()}
      />
    </>
  );
}

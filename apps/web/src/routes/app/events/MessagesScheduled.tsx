import { ApiError, type GuestMessageDetails } from '@soirely/api-client';
import { formatEventClock, formatEventMoment } from '@soirely/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { MessageWords } from './MessagesWriteItOnce.tsx';
import { zoneWords } from './messagesLater.ts';

/** What a Scheduled message's row needs from its pane: the event's zone, whether the reader may act, and how to say and show a change. */
export interface Held {
  eventId: string;
  timeZone: string;
  manage: boolean;
  say: (words: string) => void;
  focus: (key: string) => void;
  changed: () => void;
}

/** A message that has not gone (sc-3963): Scheduled and dashed with Edit, Send now and Cancel…, or ended without going, greyed and with nothing to do. */
export function Unsent({ message, held }: { message: GuestMessageDetails; held: Held }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);
  const locale = currentLocale();
  const goesAt = message.goesAt ?? message.sentAt;
  const when = `${formatEventMoment(goesAt, held.timeZone, locale)} ${zoneWords(t, held.timeZone, goesAt, true)}`;
  const endedAt =
    message.endedAt == null ? '' : formatEventClock(message.endedAt, held.timeZone, locale);
  const title = message.subject?.trim() ? message.subject : message.firstLine;

  function cancel(): void {
    if (busy.current) return;
    busy.current = true;
    api
      .cancelGuestMessage(held.eventId, message.id)
      .then(
        () => {
          setAsking(false);
          held.say(t('eventMessages.cancelledSaid'));
          held.focus('heading');
        },
        (error: unknown) => {
          if (!(error instanceof ApiError) || error.status !== 409) return;
          setAsking(false);
          held.focus('heading');
        },
      )
      .finally(() => {
        busy.current = false;
        held.changed();
      });
  }

  const bubble = (look: string) => (
    <div className={`mg-bubble is-host ${look}`}>
      {message.subject != null && message.subject.trim() !== '' && (
        <p className="mg-subject-line">{message.subject}</p>
      )}
      <p>
        <MessageWords wire={message.message} />
      </p>
    </div>
  );

  if (message.state === 'scheduled')
    return (
      <>
        <li className="mg-said is-host">
          {bubble('is-dashed')}
          {message.paused && (
            <p className="mg-meta is-end">
              <span className="mg-bit">
                <span className="mg-mark is-scheduled" aria-hidden="true" />
                {t('eventMessages.scheduled')}
              </span>
              <span aria-hidden="true">·</span>
              <span className="mg-bit">{when}</span>
            </p>
          )}
          {message.paused ? (
            <p className="mg-paused">
              <span className="mg-paused-mark" aria-hidden="true">
                <span />
                <span />
              </span>
              {t('eventMessages.pausedWaits', { count: message.tooLateAfterHours })}
            </p>
          ) : (
            <p className="mg-goes">{t('eventMessages.goesAt', { when })}</p>
          )}
          {held.manage && (
            <div className="mg-acts is-end">
              <button
                type="button"
                className="desk-text is-red"
                data-focus="cancel-ask"
                onClick={() => {
                  setAsking(true);
                  held.focus('keep');
                }}
              >
                {t('eventMessages.cancelEllipsis')}
              </button>
            </div>
          )}
        </li>
        {asking && (
          <li className="mg-said is-host">
            <CancelAsk
              subject={title}
              onKeep={() => {
                setAsking(false);
                held.focus('cancel-ask');
              }}
              onCancel={cancel}
            />
          </li>
        )}
      </>
    );

  if (message.state === 'nobody_matched')
    return (
      <li className="mg-said is-host">
        {bubble('is-greyed')}
        <p className="mg-nobody-due">
          <span className="mg-mark is-bounced" aria-hidden="true">
            <Glyph name="clear" size={8} weight={3.4} />
          </span>
          {t('eventMessages.nobodyDueLine', { time: endedAt })}
        </p>
      </li>
    );

  const cancelled = message.state === 'cancelled';

  return (
    <>
      <li className="mg-said is-host">
        {bubble('is-greyed')}
        {!cancelled && (
          <p className="mg-meta is-end">
            <span className="mg-bit">
              <span className="mg-mark is-notsent" aria-hidden="true" />
              {t('eventMessages.notSentTooLate')}
            </span>
          </p>
        )}
      </li>
      <li className="mg-system">
        <Glyph name={cancelled ? 'clear' : 'clock'} size={15} weight={2.1} />
        <p>
          {cancelled
            ? t('eventMessages.cancelledBy', {
                name: message.cancelledBy ?? t('eventMessages.soirely'),
                time: endedAt,
              })
            : t('eventMessages.tooLateWhy', { count: message.tooLateAfterHours })}
          {message.reason === 'event_finished' && (
            <span className="mg-system-why">{t('eventMessages.finishedWhy')}</span>
          )}
        </p>
      </li>
    </>
  );
}

function CancelAsk({
  subject,
  onKeep,
  onCancel,
}: {
  subject: string;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const questionId = useId();
  const lineId = useId();

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onKeep();
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [onKeep]);

  return (
    <div
      className="mg-ask"
      role="alertdialog"
      aria-labelledby={questionId}
      aria-describedby={lineId}
    >
      <p id={questionId} className="mg-ask-question">
        {t('eventMessages.cancelSubject', { subject })}
      </p>
      <p id={lineId} className="mg-check-line">
        {t('eventMessages.cancelLine')}
      </p>
      <div className="mg-acts is-end">
        <button type="button" className="desk-text" data-focus="keep" onClick={onKeep}>
          {t('eventMessages.keepIt')}
        </button>
        <button type="button" className="mg-danger" onClick={onCancel}>
          {t('eventMessages.cancelMessage')}
        </button>
      </div>
    </div>
  );
}

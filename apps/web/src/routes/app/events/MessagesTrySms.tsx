import { ApiError, type TrySmsCheck } from '@soirely/api-client';
import { smsDestinationRefusal } from '@soirely/domain';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import { useMessagesStop } from '../../../messagesStopped.ts';
import { DeliveryMark } from './DeliveryMark.tsx';
import { morningTime } from './MessagesChannels.tsx';
import { WaysPast } from './MessagesWaysPast.tsx';

/** Try SMS instead, pressed (sc-3966): nothing goes until Send by SMS. The guest's own text counted, its credits, and either wait come first. */
export function TrySmsCard({
  event,
  messageId,
  guestId,
  name,
  whyOff,
  focus,
  onSent,
  onStopped,
  onCancel,
  onConflict,
  onDestinationRefused,
}: {
  event: { id: string; organisationId: string };
  messageId: string;
  guestId: string;
  name: string;
  whyOff: string | undefined;
  focus: (key: string) => void;
  onSent: () => void;
  /** Soirely refused it because the organisation's messages are stopped: the row says so (sc-156159). */
  onStopped: () => void;
  onCancel: () => void;
  onConflict?: (() => void) | undefined;
  onDestinationRefused: (words: string) => void;
}) {
  const { t } = useTranslation();
  const halt = useMessagesStop();
  const [check, setCheck] = useState<TrySmsCheck | 'failed' | null>(null);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState(false);
  const [ask, setAsk] = useState(0);
  function destinationRefused(error: unknown): boolean {
    const refusal = smsDestinationRefusal(error, currentLocale());
    if (refusal == null) return false;
    const { key, ...values } = refusal;
    onDestinationRefused(t(`eventMessages.${key}`, values));

    return true;
  }
  const checkConflict = useEffectEvent((error: unknown) => {
    if (destinationRefused(error)) return true;
    if (onConflict == null || !(error instanceof ApiError) || error.status !== 409) return false;
    onConflict();
    return true;
  });

  useEffect(() => {
    let current = true;

    api.trySmsCheck(event.id, messageId, guestId).then(
      (found) => {
        if (!current) return;
        setCheck(found);
        focus('sms-send');
      },
      (error: unknown) => {
        if (!current || checkConflict(error)) return;
        setCheck('failed');
        focus('sms-again');
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, messageId, guestId, ask, focus]);

  if (check == null) return <div className="mg-try-sms" aria-busy="true" />;

  if (check === 'failed')
    return (
      <div className="mg-try-sms">
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.3} />
          {t('eventMessages.who.costFailed')}
        </p>
        <div className="mg-acts">
          <button
            type="button"
            className="desk-text"
            data-focus="sms-again"
            onClick={() => {
              setCheck(null);
              setAsk((was) => was + 1);
            }}
          >
            {t('eventMessages.tryAgain')}
          </button>
          <button type="button" className="desk-text" onClick={onCancel}>
            {t('eventMessages.cancel')}
          </button>
        </div>
      </div>
    );

  const held = check.textsHeld > 0;

  function send(rates: string | null | undefined): void {
    if (sending) return;
    setSending(true);
    setRefused(false);
    api
      .trySms(event.id, messageId, guestId, rates)
      .then(onSent, (error: unknown) => {
        if (halt.learn(error)) onStopped();
        else if (destinationRefused(error)) return;
        else if (onConflict != null && error instanceof ApiError && error.status === 409)
          onConflict();
        else setRefused(true);
      })
      .finally(() => setSending(false));
  }

  return (
    <div className="mg-try-sms">
      <p className="mg-person-updated">
        <DeliveryMark kind="none" />
        <span className="mg-person-updated-words">
          {check.sms != null && (
            <strong>
              {[
                t('eventMessages.sms'),
                t('eventMessages.smsParts', { count: check.sms.parts }),
                check.sms.unicode ? 'Unicode' : 'GSM-7',
                t('eventMessages.smsCharacters', { count: check.sms.characters }),
              ].join(' · ')}
            </strong>
          )}
          <span>
            {t('eventMessages.who.textUses', { count: check.smsCredits })}
            {!held &&
              check.credits != null &&
              ` ${t('eventMessages.creditsAfter', { count: check.credits.after })}`}
          </span>
        </span>
      </p>
      {check.textsWaiting > 0 && (
        <p className="mg-try-sms-wait">
          <Glyph name="clock" size={15} weight={2.2} />
          {t('eventMessages.who.textWaitsUntil', { time: morningTime() })}
        </p>
      )}
      {held && (
        <div className="mg-answer-wait">
          <p className="mg-answer-waits">
            <Glyph name="clock" size={15} weight={2.2} />
            {t('eventMessages.smsHeld', { count: check.textsHeld })}
          </p>
          <WaysPast check={check} channels={['sms']} event={event} sending={sending} />
        </div>
      )}
      <div role="alert">
        {refused && (
          <p className="desk-error">
            <Glyph name="alert" size={15} weight={2.3} />
            {t('eventMessages.who.textNotSent', { name })}
          </p>
        )}
      </div>
      <div className="mg-acts">
        <button
          type="button"
          className="button button-primary mg-again is-inline"
          data-focus="sms-send"
          aria-describedby={whyOff}
          aria-busy={sending}
          onClick={() => send(check.rates)}
          {...offButton(whyOff != null || sending)}
        >
          <Glyph name="send" size={17} weight={2.4} />
          {t('eventMessages.who.sendBySms')}
        </button>
        <button type="button" className="desk-text" onClick={onCancel}>
          {t('eventMessages.cancel')}
        </button>
      </div>
    </div>
  );
}

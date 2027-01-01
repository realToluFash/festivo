import { ApiError, type GuestMessageChannel, type ResendCheck } from '@soirely/api-client';
import { untoldLines } from '@soirely/domain';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { useMessagesStop } from '../../../messagesStopped.ts';
import { offButton } from '../../../offButton.ts';
import { useFreshPress } from '../../../useFreshPress.ts';
import { LetThemKnowBy, SendCredits, SmsWait } from './MessagesChannels.tsx';
import { WaysPast } from './MessagesWaysPast.tsx';

const STILL_SHOWN = 2;

/** Resend to the {n} not reached (sc-3966): the message is already on their page, so only Soirely's notice goes again, on the channels picked. The check leaves out anyone reached, marked as told, in progress or held. */
export function ResendCard({
  event,
  messageId,
  ticked,
  whyOff,
  focus,
  onBack,
  onSent,
  onStopped,
  onConflict,
}: {
  event: { id: string; organisationId: string };
  messageId: string;
  /** The channels the message went on, ticked to start with. */
  ticked: readonly GuestMessageChannel[];
  whyOff: string | undefined;
  focus: (key: string) => void;
  onBack: () => void;
  onSent: (people: number) => void;
  /** Soirely refused the Send because the organisation's messages are stopped: the refusal shows back at Resend (sc-156159). */
  onStopped: () => void;
  onConflict?: () => void;
}) {
  const { t } = useTranslation();
  const initiallyShown = messageId === 'before-you-come' ? 3 : STILL_SHOWN;
  const halt = useMessagesStop();
  const sentenceId = useId();
  const lineId = useId();
  const [channels, setChannels] = useState<GuestMessageChannel[]>(() =>
    ticked.length > 0 ? [...ticked] : ['email'],
  );
  const [check, setCheck] = useState<ResendCheck | 'none' | 'failed' | null>(null);
  const [checkedFor, setCheckedFor] = useState<readonly GuestMessageChannel[] | null>(null);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState(false);
  const [listing, setListing] = useState(false);
  const recounting = checkedFor !== channels;
  const found = check === 'none' || check === 'failed' ? null : check;
  const freshPress = useFreshPress(whyOff != null || sending || recounting ? null : found);
  const loaded = useRef(false);
  const checkConflict = useEffectEvent((error: unknown) => {
    if (onConflict == null || !(error instanceof ApiError) || error.status !== 409) return false;
    onConflict();
    return true;
  });

  useEffect(() => {
    let current = true;
    const shown = () => {
      if (loaded.current) return;
      loaded.current = true;
      focus('check');
    };

    api.resendCheck(event.id, messageId, channels).then(
      (found) => {
        if (!current) return;
        setCheck(found);
        setCheckedFor(channels);
        shown();
      },
      (error: unknown) => {
        if (!current || checkConflict(error)) return;
        setCheck(error instanceof ApiError && error.status === 409 ? 'none' : 'failed');
        setCheckedFor(channels);
        loaded.current = true;
        focus('check');
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, messageId, channels, focus]);

  useEffect(() => {
    const keys = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape' || key.defaultPrevented || sending) return;
      key.preventDefault();
      if (listing) {
        setListing(false);
        focus('see-all-open');
      } else onBack();
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [sending, listing, onBack, focus]);

  if (check == null)
    return (
      <div className="mg-check" role="status" aria-busy="true">
        <p className="mg-check-sentence" tabIndex={-1} data-focus="check">
          {t('eventMessages.loadingNumbers')}
        </p>
      </div>
    );

  const none = check === 'none' || (check !== 'failed' && check.people === 0);
  const still = found?.cantBeTold ?? [];
  const stillCount = found == null ? 0 : found.of - found.people;
  const email = channels.includes('email');
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');

  function send(ready: ResendCheck): void {
    if (sending || recounting) return;
    setSending(true);
    setRefused(false);
    api
      .resend(event.id, messageId, channels, null, ready.rates)
      .then(
        () => onSent(ready.people),
        (error: unknown) => {
          if (halt.learn(error)) onStopped();
          else if (onConflict != null && error instanceof ApiError && error.status === 409)
            onConflict();
          else setRefused(true);
        },
      )
      .finally(() => setSending(false));
  }

  return (
    <div
      className="mg-check"
      role="alertdialog"
      aria-label={t('eventMessages.checkName')}
      aria-describedby={sentenceId}
    >
      <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
        {check === 'failed'
          ? t('eventMessages.failRefused')
          : none
            ? t('eventMessages.who.noneTellable', { count: found?.of ?? 0 })
            : t('eventMessages.cannotUndo', { count: found?.people ?? 0 })}
      </p>
      {listing && found != null ? (
        <div className="mg-all">
          <button
            type="button"
            className="desk-text mg-all-back"
            onClick={() => {
              setListing(false);
              focus('see-all-open');
            }}
          >
            <Glyph name="back" size={17} weight={2.2} />
            {t('eventMessages.backToCheck')}
          </button>
          <p className="mg-cant-head" tabIndex={-1} data-focus="see-all">
            {t('eventMessages.who.stillCant', { count: stillCount })}
          </p>
          <ul className="mg-all-list">
            {still.map((one) => (
              <li key={one.guestId} className="mg-all-row">
                <span className="mg-all-name">{one.name}</span>
                <span>
                  {untoldLines(one, currentLocale())
                    .map(({ key, ...values }) => t(`eventMessages.${key}`, values))
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {check !== 'failed' && (
            <p id={lineId} className="mg-check-line">
              {none
                ? t('eventMessages.who.addFirst')
                : ticked.length === 0
                  ? t('eventMessages.who.alreadyOnPageFirstTell')
                  : t('eventMessages.who.alreadyOnPage')}
            </p>
          )}
          {found != null && (
            <LetThemKnowBy
              channels={channels}
              onChange={setChannels}
              disabled={sending}
              labelledBy={lineId}
            />
          )}
          {found != null && found.leftOutInProgress > 0 && (
            <p className="mg-check-ink">
              {t('eventMessages.who.leftOutInProgress', { count: found.leftOutInProgress })}
            </p>
          )}
          {found != null && found.leftOutHeld > 0 && (
            <p className="mg-check-ink">
              {t('eventMessages.who.leftOutHeld', { count: found.leftOutHeld })}
            </p>
          )}
          {found != null && !none && found.notConfirmed > 0 && (
            <p className="mg-check-ink">
              {t('eventMessages.who.notConfirmedIncluded', { count: found.notConfirmed })}
            </p>
          )}
          {stillCount > 0 && (
            <div className="mg-cant">
              <p className="mg-cant-head">
                {t('eventMessages.who.stillCant', { count: stillCount })}
              </p>
              {still.slice(0, initiallyShown).map((one) => (
                <p key={one.guestId}>
                  {[
                    one.name,
                    ...untoldLines(one, currentLocale()).map(({ key, ...values }) =>
                      t(`eventMessages.${key}`, values),
                    ),
                  ].join(' · ')}
                </p>
              ))}
              {still.length > initiallyShown && (
                <button
                  type="button"
                  className="desk-text"
                  data-focus="see-all-open"
                  onClick={() => {
                    setListing(true);
                    focus('see-all');
                  }}
                >
                  {t('eventMessages.seeAll', { count: stillCount })}
                </button>
              )}
            </div>
          )}
          {found != null && !none && (
            <SendCredits
              check={found}
              email={email}
              sms={sms}
              whatsApp={whatsApp}
              wait={<SmsWait check={found} sms={sms} whatsApp={whatsApp} />}
            />
          )}
          {found != null && !none && (
            <WaysPast check={found} channels={channels} event={event} sending={sending} />
          )}
        </>
      )}
      <div role="alert">
        {refused && (
          <p className="desk-error">
            <Glyph name="alert" size={15} weight={2.3} />
            {t('eventMessages.failRefused')}
          </p>
        )}
      </div>
      <div className="mg-check-acts">
        {found == null || none ? (
          <button type="button" className="desk-text" onClick={onBack}>
            {t('eventMessages.who.backToWho')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button button-primary mg-go"
              data-focus="go"
              aria-describedby={whyOff}
              aria-busy={sending || recounting}
              {...freshPress}
              onClick={() => send(found)}
            >
              {t('eventMessages.sendTo', { count: found.people })}
            </button>
            <button type="button" className="desk-text" {...offButton(sending)} onClick={onBack}>
              {t('eventMessages.changeIt')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

import type { ChangeNoticeCheck, ChangeNoticeScope, UntoldChanges } from '@soirely/api-client';
import {
  type TellSendLine,
  changeAudienceCountWords,
  tellItemKey,
  tellLineAlerts,
  tellSendFailed,
  tellSheetParts,
  tellHold,
  untoldLines,
} from '@soirely/domain';
import { useCallback, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { STOPPED_FOCUS, StoppedNotice, StoppedSlot } from '../../../components/MessagesStopped.tsx';
import { Dialog } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { refusalWords, stoppedWhen, useMessagesStop } from '../../../messagesStopped.ts';
import { ChangeMessagePanel, ChangeSheetItem } from './ChangeNoticeItems.tsx';
import { SendCredits, SendPills, SmsWait } from './MessagesChannels.tsx';
import './tellGuests.css';

type Figures = Extract<ChangeNoticeCheck, { allTold: false }>;

/** Guests have not been told yet: on the event's Overview under the cover card, and at the head of Messages (sc-4330). */
export function UntoldBanner({
  untold,
  onTell,
  onDismiss,
  tellRef,
}: {
  untold: UntoldChanges | null;
  tellRef: RefObject<HTMLButtonElement | null>;
  onTell: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();

  if (untold == null || untold.items.length === 0) return null;

  return (
    <section className="mg-untold" aria-labelledby={titleId}>
      <h2 id={titleId} className="mg-untold-title">
        <Glyph name="alert" size={16} weight={2.2} />
        {t('tellGuests.notTold')}
      </h2>
      <ul className="mg-untold-list">
        {untold.items.map((item) => (
          <li key={item.kind}>{t(tellItemKey(item.kind))}</li>
        ))}
      </ul>
      <div className="mg-acts">
        <button ref={tellRef} type="button" className="desk-text" onClick={onTell}>
          {t('tellGuests.tellThem')}
        </button>
        <button type="button" className="desk-text is-quiet" onClick={onDismiss}>
          {t('tellGuests.dismiss')}
        </button>
      </div>
    </section>
  );
}

/** Tell {n} guests? (sc-4330): Soirely's prepared message by every channel, the hosts' note on each guest's page only. Nothing goes until Send, and a Send that fails keeps the sheet, the note and the focus. While Soirely has stopped the organisation's messages (sc-156159), Send is refused here and nothing is asked of the API. */
export function TellSheet({
  eventId,
  timeZone,
  scope,
  onClose,
}: {
  eventId: string;
  timeZone: string;
  scope?: ChangeNoticeScope;
  /** What to say once it closes: a Send's line, the all-told line, or null for Not now. */
  onClose: (said: string | null, submitted?: boolean, sent?: boolean) => void;
}) {
  const { t } = useTranslation();
  const noteId = useId();
  const hintId = useId();
  const peopleId = useId();
  const [figures, setFigures] = useState<Figures | 'loading' | 'failed'>('loading');
  const [note, setNote] = useState('');
  const [line, setLine] = useState<{ line: TellSendLine; presses: number } | null>(null);
  const pressedEarly = useRef(false);
  const [busy, setBusy] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const key = useRef(crypto.randomUUID());
  const halt = useMessagesStop();
  const [stopRefusals, setStopRefusals] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const closing = useRef(onClose);

  useEffect(() => {
    closing.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (stopRefusals === 0) return;
    body.current?.querySelector<HTMLElement>(`[data-focus="${STOPPED_FOCUS}"]`)?.focus();
  }, [stopRefusals]);

  const fetchFigures = useCallback(
    () =>
      api.changeNoticeCheck(eventId, scope).then(
        (check) => {
          if (check.allTold) {
            closing.current(t('tellGuests.allTold'));
            return;
          }

          setFigures(check);
          if (pressedEarly.current) {
            pressedEarly.current = false;
            setLine((was) => ({ line: 'pressedEarly', presses: (was?.presses ?? 0) + 1 }));
          }
        },
        () => setFigures('failed'),
      ),
    [eventId, scope, t],
  );

  useEffect(() => {
    void fetchFigures();
  }, [fetchFigures]);

  const shown = typeof figures === 'object' ? figures : null;
  const hold = shown == null ? null : tellHold(shown);
  const say = (next: TellSendLine) =>
    setLine((was) => ({ line: next, presses: (was?.presses ?? 0) + 1 }));

  const stopRefused = () => {
    setLine(null);
    setStopRefusals((n) => n + 1);
  };

  const send = async () => {
    if (busy) return;

    if (halt.stop != null) {
      stopRefused();
      return;
    }

    if (figures === 'loading') {
      pressedEarly.current = true;
      return;
    }

    if (figures === 'failed' || shown == null) {
      setLine(null);
      setFigures('loading');
      void fetchFigures();
      return;
    }

    if (!navigator.onLine) {
      say('failOffline');
      return;
    }

    setBusy(true);
    setLine(null);

    try {
      const sent = await api.sendChangeNotice(
        eventId,
        key.current,
        note,
        shown.rates ?? null,
        scope,
      );

      onClose(
        sent.allTold
          ? t('tellGuests.allTold')
          : shown.guests === 1 && shown.name != null
            ? t('tellGuests.sendingToName', { name: shown.name })
            : t('tellGuests.sendingTo', { count: shown.guests }),
        true,
        !sent.allTold,
      );
    } catch (error) {
      if (halt.learn(error)) stopRefused();
      else say(tellSendFailed(error));
    } finally {
      setBusy(false);
    }
  };

  const title =
    shown == null
      ? t('tellGuests.tellGuests')
      : shown.guests === 1 && shown.name != null
        ? t('tellGuests.tellName', { name: shown.name })
        : t('tellGuests.tellTitle', { count: shown.guests });
  const sheet = shown == null ? null : tellSheetParts(shown);
  const unreachable = shown == null ? [] : byName(shown.cantBeTold);

  return (
    <Dialog
      title={title}
      verb={t('tellGuests.send')}
      dismiss={t('tellGuests.notNow')}
      busy={busy ? t('tellGuests.send') : undefined}
      onDismiss={() => onClose(null)}
      onConfirm={() => void send()}
    >
      <div ref={body} className="mg-tell">
        {halt.stop != null && (
          <StoppedNotice
            organisation={halt.stop.organisation}
            when={stoppedWhen(halt.stop.stoppedAt, timeZone, t)}
          />
        )}
        {halt.stop != null && (
          <StoppedSlot
            refusals={stopRefusals}
            words={refusalWords('message', halt.stop.organisation, t)}
          />
        )}
        {sheet?.who != null && <p className="mg-tell-who">{t(sheet.who)}</p>}
        <div className="mg-tell-figures" aria-busy={shown == null}>
          <p className="mg-tell-label">{t('tellGuests.sentBy')}</p>
          {shown == null ? (
            <span className="mg-tell-shapes" aria-hidden="true">
              <span className="skeleton-bar mg-tell-shape" />
              <span className="skeleton-bar mg-tell-shape" />
            </span>
          ) : (
            <SendPills check={shown} channels={['email', 'sms', 'whatsapp']} />
          )}
        </div>
        {shown == null ? (
          <span className="skeleton-bar mg-tell-shape is-line" aria-hidden="true" />
        ) : (
          unreachable.length > 0 && (
            <div>
              <p className="mg-info">
                <Glyph name="info" size={15} weight={2.1} />
                {t('tellGuests.cannotBeReached', { count: unreachable.length })}
              </p>
              <button
                type="button"
                className="desk-text"
                aria-expanded={seeing}
                aria-controls={peopleId}
                onClick={() => setSeeing((now) => !now)}
              >
                {t('tellGuests.seeWho')}
              </button>
              <ul id={peopleId} className="mg-tell-people" hidden={!seeing}>
                {unreachable.map((person) => (
                  <li key={person.guestId}>
                    <span className="mg-tell-name">{person.name}</span>
                    <span className="mg-tell-hint">
                      {untoldLines(person, currentLocale())
                        .map(({ key, ...values }) => t(`eventMessages.${key}`, values))
                        .join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )
        )}
        <TellMessage figures={shown} />
        <div className="mg-tell-part">
          <label htmlFor={noteId} className="mg-tell-label">
            {t('tellGuests.noteForGuests')}
            <span className="mg-optional">{t('eventMessages.optional')}</span>
          </label>
          <textarea
            id={noteId}
            className="mg-tell-note"
            rows={1}
            value={note}
            aria-describedby={hintId}
            onChange={(event) => setNote(event.target.value)}
          />
          <p id={hintId} className="mg-tell-hint">
            {t('tellGuests.noteHint')}
          </p>
        </div>
        <div className="mg-tell-cost" aria-busy={shown == null}>
          {shown == null ? (
            <span className="skeleton-bar mg-tell-shape is-line" aria-hidden="true" />
          ) : (
            <>
              <SendCredits
                check={shown}
                notice
                email={shown.toldByEmail > 0}
                sms={shown.toldByTexts > 0}
                whatsApp={shown.toldByWhatsApp > 0}
                heldLine={
                  hold != null ? (
                    <p className="mg-sms-wait mg-tell-wait is-held">
                      <Glyph name="clock" size={15} weight={2.2} />
                      {t(`tellGuests.${hold.key}`, { count: hold.count })}
                    </p>
                  ) : undefined
                }
              />
              <SmsWait
                check={shown}
                notice
                sms={shown.toldByTexts > 0}
                whatsApp={shown.toldByWhatsApp > 0}
              />
            </>
          )}
          {figures === 'failed' && line == null && (
            <p className="mg-tell-hint is-wrong" role="alert">
              <Glyph name="alert" size={15} weight={2.2} />
              {t('tellGuests.figuresFailed')}
            </p>
          )}
          {line != null &&
            (tellLineAlerts(line.line) ? (
              <p key={line.presses} className="mg-tell-hint is-wrong" role="alert">
                <Glyph name="alert" size={15} weight={2.2} />
                {t(`tellGuests.${line.line}`)}
              </p>
            ) : (
              <p key={line.presses} className="mg-tell-hint" role="status">
                {t(`tellGuests.${line.line}`)}
              </p>
            ))}
        </div>
      </div>
    </Dialog>
  );
}

function byName<T extends { name: string }>(people: readonly T[]): T[] {
  const order = new Intl.Collator(currentLocale());

  return [...people].sort((one, other) => order.compare(one.name, other.name));
}

function TellMessage({ figures }: { figures: Figures | null }) {
  const { t } = useTranslation();

  return (
    <div className="mg-tell-part">
      <p className="mg-tell-label">{t('tellGuests.message')}</p>
      {figures == null ? (
        <p className="mg-bone-text" aria-hidden="true" />
      ) : (
        <ChangeMessageLines figures={figures} />
      )}
      <p className="mg-tell-hint">{t('tellGuests.eachLanguage')}</p>
      {figures?.emailAddsAddress === true && (
        <p className="mg-tell-hint">{t('tellGuests.emailAddsAddress')}</p>
      )}
      {figures?.items.some(({ kind }) => kind === 'tables') === true && (
        <p className="mg-tell-hint">{t('tellGuests.ownTable')}</p>
      )}
    </div>
  );
}

function ChangeMessageLines({ figures }: { figures: Pick<UntoldChanges, 'items' | 'guests'> }) {
  const { t } = useTranslation();
  const { parts, mixed } = tellSheetParts(figures);

  if (!mixed) {
    return parts.length > 0 && <ChangeMessagePanel lines={parts.map(({ line }) => line)} />;
  }

  return parts.map((part) => (
    <ChangeSheetItem
      key={part.item}
      heading={t(part.item)}
      audience={
        part.who == null
          ? changeAudienceCountWords(part.count ?? null, t)
          : t(part.who, { name: part.name })
      }
    >
      <ChangeMessagePanel lines={[part.line]} />
    </ChangeSheetItem>
  ));
}

import {
  ApiError,
  type GuestMessageChannel,
  type GuestMessageCheck,
  type GuestMessageDetails,
  type OrganisationEvent,
  type PickableGuest,
} from '@soirely/api-client';
import {
  type Who,
  formatEventClock,
  formatEventDate,
  formatEventMoment,
  numberFormat,
} from '@soirely/domain';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { STOPPED_FOCUS, StoppedSlot } from '../../../components/MessagesStopped.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import {
  cancelledAtWords,
  refusalWords as stoppedRefusalWords,
  useMessagesStop,
} from '../../../messagesStopped.ts';
import { offButton } from '../../../offButton.ts';
import { useServerNow } from '../../../serverNow.ts';
import { useZoneCity } from '../../../zoneCities.ts';
import { SendCredits, SmsWait } from './MessagesChannels.tsx';
import { WaysPast } from './MessagesWaysPast.tsx';
import { LaterDialog } from './MessagesLater.tsx';
import { InviteGuestListFailure } from './InviteGuestListFailure.tsx';
import {
  type FieldHandle,
  InsertMenu,
  MessageField,
  MessagePreview,
  MessageWords,
} from './MessagesWriteItOnce.tsx';
import type { MessageRead } from './messagesArea.ts';
import { gate } from './messagesGate.ts';
import { zoneWords } from './messagesLater.ts';
import { nobodyToPreview, useToCount } from './useToCount.ts';

import './scheduledEditFooter.css';

/** What a Scheduled message's row needs from its pane: the event's zone, whether the reader may act, and how to say and show a change. */
export interface Held {
  eventId: string;
  organisationId: string;
  timeZone: string;
  /** When the event ends, the latest a Later time may be. */
  endsAt: string;
  manage: boolean;
  say: (words: string) => void;
  focus: (key: string) => void;
  changed: () => void;
  /** A read of a message newer than the conversation's, as Send now answers it, so its countdown shows from the answer (sc-134137). */
  heard: (read: MessageRead) => void;
  /** The Scheduled message open in the box, and the one whose Send now check is showing. */
  editing: Editing | null;
  checking: string | null;
  onEdit: (message: GuestMessageDetails) => void;
  onSendNow: (message: GuestMessageDetails) => void;
  onKeep: () => void;
  /** The message whose Send now Soirely refused for the stop (sc-156159), and how many presses, so each reads out again. */
  stopRefused: { id: string; presses: number } | null;
  onStopRefused: (id: string) => void;
}

/** Why a save of a Scheduled message was refused: a colleague's save since (412), or what the message became (409). */
export type SaveRefusal =
  { kind: 'changed'; name: string } | { kind: 'sent' | 'cancelled' | 'too_late' };

export interface Editing {
  id: string;
  version: number;
  refused: SaveRefusal | null;
}

function saveRefusalOf(error: unknown): SaveRefusal | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 412) return { kind: 'changed', name: error.problem.changedBy ?? '' };
  if (error.status === 409) return { kind: error.problem.state ?? 'sent' };

  return null;
}

function whenOf(message: GuestMessageDetails, timeZone: string): { date: string; time: string } {
  const at = message.goesAt ?? message.sentAt;
  const locale = currentLocale();

  return {
    date: formatEventDate(at, timeZone, locale, false),
    time: formatEventClock(at, timeZone, locale),
  };
}

/** A message that has not gone (sc-3963): Scheduled and dashed with Edit, Send now and Cancel…, or ended without going, greyed and with nothing to do. */
export function Unsent({ message, held }: { message: GuestMessageDetails; held: Held }) {
  const { t } = useTranslation();
  const { organisation, stop } = useMessagesStop();
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);
  const locale = currentLocale();
  const goesAt = message.goesAt ?? message.sentAt;
  const zone = useZoneCity(held.timeZone);
  const when = `${formatEventMoment(goesAt, held.timeZone, zone.language)} ${zoneWords(zone, goesAt, true)}`;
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

  const edit = held.editing?.id === message.id ? held.editing : null;
  const editing = edit != null;
  const checking = held.checking === message.id ? message : null;
  const refusals = held.stopRefused?.id === message.id ? held.stopRefused.presses : 0;
  const stopSlot = refusals > 0 && stop != null && (
    <li className="mg-said is-host">
      <StoppedSlot
        refusals={refusals}
        words={stoppedRefusalWords('message', stop.organisation, t)}
      />
    </li>
  );

  if (message.state === 'scheduled')
    return (
      <>
        <li className="mg-said is-host">
          {bubble(editing ? 'is-dashed is-dim' : 'is-dashed')}
          {message.paused && (
            <p className="mg-meta is-end" lang={zone.lang}>
              <span className="mg-bit">
                <span className="mg-mark is-scheduled" aria-hidden="true" />
                {zone.t('eventMessages.scheduled')}
              </span>
              <span aria-hidden="true">·</span>
              <span className="mg-bit">{when}</span>
            </p>
          )}
          {message.paused && (
            <p className="mg-paused">
              <span className="mg-paused-mark" aria-hidden="true">
                <span />
                <span />
              </span>
              {t('eventMessages.pausedWaits', { count: message.tooLateAfterHours })}
            </p>
          )}
          {editing
            ? edit?.refused == null && (
                <p className="mg-goes">
                  {message.paused
                    ? t('eventMessages.editingPaused')
                    : t('eventMessages.editing', whenOf(message, held.timeZone))}
                </p>
              )
            : !message.paused && (
                <p className="mg-goes" lang={zone.lang}>
                  {zone.t('eventMessages.goesAt', { when })}
                </p>
              )}
          {held.manage && !editing && checking == null && (
            <div className="mg-acts is-end">
              <button
                type="button"
                className="desk-text"
                data-focus="edit"
                onClick={() => held.onEdit(message)}
              >
                {t('eventMessages.edit')}
              </button>
              <button
                type="button"
                className="desk-text"
                data-focus={`send-now-${message.id}`}
                onClick={() => held.onSendNow(message)}
              >
                {t('eventMessages.sendNow')}
              </button>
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
        {checking != null && (
          <li className="mg-said is-host">
            <SendNowCheck message={checking} held={held} />
          </li>
        )}
        {stopSlot}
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
  const caught = cancelled && message.reason === 'messages_stopped';
  const paid = message.channels.includes('sms') || message.channels.includes('whatsapp');

  return (
    <>
      <li className="mg-said is-host">
        {bubble('is-greyed')}
        {(!cancelled || caught) && (
          <p className="mg-meta is-end">
            <span className="mg-bit">
              <span className="mg-mark is-notsent" aria-hidden="true" />
              {caught ? t('messagesStopped.rowStatus') : t('eventMessages.notSentTooLate')}
            </span>
          </p>
        )}
      </li>
      <li className="mg-system">
        <Glyph name={cancelled ? 'clear' : 'clock'} size={15} weight={2.1} />
        <p>
          {caught
            ? t('messagesStopped.cancelled', {
                organisation: stop?.organisation ?? organisation?.name ?? '',
                time:
                  message.endedAt == null
                    ? ''
                    : cancelledAtWords(message.endedAt, held.timeZone, t),
              })
            : cancelled
              ? t('eventMessages.cancelledBy', {
                  name: message.cancelledBy ?? t('eventMessages.soirely'),
                  time: endedAt,
                })
              : t('eventMessages.tooLateWhy', { count: message.tooLateAfterHours })}
          {message.reason === 'event_finished' && (
            <span className="mg-system-why">{t('eventMessages.finishedWhy')}</span>
          )}
          {caught && paid && (
            <span className="mg-system-why">{t('messagesStopped.creditsBack')}</span>
          )}
        </p>
      </li>
      {stopSlot}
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
    const keys = (event: globalThis.KeyboardEvent) => {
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

function refusalWords(refusal: SaveRefusal, t: ReturnType<typeof useTranslation>['t']): string {
  switch (refusal.kind) {
    case 'changed':
      return t('eventMessages.notSavedChanged', { name: refusal.name });
    case 'sent':
      return t('eventMessages.notSavedSent');
    case 'cancelled':
      return t('eventMessages.notSavedCancelled');
    case 'too_late':
      return t('eventMessages.notSavedTooLate');
  }
}

function RefusedSave({ refusal, onReload }: { refusal: SaveRefusal; onReload: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="mg-refused" role="alert" tabIndex={-1} data-focus="refused-save">
      <Glyph name="alert" size={18} weight={2.2} />
      <div className="mg-refused-words">
        <p className="mg-refused-head">{refusalWords(refusal, t)}</p>
        <p>{t('eventMessages.textStillHere')}</p>
        <button type="button" className="desk-text" onClick={onReload}>
          <Glyph name="refresh" size={17} weight={2.2} />
          {t('eventMessages.reload')}
        </button>
      </div>
    </div>
  );
}

/** A Send to {count} people that did not go: its line under the check's buttons, read out over whatever was being said (sc-134137). */
export function NotSentLine({ words }: { words: string }) {
  return (
    <p className="desk-error mg-not-sent" role="alert" tabIndex={-1} data-focus="check-not-sent">
      <Glyph name="alert" size={15} weight={2.2} />
      {words}
    </p>
  );
}

/** Send now: the check set to now, worked out from the message as it stands, and on into the ten seconds. */
function SendNowCheck({ message, held }: { message: GuestMessageDetails; held: Held }) {
  const { t } = useTranslation();
  const [check, setCheck] = useState<GuestMessageCheck | null>(null);
  const [going, setGoing] = useState(false);
  const [notSent, setNotSent] = useState<string | null>(null);
  const sentenceId = useId();
  const latest = useRef(held);
  useEffect(() => {
    latest.current = held;
  });
  const { eventId, onKeep, focus, changed, heard } = held;
  const waiting = useRef(false);
  const halt = useMessagesStop();

  useEffect(() => {
    let current = true;

    api.scheduledGuestMessageCheck(eventId, message.id).then(
      (found) => {
        if (!current) return;
        setCheck(found);
        latest.current.focus('check');
      },
      () => {
        if (!current) return;
        latest.current.onKeep();
        latest.current.changed();
      },
    );

    return () => {
      current = false;
    };
  }, [eventId, message.id]);

  useEffect(() => {
    const keys = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape' || key.defaultPrevented) return;
      key.preventDefault();
      if (waiting.current) return;
      latest.current.onKeep();
      latest.current.focus(`send-now-${message.id}`);
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [message.id]);

  /** A press that did not reach Soirely, or that it refused, keeps the check with its line (sc-134137); one it answered as gone, cancelled or too late closes it. */
  function go(without: GuestMessageChannel[] = []): void {
    if (waiting.current) return;
    waiting.current = true;
    setGoing(true);
    setNotSent(null);
    const at = Date.now();
    gate
      .write(() => api.sendGuestMessageNow(eventId, message.id, without, check?.rates))
      .then(
        (sent) => {
          onKeep();
          heard({ message: sent.message, at });
          focus('cancel');
        },
        (error: unknown) => {
          waiting.current = false;
          setGoing(false);
          if (!(error instanceof ApiError)) return setNotSent(t('eventMessages.failOffline'));
          if (error.status >= 500 || error.status === 429)
            return setNotSent(t('eventMessages.failRefused'));
          onKeep();
          changed();
          if (halt.learn(error)) {
            held.onStopRefused(message.id);
            focus(STOPPED_FOCUS);
          }
        },
      );
  }

  if (check == null)
    return (
      <div className="mg-check" role="status" aria-busy="true">
        <p className="mg-check-sentence" tabIndex={-1} data-focus="check">
          {t('eventMessages.loadingNumbers')}
        </p>
      </div>
    );

  const email = message.channels.includes('email');
  const sms = message.channels.includes('sms');
  const whatsApp = message.channels.includes('whatsapp');
  const count = (n: number) => numberFormat(currentLocale()).format(n);

  return (
    <div
      className="mg-check"
      role="alertdialog"
      aria-label={t('eventMessages.checkName')}
      aria-describedby={sentenceId}
    >
      <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
        {t('eventMessages.cannotUndo', { count: check.people })}
      </p>
      <p className="mg-check-line">
        {t('eventMessages.goesNowInstead', whenOf(message, held.timeZone))}
      </p>
      {(email && check.toldByEmail > 0) ||
      (sms && check.toldByTexts > 0) ||
      (whatsApp && check.toldByWhatsApp > 0) ? (
        <ul className="mg-pills">
          {email && check.toldByEmail > 0 && (
            <li>
              <Glyph name="mail" size={15} weight={2} />
              {t('eventMessages.email')} · {count(check.toldByEmail)}
            </li>
          )}
          {sms && check.toldByTexts > 0 && (
            <li>
              <Glyph name="sms" size={15} weight={2} />
              {t('eventMessages.sms')} · {count(check.toldByTexts)}
            </li>
          )}
          {whatsApp && check.toldByWhatsApp > 0 && (
            <li>
              <Glyph name="whatsApp" size={15} weight={2} />
              {t('eventMessages.whatsApp')} · {count(check.toldByWhatsApp)}
            </li>
          )}
        </ul>
      ) : null}
      {check.cantBeTold.length > 0 && (
        <p className="mg-cant-head">
          {t('eventMessages.cantBeTold', { count: check.cantBeTold.length })}
        </p>
      )}
      <SendCredits
        check={check}
        email={email}
        sms={sms}
        whatsApp={whatsApp}
        wait={<SmsWait check={check} sms={sms} whatsApp={whatsApp} />}
      />
      <WaysPast
        check={check}
        channels={message.channels}
        event={{ id: eventId, organisationId: held.organisationId }}
        sending={going}
        onWithout={go}
      />
      <div className="mg-check-acts">
        <button
          type="button"
          className="button button-primary mg-go"
          data-focus="go"
          {...offButton(going)}
          onClick={() => go()}
        >
          {t('eventMessages.sendTo', { count: check.people })}
        </button>
        <button
          type="button"
          className="desk-text"
          {...offButton(going)}
          onClick={() => {
            onKeep();
            focus(`send-now-${message.id}`);
          }}
        >
          {t('eventMessages.keepScheduled')}
        </button>
      </div>
      {notSent != null && <NotSentLine words={notSent} />}
    </div>
  );
}

/** Edit on a Scheduled message, in the box at the foot of its conversation: Save, or Change when for its time. */
export function EditBox({
  message,
  edit,
  held,
  event,
  guests,
  onRefused,
  onSaved,
}: {
  message: GuestMessageDetails;
  edit: Editing;
  held: Held;
  event: OrganisationEvent;
  guests: readonly PickableGuest[] | null;
  onRefused: (refusal: SaveRefusal) => void;
  onSaved: (version: number) => void;
}) {
  const { t } = useTranslation();
  const [subject, setSubject] = useState(message.subject ?? '');
  const [words, setWords] = useState(message.message);
  const [wrong, setWrong] = useState<string | null>(null);
  const [later, setLater] = useState<{ refused: string | null; busy: boolean } | null>(null);
  const busy = useRef(false);
  const field = useRef<FieldHandle>(null);
  const ids = useId();
  const [previewing, setPreviewing] = useState(false);
  const [gone, setGone] = useState<readonly string[]>([]);
  const now = useServerNow();
  const previewButton = useRef<HTMLButtonElement>(null);
  const counted = useToCount(held.eventId, whoCounted(message));
  const people = peopleOf(message, guests, counted.match?.guests ?? [], gone);
  const previewOff = nobodyToPreview(counted, guests, people, gone)
    ? t('eventMessages.nobodyToPreview')
    : null;
  const previewUnavailable = people.length === 0;

  function preview(on: boolean): void {
    setPreviewing(on);
    held.focus(on ? 'preview-heading' : 'preview');
  }

  function failed(error: unknown): void {
    setPreviewing(false);
    const refusal = saveRefusalOf(error);

    if (refusal != null) {
      onRefused(refusal);
      held.focus('refused-save');
      return;
    }
    if (error instanceof ApiError && error.status === 422) {
      const said = error.fieldErrors();
      setWrong(said.message ?? said.subject ?? error.problem.title);
      held.focus('body');
      return;
    }
    setWrong(
      t(error instanceof ApiError ? 'eventMessages.failRefused' : 'eventMessages.failOffline'),
    );
  }

  function save(): void {
    if (edit.refused != null) {
      held.focus('refused-save');
      return;
    }
    if (busy.current) return;
    if (words.trim() === '') {
      setWrong(t('eventMessages.enterMessage'));
      held.focus('body');
      return;
    }
    busy.current = true;
    api
      .editGuestMessage(held.eventId, message.id, edit.version, {
        subject: subject.trim() === '' ? null : subject,
        message: words,
      })
      .then(() => {
        held.onKeep();
        held.say(t('eventMessages.editSaved'));
        held.changed();
        held.focus('edit');
      }, failed)
      .finally(() => {
        busy.current = false;
      });
  }

  function moveTo(at: string): void {
    setLater({ refused: null, busy: true });
    api
      .editGuestMessage(held.eventId, message.id, edit.version, {
        subject: message.subject,
        message: message.message,
        at,
      })
      .then(() => {
        setLater(null);
        onSaved(edit.version + 1);
        const locale = currentLocale();
        held.say(
          t('eventMessages.scheduledSaid', {
            date: formatEventDate(at, held.timeZone, locale, false),
            time: formatEventClock(at, held.timeZone, locale),
          }),
        );
        held.changed();
        held.focus('body');
      })
      .catch((error: unknown) => {
        const said =
          error instanceof ApiError && error.status === 422 ? error.fieldErrors().at : undefined;

        if (said != null) {
          setLater({ refused: said, busy: false });
          return;
        }
        setLater(null);
        failed(error);
      });
  }

  function keys(key: KeyboardEvent): void {
    if (key.key !== 'Enter' || !(key.metaKey || key.ctrlKey)) return;
    key.preventDefault();
    save();
  }

  if (previewing)
    return (
      <div className="mg-in is-compose">
        <h2 className="desk-unseen">{t('eventMessages.preview')}</h2>
        <div className="mg-compose-body is-top">
          <MessagePreview
            event={event}
            people={people}
            subject={subject}
            wire={words}
            channels={message.channels}
            now={now}
            onGone={(id) => {
              setGone((was) => [...was, id]);
              if (people.every((one) => one.id === id)) preview(false);
            }}
          />
        </div>
        <div className="mg-preview-bar">
          <button type="button" className="desk-text" onClick={() => preview(false)}>
            <Glyph name="pen" size={17} weight={2.2} />
            {t('eventMessages.edit')}
          </button>
          <button
            type="button"
            className="desk-text"
            aria-pressed="true"
            data-focus="preview-on"
            onClick={() => preview(false)}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {t('eventMessages.previewOn')}
          </button>
          <button
            type="button"
            className="button button-primary mg-save"
            data-focus="save"
            onClick={save}
          >
            {t('eventMessages.save')}
          </button>
        </div>
      </div>
    );

  return (
    <>
      {edit.refused != null && (
        <div className="mg-refused-at">
          <RefusedSave
            refusal={edit.refused}
            onReload={() => {
              held.onKeep();
              held.changed();
              held.focus('heading');
            }}
          />
        </div>
      )}
      <form
        className={wrong == null ? 'mg-composer' : 'mg-composer is-wrong'}
        onSubmit={(submitted) => {
          submitted.preventDefault();
          save();
        }}
      >
        <div className="mg-subject-row">
          <input
            className="mg-subject"
            value={subject}
            aria-label={t('eventMessages.subject')}
            aria-describedby={`${ids}-optional`}
            data-focus="subject"
            onChange={(typed) => setSubject(typed.target.value)}
            onKeyDown={keys}
          />
          <span className={subject === '' ? 'mg-subject-hint' : 'desk-unseen'} aria-hidden>
            {subject === '' && t('eventMessages.subject')}
            <span id={`${ids}-optional`} className="mg-optional">
              {t('eventMessages.optional')}
            </span>
          </span>
        </div>
        <MessageField
          fieldRef={field}
          wire={words}
          editable
          invalid={wrong != null}
          describedBy={wrong == null ? undefined : `${ids}-wrong`}
          onChange={(wire) => {
            setWords(wire);
            setWrong(null);
          }}
          onKeyDown={keys}
        />
        {wrong != null && (
          <p id={`${ids}-wrong`} className="desk-error mg-field-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {wrong}
          </p>
        )}
        <div className="mg-tools is-editing">
          <InsertMenu onPick={(token) => field.current?.insert(token)} />
          <button
            ref={previewButton}
            type="button"
            className="desk-text mg-preview-tool"
            aria-describedby={previewOff == null ? undefined : `${ids}-preview-off`}
            data-focus="preview"
            {...offButton(previewUnavailable)}
            onClick={() => !previewUnavailable && preview(true)}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {t('eventMessages.preview')}
          </button>
          <span className="mg-edit-ends">
            <button
              type="button"
              className="desk-text mg-change-when"
              data-focus="change-when"
              onClick={() => setLater({ refused: null, busy: false })}
            >
              <Glyph name="clock" size={17} weight={2.2} />
              {t('eventMessages.changeWhen')}
            </button>
            <button type="submit" className="button button-primary mg-save" data-focus="save">
              {t('eventMessages.save')}
            </button>
          </span>
        </div>
        {counted.failed && (
          <InviteGuestListFailure
            checking={false}
            message={t('eventMessages.countFailed')}
            retryLabel={t('eventMessages.tryAgain')}
            onRetry={() => {
              previewButton.current?.focus();
              counted.again();
            }}
          />
        )}
        {previewOff != null && (
          <p id={`${ids}-preview-off`} className="mg-why">
            <Glyph name="info" size={16} weight={2.2} />
            <span>{previewOff}</span>
          </p>
        )}
      </form>
      {later != null && (
        <LaterDialog
          at={message.goesAt ?? message.sentAt}
          timeZone={held.timeZone}
          endsAt={held.endsAt}
          refused={later.refused}
          busy={later.busy}
          onSchedule={moveTo}
          onNow={() => {
            setLater(null);
            held.onSendNow(message);
          }}
          onCancel={() => {
            setLater(null);
            held.focus('change-when');
          }}
        />
      )}
    </>
  );
}

/** Whom a Scheduled message's Preview has to count: only conditions are worked out, the rest is already known. */
function whoCounted(message: GuestMessageDetails): Who {
  if (message.audience !== 'conditions') return { kind: 'all' };

  return {
    kind: 'conditions',
    conditions: (message.conditions ?? []).map((shown) =>
      shown.type === 'inGroup' ? { type: 'inGroup', groupId: shown.groupId } : shown,
    ),
    pick: 'who',
  };
}

/** Who a Scheduled message would reach now, for its Preview: everyone, the guests its conditions match, or the guests it was written to. */
function peopleOf(
  message: GuestMessageDetails,
  guests: readonly PickableGuest[] | null,
  matched: readonly { id: string }[],
  gone: readonly string[],
): PickableGuest[] {
  const to =
    message.audience === 'all'
      ? null
      : new Set(
          message.audience === 'conditions' ? matched.map((guest) => guest.id) : message.guestIds,
        );

  return (guests ?? [])
    .filter((guest) => (to == null || to.has(guest.id)) && !gone.includes(guest.id))
    .sort((a, b) => a.name.localeCompare(b.name, currentLocale()));
}

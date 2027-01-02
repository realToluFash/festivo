import {
  type AlreadyInvited,
  type GuestMessageChannel,
  type GuestMessageCheck,
  type GuestMessagePreview,
} from '@soirely/api-client';
import { invitationLine, invitationWords, onlyEmailHelps } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale, dateLocale, useShownLanguage } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import { useFreshPress } from '../../../useFreshPress.ts';
import {
  InsteadOfSms,
  LetThemKnowBy,
  SendCredits,
  SendPills,
  SmsReach,
  SmsWait,
  WhatsAppReach,
} from './MessagesChannels.tsx';
import { WaysPast } from './MessagesWaysPast.tsx';
import { WholeWords } from './WholeWords.tsx';
import { remindersFigure, remindersTextsOffer, remindersWhatsAppOffer } from './makeLiveOffer.ts';
import { RemindersTick } from './RemindersTick.tsx';
import { SendCheckStatus } from './MessagesSendCheck.tsx';
import { type InviteStep, type Unreachable, includedOf } from './messagesInvite.ts';
import { useCheckFocusKeptInView } from './messagesPreviewFocus.ts';
import './messagesInvite.css';

const SHOWN = 2;

/** The invitation's email as Soirely writes it for one guest, in their language; null until it arrives. */
function useInvitationEmail(eventId: string, guestId: string | null) {
  const [got, setGot] = useState<{ id: string; preview: GuestMessagePreview } | null>(null);

  useEffect(() => {
    if (guestId == null) return;
    let current = true;

    api.guestMessagePreview(eventId, guestId, 'invitation').then(
      (preview) => current && setGot({ id: guestId, preview }),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, guestId]);

  const preview = got?.id === guestId ? got.preview : null;
  const email = preview?.notices.find((one) => one.channel === 'email');

  return email == null || preview == null
    ? null
    : { language: preview.guest.language, subject: email.subject, ...invitationWords(email.text) };
}

export function InvitationCard({ eventId, guestId }: { eventId: string; guestId: string | null }) {
  const { t } = useTranslation();
  const shown = useShownLanguage();
  const email = useInvitationEmail(eventId, guestId);
  const title = guestId == null ? t('eventMessages.invite.title') : email?.subject;
  const loading = guestId != null && email == null;

  return (
    <li className="mg-said is-host">
      <div className="mg-soirely" lang={email?.language} aria-busy={loading || undefined}>
        <Glyph name="mail" size={16} />
        <div className="mg-soirely-words">
          {title != null && <p className="mg-soirely-title">{title}</p>}
          {loading && <p className="mg-bone-text" aria-hidden="true" />}
          {email != null && (
            <>
              {email.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              <p>{email.answers.join(' · ')}</p>
            </>
          )}
        </div>
      </div>
      <p className="mg-meta is-end">
        <span className="mg-bit is-prose" lang={shown}>
          {t('eventMessages.invite.soirelysOwn')}
        </span>
      </p>
    </li>
  );
}

/** Soirely's words, filled in for the audience's first guest A to Z: a grey inset, never a field (Messaging-B-Web-Invite). */
export function InviteInset({
  eventId,
  guest,
}: {
  eventId: string;
  guest: { id: string; name: string } | null;
}) {
  const { t } = useTranslation();
  const headId = useId();
  const email = useInvitationEmail(eventId, guest?.id ?? null);

  useCheckFocusKeptInView(guest?.id ?? null, email == null);

  if (guest == null) return null;

  return (
    <section className="mgi-inset" aria-labelledby={headId} aria-busy={email == null}>
      <h3 id={headId} className="mgi-inset-head">
        <span className="mgi-inset-name">{t('eventMessages.invite.title')}</span>
        {` · ${t('eventMessages.previewHeading', { name: guest.name })}`}
      </h3>
      <div className="mgi-inset-box" lang={email?.language}>
        {email != null ? (
          <>
            <p className="mgi-subject">{email.subject}</p>
            {email.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p className="mgi-answers">{email.answers.join(' · ')}</p>
          </>
        ) : (
          <p className="mg-bone-text" aria-hidden="true" />
        )}
      </div>
      <p className="mg-tell-hint">{t('eventMessages.invite.eachLanguage')}</p>
    </section>
  );
}

/** sc-3788's line for a guest already invited, as the guest list says it. */
function invitedWords(one: AlreadyInvited, timeZone: string, t: TFunction) {
  const line =
    one.how == null || one.at == null
      ? null
      : invitationLine(
          t,
          { invitation: { how: one.how, by: one.by, at: one.at } },
          timeZone,
          dateLocale(),
        );

  return line == null ? one.name : `${one.name} · ${line}`;
}

function byName<T extends { name: string }>(people: readonly T[]): T[] {
  const order = new Intl.Collator(currentLocale());

  return [...people].sort((one, other) => order.compare(one.name, other.name));
}

/** Whether the check shows its credit lines, which sc-5937's line and sc-163997's checkbox go with. */
function creditLinesShown(
  check: GuestMessageCheck,
  channels: readonly GuestMessageChannel[],
): boolean {
  return (
    (channels.includes('sms') || channels.includes('whatsapp')) &&
    check.credits != null &&
    (check.credits.used > 0 || check.textsHeld > 0 || check.whatsAppHeld > 0)
  );
}

/** Also send Reminders to answer by SMS as the check shows it (sc-163997), so a Send only ever ticks what was shown. */
export function inviteRemindersOffer(
  check: GuestMessageCheck,
  channels: readonly GuestMessageChannel[],
): { credits: number; noEmail: number } | null {
  return remindersTextsOffer(check, creditLinesShown(check, channels));
}

/** Reminders to answer by WhatsApp as the check shows it (sc-181859): its checkbox while off, its figure alone once on. */
export function inviteRemindersWhatsApp(
  check: GuestMessageCheck,
  channels: readonly GuestMessageChannel[],
): { credits: number; noEmail: number; on: boolean } | null {
  return channels.includes('whatsapp')
    ? remindersWhatsAppOffer(check, creditLinesShown(check, channels))
    : null;
}

/** The invitation's check (sc-3971), as B's card with an invitation's differences: no sentence about their page, who already has it under the title, who can't be reached, and no Later…; or why it cannot go at all. */
export function InviteCard({
  step,
  again,
  channels,
  event,
  untold,
  ticked,
  onTick,
  whatsAppTicked,
  onWhatsAppTick,
  onAgain,
  onSeeAll,
  onChannels,
  onGo,
  onChange,
  onRetry,
  onSendGone,
}: {
  step: InviteStep;
  again: boolean;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  whatsAppTicked: boolean;
  onWhatsAppTick: (ticked: boolean) => void;
  channels: readonly GuestMessageChannel[];
  event: { id: string; organisationId: string; timeZone: string };
  untold: (one: GuestMessageCheck['cantBeTold'][number]) => string;
  onAgain: (again: boolean) => void;
  onSeeAll: (open: 'already' | 'cant' | null) => void;
  onChannels: (next: GuestMessageChannel[]) => void;
  onGo: (check: GuestMessageCheck, without?: GuestMessageChannel[]) => void;
  onChange: () => void;
  onRetry: (focused: boolean) => void;
  /** The refusal took away what had the focus. */
  onSendGone: () => void;
}) {
  const { t } = useTranslation();
  const sentenceId = useId();
  const recheckId = useId();
  const listing =
    (step.kind === 'check' && step.seeAll != null) ||
    ((step.kind === 'refused' || step.kind === 'recheck') && step.seeAll);
  const refusedNow = step.kind === 'refused';
  const sending = step.kind === 'sending';
  const check = step.kind === 'check' || step.kind === 'sending' ? step.check : null;
  const freshPress = useFreshPress(sending ? null : check);
  const keepFocus = useEffectEvent(() => {
    if (document.activeElement === document.body) onSendGone();
  });

  useEffect(() => {
    if (refusedNow) keepFocus();
  }, [refusedNow]);

  useEffect(() => {
    const keys = (key: globalThis.KeyboardEvent) => {
      if (key.key !== 'Escape' || key.defaultPrevented) return;
      if (document.querySelector('.mg-to-pop') != null) return;

      key.preventDefault();
      if (sending) return;
      if (listing) onSeeAll(null);
      else onChange();
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [sending, listing, onSeeAll, onChange]);

  if (step.kind === 'checking')
    return (
      <div className="mg-check" role="status" aria-busy="true">
        <p className="mg-check-sentence" tabIndex={-1} data-focus="check">
          {t('eventMessages.loadingNumbers')}
        </p>
      </div>
    );

  const refused = step.kind === 'refused' ? step.refusal : null;
  const { people, already, choice } = includedOf(step);
  const cant = check?.cantBeTold ?? [];
  const goesTo = people == null ? null : people - cant.length;
  const untoldRefused = (one: Unreachable['guests'][number]) =>
    untold({
      guestId: one.guestId,
      name: one.name,
      reason: (one.reasons[0]?.reason ?? null) as GuestMessageCheck['cantBeTold'][number]['reason'],
      reasons: one.reasons.flatMap((why) =>
        why.reason == null ? [] : [{ ...why, reason: why.reason }],
      ),
      smsOff: false,
    });
  const unreached =
    refused == null
      ? cant.map((one) => ({ id: one.guestId, name: one.name, why: untold(one) }))
      : refused.guests.map((one) => ({
          id: one.guestId,
          name: one.name,
          why: untoldRefused(one),
        }));
  const open = step.kind === 'check' ? step.seeAll : !listing ? null : refused ? 'cant' : 'already';

  return (
    <div
      className="mg-check"
      role="alertdialog"
      aria-label={t('eventMessages.checkName')}
      aria-describedby={sentenceId}
    >
      <p id={sentenceId} className="mg-check-sentence" tabIndex={-1} data-focus="check">
        {refused != null
          ? t('eventMessages.invite.cannotSend', { count: refused.count })
          : goesTo == null
            ? t('eventMessages.cannotUndoUncounted')
            : t('eventMessages.cannotUndo', { count: goesTo })}
      </p>
      {open == null ? (
        <>
          {refused != null ? (
            <p
              className="mg-check-line"
              role={step.kind === 'refused' && step.said ? 'alert' : undefined}
            >
              {t(
                onlyEmailHelps(refused.guests)
                  ? 'eventMessages.inviteEmailOnly'
                  : 'eventMessages.invite.noneReached',
                { count: refused.count },
              )}
            </p>
          ) : (
            already.length > 0 && (
              <AlreadyInvitedPart
                already={already}
                choice={choice}
                again={again}
                timeZone={event.timeZone}
                disabled={sending}
                onAgain={onAgain}
                onSeeAll={() => onSeeAll('already')}
              />
            )
          )}
          <LetThemKnowBy channels={channels} onChange={onChannels} disabled={sending} />
        </>
      ) : (
        <div className="mg-all">
          <button type="button" className="desk-text mg-all-back" onClick={() => onSeeAll(null)}>
            <Glyph name="back" size={17} weight={2.2} />
            {t('eventMessages.backToCheck')}
          </button>
          <p className="mg-cant-head" tabIndex={-1} data-focus="see-all">
            {open === 'already'
              ? t('eventMessages.invite.alreadyHave', { count: already.length })
              : t('eventMessages.invite.cantBeReached', { count: unreached.length })}
          </p>
          <ul className="mg-all-list">
            {open === 'already'
              ? byName(already).map((one) => (
                  <li key={one.guestId} className="mg-all-row">
                    <span>{invitedWords(one, event.timeZone, t)}</span>
                  </li>
                ))
              : byName(unreached).map((one) => (
                  <li key={one.id} className="mg-all-row">
                    <span className="mg-all-name">{one.name}</span>
                    <span>{one.why}</span>
                  </li>
                ))}
          </ul>
        </div>
      )}
      <SendCheckStatus
        id={recheckId}
        check={step.kind === 'recheck' ? step : { at: 'known', id: 0 }}
        onRetry={onRetry}
      />
      {open == null && (
        <>
          {check != null && <SendPills check={check} channels={channels} />}
          {unreached.length > 0 && (
            <div className="mg-cant">
              {refused == null && (
                <p className="mg-cant-head">
                  {t('eventMessages.invite.cantBeReached', { count: unreached.length })}
                </p>
              )}
              {unreached.slice(0, SHOWN).map((one) => (
                <p key={one.id}>{`${one.name} · ${one.why}`}</p>
              ))}
              {unreached.length > SHOWN && (
                <button
                  type="button"
                  className="desk-text"
                  data-focus="see-all-cant"
                  onClick={() => onSeeAll('cant')}
                >
                  {t('eventMessages.seeAll', { count: unreached.length })}
                </button>
              )}
            </div>
          )}
          {refused == null && channels.includes('sms') && (
            <SmsReach check={check} names="outsideCant" />
          )}
          {check != null && (
            <InviteFigures
              check={check}
              channels={channels}
              event={event}
              sending={sending}
              ticked={ticked}
              onTick={onTick}
              whatsAppTicked={whatsAppTicked}
              onWhatsAppTick={onWhatsAppTick}
              onWithout={(without) => onGo(check, without)}
            />
          )}
        </>
      )}
      <div className="mg-check-acts">
        {refused == null && (
          <button
            type="button"
            className="button button-primary mg-go"
            data-focus="go"
            aria-describedby={check == null ? recheckId : undefined}
            {...freshPress}
            onClick={() => check != null && onGo(check)}
          >
            {goesTo == null
              ? t('eventMessages.send')
              : t('eventMessages.sendTo', { count: goesTo })}
          </button>
        )}
        <button type="button" className="desk-text" {...offButton(sending)} onClick={onChange}>
          {t('eventMessages.changeIt')}
        </button>
      </div>
    </div>
  );
}

function AlreadyInvitedPart({
  already,
  choice,
  again,
  timeZone,
  disabled,
  onAgain,
  onSeeAll,
}: {
  already: readonly AlreadyInvited[];
  choice: boolean;
  again: boolean;
  timeZone: string;
  disabled: boolean;
  onAgain: (again: boolean) => void;
  onSeeAll: () => void;
}) {
  const { t } = useTranslation();
  const headId = useId();
  const name = useId();

  return (
    <div className="mgi-already">
      <p id={headId} className="mg-cant-head">
        {t('eventMessages.invite.alreadyHave', { count: already.length })}
      </p>
      {already.slice(0, SHOWN).map((one) => (
        <p key={one.guestId} className="mgi-named">
          {invitedWords(one, timeZone, t)}
        </p>
      ))}
      {already.length > SHOWN && (
        <button type="button" className="desk-text" data-focus="see-all-already" onClick={onSeeAll}>
          {t('eventMessages.seeAll', { count: already.length })}
        </button>
      )}
      {choice && (
        <div className="mgi-choice" role="radiogroup" aria-labelledby={headId}>
          {[false, true].map((value) => (
            <label key={String(value)} className="mg-radio-row">
              <input
                type="radio"
                name={name}
                className="desk-radio"
                checked={again === value}
                disabled={disabled}
                onChange={() => onAgain(value)}
              />
              <span>
                {t(value ? 'eventMessages.invite.sendAgain' : 'eventMessages.invite.leaveOut')}
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the current check says of WhatsApp, credits, waits and reminders. */
function InviteFigures({
  check,
  channels,
  event,
  sending,
  ticked,
  onTick,
  whatsAppTicked,
  onWhatsAppTick,
  onWithout,
}: {
  check: GuestMessageCheck;
  channels: readonly GuestMessageChannel[];
  event: { id: string; organisationId: string };
  sending: boolean;
  ticked: boolean;
  onTick: (ticked: boolean) => void;
  whatsAppTicked: boolean;
  onWhatsAppTick: (ticked: boolean) => void;
  onWithout: (without: GuestMessageChannel[]) => void;
}) {
  const { t } = useTranslation();
  const email = channels.includes('email');
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');
  const reminders = remindersFigure(check, creditLinesShown(check, channels));
  const offer = inviteRemindersOffer(check, channels);
  const whatsAppOffer = inviteRemindersWhatsApp(check, channels);

  return (
    <>
      {whatsApp && <WhatsAppReach check={check} />}
      {sms && whatsApp && <InsteadOfSms check={check} />}
      <SendCredits
        check={check}
        email={email}
        sms={sms}
        whatsApp={whatsApp}
        wait={<SmsWait check={check} sms={sms} whatsApp={whatsApp} />}
      />
      <WaysPast
        check={check}
        channels={channels}
        event={event}
        sending={sending}
        onWithout={onWithout}
      />
      {reminders != null && (
        <p className="mg-credits" data-testid="invite-reminders">
          {t('eventMessages.remindersLine', { count: reminders })}
        </p>
      )}
      {offer != null && (
        <RemindersTick offer={offer} ticked={ticked} onTick={onTick} disabled={sending} />
      )}
      {whatsAppOffer?.on === true && (
        <p className="mg-credits" data-testid="invite-reminders-whatsapp">
          {t('eventMessages.remindersWhatsApp.credits', { count: whatsAppOffer.credits })}
        </p>
      )}
      {whatsAppOffer?.on === false && (
        <RemindersTick
          offer={whatsAppOffer}
          ticked={whatsAppTicked}
          onTick={onWhatsAppTick}
          disabled={sending}
          channel="whatsapp"
        />
      )}
    </>
  );
}

/** The box at the foot is the hosts' note for their pages: optional, plain, no Insert, and Send never held back by an empty one. */
export function NoteBox({
  note,
  wrong,
  held,
  off,
  refused,
  previewRef,
  previewOff,
  previewWaits = false,
  listFailure,
  onNote,
  onBlur,
  onSend,
  onPreview,
}: {
  note: string;
  wrong: string | null;
  held: boolean;
  off: string | undefined;
  refused: string | null;
  previewRef?: RefObject<HTMLButtonElement | null>;
  previewOff: string | null;
  /** Off with nothing said, while who To reaches is not known. */
  previewWaits?: boolean;
  listFailure?: ReactNode;
  onNote: (note: string) => void;
  onBlur: () => void;
  onSend: () => void;
  onPreview: () => void;
}) {
  const { t } = useTranslation();
  const noteId = useId();
  const hintId = useId();
  const wrongId = useId();
  const refusedId = useId();
  const offId = useId();
  const previewUnavailable = previewOff != null || previewWaits || off != null;

  return (
    <form
      className={[
        'mg-composer mgi-note-box',
        held ? 'is-held' : '',
        wrong == null ? '' : 'is-wrong',
      ]
        .filter(Boolean)
        .join(' ')}
      onSubmit={(press) => {
        press.preventDefault();
        onSend();
      }}
    >
      <label htmlFor={noteId} className="mg-tell-label">
        {t('eventMessages.invite.noteForGuests')}
        <span className="mg-optional">{t('eventMessages.optional')}</span>
      </label>
      <textarea
        id={noteId}
        className="mgi-note"
        rows={1}
        value={note}
        readOnly={held || off != null}
        aria-invalid={wrong == null ? undefined : true}
        aria-describedby={[wrong == null ? null : wrongId, hintId, off ?? null]
          .filter((one) => one != null)
          .join(' ')}
        aria-keyshortcuts="Meta+Enter Control+Enter"
        data-focus="body"
        onChange={(typed) => onNote(typed.target.value)}
        onBlur={onBlur}
        onKeyDown={(key) => {
          if (key.key !== 'Enter' || !(key.metaKey || key.ctrlKey)) return;
          key.preventDefault();
          onSend();
        }}
      />
      {wrong != null && (
        <p id={wrongId} className="mg-tell-hint is-wrong" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {wrong}
        </p>
      )}
      {refused != null && (
        <p id={refusedId} className="desk-error" role="alert" tabIndex={-1} data-focus="refused">
          <Glyph name="alert" size={15} weight={2.2} />
          {refused}
        </p>
      )}
      {held ? (
        <p id={hintId} className="mg-tell-hint">
          {t('eventMessages.invite.noteHint')}
        </p>
      ) : (
        <div className="mg-tools">
          <button
            ref={previewRef}
            type="button"
            className="desk-text mg-preview-tool"
            data-focus="preview"
            aria-describedby={previewOff == null ? undefined : offId}
            {...offButton(previewUnavailable)}
            onClick={() => !previewUnavailable && onPreview()}
          >
            <Glyph name="eye" size={17} weight={2.2} />
            {t('eventMessages.preview')}
          </button>
          <span id={hintId} className="mg-goes-page">
            <WholeWords text={t('eventMessages.invite.noteHint')} />
          </span>
          <button
            type="submit"
            className="mg-send"
            aria-label={t('eventMessages.send')}
            aria-keyshortcuts="Meta+Enter Control+Enter"
            aria-describedby={refused == null ? off : refusedId}
            data-focus="send"
            {...offButton(off != null)}
          >
            <Glyph name="send" size={20} weight={2.4} />
          </button>
        </div>
      )}
      {!held && previewOff != null && (
        <p id={offId} className="mg-why">
          <Glyph name="info" size={16} weight={2.2} />
          <span>{previewOff}</span>
        </p>
      )}
      {!held && listFailure}
    </form>
  );
}

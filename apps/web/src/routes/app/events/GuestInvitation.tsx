import {
  ApiError,
  GUEST_INVITATION_HOWS,
  type GuestDetails,
  type GuestInvitationHow,
  canMarkNotInvited,
} from '@soirely/api-client';
import { invitationLine, shownReply } from '@soirely/domain';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph, type GlyphName } from '../../../components/Glyph.tsx';
import { Head, RowWords, TextAction } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';

export type Copy =
  { kind: 'none' } | { kind: 'copied' } | { kind: 'byHand'; url: string } | { kind: 'failed' };

/** A guest's Invitation at a desk: the line, Copy invitation link, Send on WhatsApp with its question, Replace link…, Mark as invited, which opens an inset, and Record a reply. */
export function Invitation({
  guest,
  timeZone,
  heading,
  manages,
  invites,
  copy,
  copyByHand,
  marking,
  markFailed,
  send,
  asked,
  onSendInvitation,
  onSendReminder,
  onCopy,
  onSend,
  onNotSent,
  onSent,
  onReplace,
  onMarking,
  onMark,
  onUnmark,
  onRecord,
}: {
  guest: GuestDetails;
  timeZone: string;
  heading: string;
  manages: boolean;
  invites: boolean;
  copy: Copy;
  copyByHand: ReactNode;
  marking: boolean;
  markFailed: boolean;
  /** sc-26025: WhatsApp's own address for this guest, null where it is not offered. */
  send: string | null;
  asked: boolean;
  /** Send invitation (sc-3971), whatever the guest's state; null without messages.manage, and for a walk-in. */
  onSendInvitation: (() => void) | null;
  /** Send reminder (sc-3981), offered only for a guest invited with no reply; null without messages.manage or while the event cannot send. */
  onSendReminder: (() => void) | null;
  onCopy: () => void;
  onSend: () => void;
  onNotSent: () => void;
  onSent: () => Promise<void>;
  onReplace: () => void;
  onMarking: (marking: boolean) => void;
  onMark: (how: GuestInvitationHow) => void;
  onUnmark: () => void;
  /** sc-52829: the guest's reply, which invites them. */
  onRecord: () => void;
}) {
  const { t } = useTranslation();
  const notYet = shownReply(guest) === 'notYetInvited';
  const remind = onSendReminder != null && shownReply(guest) === 'noReply';
  const line = invitationLine(t, guest, timeZone, dateLocale());

  return (
    <section className="desk-block" aria-labelledby={`${heading}-invitation`}>
      <Head
        level={3}
        title={<span id={`${heading}-invitation`}>{t('guestList.invitation')}</span>}
      />
      {(manages || remind || line != null || (invites && onSendInvitation != null)) && (
        <ul className="desk-rows gs-rows">
          {line != null && (
            <li className="desk-row">
              <IconLead name="send" />
              <div className="gs-row-words">
                <RowWords title={line} lines={[]} />
                {manages && canMarkNotInvited(guest) && (
                  <button
                    type="button"
                    className="desk-text"
                    data-focus="unmark"
                    onClick={onUnmark}
                  >
                    {t('guestList.markNotInvited')}
                  </button>
                )}
              </div>
            </li>
          )}
          {invites && onSendInvitation != null && (
            <li>
              <button
                type="button"
                className="desk-row gs-do"
                data-focus="send-invitation"
                onClick={onSendInvitation}
              >
                <IconLead name="mail" />
                <RowWords
                  title={t('guestList.sendInvitation')}
                  lines={[t('guestList.sendInvitationLine')]}
                />
              </button>
            </li>
          )}
          {remind && (
            <li>
              <button
                type="button"
                className="desk-row gs-do"
                data-focus="send-reminder"
                onClick={onSendReminder}
              >
                <IconLead name="bell" />
                <RowWords
                  title={t('guestList.sendReminder')}
                  lines={[t('guestList.sendReminderLine')]}
                />
              </button>
            </li>
          )}
          {manages && invites && (
            <li>
              <button type="button" className="desk-row gs-do" data-focus="copy" onClick={onCopy}>
                <IconLead name="link" />
                <RowWords title={t('guestList.copyLink')} lines={[t('guestList.copyLinkLine')]} />
              </button>
              <div className="gs-copied">
                <p role="status">
                  {copy.kind === 'copied' && (
                    <span>
                      <Glyph name="tick" size={16} weight={2.6} />
                      {t('guestList.linkCopied')}
                    </span>
                  )}
                </p>
                {copy.kind === 'copied' && notYet && (
                  <button
                    type="button"
                    className="desk-text is-green"
                    onClick={() => onMarking(true)}
                  >
                    {t('guestList.markAsInvited')}
                  </button>
                )}
              </div>
              {copyByHand}
              {copy.kind === 'failed' && (
                <p className="gs-refused" role="alert">
                  {t('guestList.loadFailedLine')}
                </p>
              )}
            </li>
          )}
          {manages && invites && (send != null || (asked && notYet)) && (
            <li>
              {send != null && (
                <a
                  href={send}
                  className="desk-row gs-do"
                  aria-label={t('guestList.sendOnWhatsAppTo', { name: guest.fullName })}
                  data-focus="send"
                  onClick={onSend}
                >
                  <IconLead name="whatsApp" />
                  <RowWords
                    title={t('guestList.sendOnWhatsApp')}
                    lines={[t('guestList.sendLine')]}
                  />
                </a>
              )}
              {asked && notYet && (
                <SentQuestion name={guest.fullName} onNotSent={onNotSent} onSent={onSent} />
              )}
            </li>
          )}
          {manages && (
            <li>
              <button
                type="button"
                className="desk-row gs-do"
                data-focus="replace"
                onClick={onReplace}
              >
                <IconLead name="refresh" />
                <RowWords
                  title={t('guestList.replaceLink')}
                  lines={[t('guestList.replaceLinkLine')]}
                />
              </button>
            </li>
          )}
          {manages && notYet && invites && !asked && (
            <li>
              <button
                type="button"
                className="desk-row gs-do"
                data-focus="mark"
                onClick={() => onMarking(true)}
              >
                <IconLead name="tick" />
                <RowWords title={t('guestList.markAsInvited')} lines={[t('guestList.markLine')]} />
              </button>
            </li>
          )}
          {manages && notYet && invites && !asked && (
            <li>
              <button
                type="button"
                className="desk-row gs-do"
                data-focus="record-not-yet"
                onClick={onRecord}
              >
                <IconLead name="message" />
                <RowWords
                  title={t('guestList.recordReply')}
                  lines={[t('guestList.recordNotYetLine')]}
                />
              </button>
            </li>
          )}
        </ul>
      )}
      {manages && invites && notYet && marking && (
        <MarkInset failed={markFailed} onCancel={() => onMarking(false)} onMark={onMark} />
      )}
      {!manages && <p className="gs-inset gs-read-only">{t('guestList.readOnlyInvited')}</p>}
    </section>
  );
}

/** sc-26025: asked on the press, since a page can't tell whether WhatsApp opened; it stays until answered, a failed mark included. */
function SentQuestion({
  name,
  onNotSent,
  onSent,
}: {
  name: string;
  onNotSent: () => void;
  onSent: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  function sent(): void {
    if (busy) return;
    setFailed(false);
    setBusy(true);
    onSent().then(
      () => setBusy(false),
      (error: unknown) => {
        setBusy(false);
        if (!(error instanceof ApiError && error.is('event_state_invalid'))) setFailed(true);
      },
    );
  }

  return (
    <div
      className="gs-inset gs-asked"
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-line`}
      tabIndex={-1}
      data-focus="send-question"
    >
      {failed && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.markNotSaved')}
        </p>
      )}
      <p id={`${id}-title`} className="gs-inset-title" aria-live="polite">
        {t('guestList.sentOnWhatsApp', { name })}
      </p>
      <div className="gs-inset-foot">
        <TextAction label={t('guestList.notSent')} onClick={onNotSent} />
        <button
          type="button"
          className="gs-pill is-primary"
          aria-busy={busy || undefined}
          onClick={sent}
        >
          {busy ? t('guestList.saving') : t('guestList.markAsInvited')}
        </button>
      </div>
      <p id={`${id}-line`} className="desk-help">
        {t('guestList.ifNotOpened')}
      </p>
    </div>
  );
}

/** How did you invite them?, nothing chosen: Mark as invited with none sends nothing and says so. */
function MarkInset({
  failed,
  onCancel,
  onMark,
}: {
  failed: boolean;
  onCancel: () => void;
  onMark: (how: GuestInvitationHow) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  const [picked, setPicked] = useState<GuestInvitationHow | null>(null);
  const [tried, setTried] = useState(false);
  const wrong = tried && picked == null;
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
  }, []);

  return (
    <div className="gs-inset">
      {failed && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.markNotSaved')}
        </p>
      )}
      <fieldset className="gs-fieldset" aria-describedby={wrong ? `${name}-error` : undefined}>
        <legend className="gs-inset-title">{t('guestList.howInvited')}</legend>
        <div className="gs-ways">
          {GUEST_INVITATION_HOWS.map((how, index) => (
            <label key={how} className={wrong ? 'gs-way is-wrong' : 'gs-way'}>
              <input
                ref={index === 0 ? first : undefined}
                type="radio"
                className="desk-radio"
                name={name}
                checked={picked === how}
                onChange={() => setPicked(how)}
              />
              {t(`guestList.how.${how}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {wrong && (
        <p id={`${name}-error`} className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.howInvitedBlank')}
        </p>
      )}
      <div className="gs-inset-foot">
        <button
          type="button"
          className="gs-pill is-primary"
          onClick={() => {
            if (picked == null) {
              setTried(true);
              first.current?.focus();
              return;
            }
            onMark(picked);
          }}
        >
          {t('guestList.markAsInvited')}
        </button>
        <TextAction label={t('guestList.cancel')} onClick={onCancel} />
      </div>
    </div>
  );
}

export function IconLead({ name }: { name: GlyphName }) {
  return (
    <span className="gs-lead is-icon" aria-hidden="true">
      <Glyph name={name} size={20} weight={2} />
    </span>
  );
}

import { cleanCode, codeProblem } from '@soirely/domain';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type CodeError,
  type ContactKind,
  type ContactRow,
  type VerifyWords,
  verifyWords,
} from '../accountPage.ts';
import { type CodeSource, useCodeCheck } from '../codeCheck.ts';
import { ExpiredCode } from '../components/AccountParts.tsx';
import { type Opening, useTriedOnArrival } from '../components/AccountDialogs.tsx';
import { FieldError } from '../components/FieldError.tsx';
import { Dialog, Field, Note } from '../components/SettingsParts.tsx';
import { offButton } from '../offButton.ts';
import { useStepFocus } from '../stepFocus.ts';
import { type CodeCase, NO_TEXT } from './numberNoText.ts';
import './numberNoText.css';
import { PasteCode } from './PasteCode.tsx';
import { STATUS_WORDS } from './phoneStatus.ts';
import { useOpeningStatus } from './useOpeningStatus.ts';
import { usePasteCode } from './usePasteCode.ts';
import { useWhatsAppFails } from './useWhatsAppFails.ts';

/** Account's VerifyDialog with Paste code under the field for a code sent to a phone number (sc-99215). The paste fills the field and sends nothing: Verify does. */
export function VerifyPasteDialog({
  kind,
  row,
  source,
  start,
  code = null,
  onEdit,
  onClose,
  onVerified,
}: {
  kind: ContactKind;
  row: ContactRow;
  source: CodeSource;
  start?: Opening;
  /** The number's codes route (sc-201615). */
  code?: CodeCase | null;
  /** Use a different number, once WhatsApp could not deliver and texts are closed. */
  onEdit?: () => void;
  onClose: () => void;
  onVerified: (primary: boolean) => Promise<void>;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const resendButton = useRef<HTMLButtonElement>(null);
  const [textedLine, arriveAtTexted] = useStepFocus<HTMLParagraphElement>({ onlyIfLost: true });
  const email = kind === 'email';
  const opened = useOpeningStatus(source);
  const check = useCodeCheck(kind, opened.source);
  const loaded = email ? 'ready' : opened.loaded;
  const { status, resending, wording } = check;
  const waits = loaded !== 'ready' || resending.cooldown > 0;
  const [typed, setTyped] = useState(start?.typed ?? '');
  const [error, setError] = useState<CodeError | null>(null);
  const { failed, sentAgain } = useWhatsAppFails(code?.fails ?? 'never');
  const refused = check.noText ?? code?.refused ?? null;
  const paste = usePasteCode(input, (found) => {
    setTyped(found);
    setError(null);
  });
  const [resendFailed, setResendFailed] = useState(false);
  const routed: VerifyWords = verifyWords(email ? 'email' : wording.line, row.shown, t);
  const words: VerifyWords =
    email || (loaded === 'ready' && check.routeKnown)
      ? routed
      : {
          ...routed,
          lead:
            loaded === 'pending'
              ? STATUS_WORDS.pending(row.shown)
              : STATUS_WORDS.unknown(row.shown),
          codeLabel: STATUS_WORDS.codeLabel,
          blank: STATUS_WORDS.blank,
          wrong: STATUS_WORDS.wrong,
        };
  const shownError = error === 'failed' ? t('verifyEmail.failedBody') : error && words[error];
  const spent =
    status.kind === 'expired'
      ? words.expired
      : status.kind === 'exhausted'
        ? words.exhausted
        : null;
  const busy = status.kind === 'verifying' || status.kind === 'verified';

  // The opening may answer spent after the code field took focus: the field goes, and focus with it.
  useLayoutEffect(() => {
    if (status.kind !== 'expired' && status.kind !== 'exhausted') return;
    const held = document.activeElement;
    if (held == null || held === document.body) resendButton.current?.focus();
  }, [status.kind]);

  async function verify(): Promise<void> {
    if (busy || spent != null) return;
    const problem = codeProblem(typed);
    if (problem != null) {
      setError(problem);
      return input.current?.focus();
    }
    setResendFailed(false);
    const checked = await check.verify(cleanCode(typed));
    if (checked == null) return;
    if (checked.verified) return onVerified(checked.primary);
    if (checked.refusal.kind === 'wrong' || checked.refusal.kind === 'failed') {
      setError(checked.refusal.kind);
      input.current?.focus();
      input.current?.select();
    } else resendButton.current?.focus();
  }

  useTriedOnArrival(start?.tried, () => void verify());

  async function resend(): Promise<void> {
    if (waits) return;
    const resent = await check.resend();
    if (resent == null) return;
    if (resent === 'refused') return input.current?.focus();
    setResendFailed(resent === 'failed');
    if (resent === 'failed') return;
    sentAgain();
    setTyped('');
    setError(null);
    window.requestAnimationFrame(() => input.current?.focus());
  }

  async function textInstead(): Promise<void> {
    const answer = await check.textInstead();
    if (answer === 'texted') arriveAtTexted();
    if (answer === 'refused') input.current?.focus();
  }

  const note =
    refused != null
      ? null
      : check.textingFailed
        ? t('verifyPhone.textInsteadFailed')
        : resendFailed
          ? t('verifyEmail.failedBody')
          : null;

  const offersText =
    !email &&
    loaded === 'ready' &&
    wording.offerText &&
    spent == null &&
    !failed &&
    code?.text !== 'closed' &&
    refused !== 'text';

  return (
    <Dialog
      title={words.title}
      verb={t('account.verify')}
      on={spent == null && !busy}
      locked={busy}
      first={spent == null ? input : resendButton}
      onDismiss={onClose}
      onConfirm={() => void verify()}
    >
      <div>
        <div role="status">
          {failed && (
            <FieldError
              id={`verify-${row.id}-undelivered`}
              quiet
              message={NO_TEXT.failed(row.shown)}
            />
          )}
          {loaded === 'failed' && (
            <FieldError
              id={`verify-${row.id}-status`}
              quiet
              message={STATUS_WORDS.failed(row.shown)}
            />
          )}
          {!failed && loaded !== 'failed' && (
            <Note ref={textedLine} tabIndex={check.texted ? -1 : undefined}>
              {words.lead}
            </Note>
          )}
        </div>
      </div>
      {spent != null ? (
        <ExpiredCode title={spent.title} line={spent.line} />
      ) : (
        <div className="desk-fields">
          <Field
            label={words.codeLabel}
            value={typed}
            inputMode="numeric"
            autoComplete="one-time-code"
            inputRef={input}
            error={shownError}
            onChange={(value) => {
              setTyped(value);
              setError(null);
              paste.typed();
            }}
          />
          {!email && <PasteCode id={`verify-${row.id}-paste`} paste={paste} />}
        </div>
      )}
      <div>
        <div className="desk-red">
          <button
            ref={resendButton}
            type="button"
            className={waits ? 'desk-text account-wait' : 'desk-text'}
            aria-describedby={`verify-${row.id}-resend-note`}
            {...offButton(waits, { dim: false })}
            onClick={() => void resend()}
          >
            {resending.label}
          </button>
          <p className="desk-note" id={`verify-${row.id}-resend-note`}>
            {loaded === 'pending'
              ? STATUS_WORDS.pendingNote
              : loaded === 'failed'
                ? STATUS_WORDS.failedNote
                : t('verifyEmail.resendNote')}
          </p>
          <span className="visually-hidden" role="status">
            {resending.status}
          </span>
          {failed && (
            <button type="button" className="desk-text" onClick={onEdit}>
              {NO_TEXT.useAnother}
            </button>
          )}
          {offersText && (
            <button type="button" className="desk-text" onClick={() => void textInstead()}>
              {t('verifyPhone.textInstead')}
            </button>
          )}
        </div>
        <div className="code-refused" role="status">
          {refused != null && (
            <FieldError
              id={`verify-${row.id}-refused`}
              quiet
              message={spent == null ? NO_TEXT[refused] : NO_TEXT.spent}
            />
          )}
        </div>
      </div>
      {note != null && <FieldError id={`verify-${row.id}-failed`} message={note} />}
    </Dialog>
  );
}

import { formatCountdown } from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { CodeExpired, type CodeSays } from '../../components/AccountVerify.tsx';
import {
  CodeField,
  Field,
  FieldError,
  focusChecked,
  focusRefused,
  keysStayDown,
} from '../../components/Field.tsx';
import { AnswerInView } from '../../components/Screen.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { FocusedScreen, Line, TextAction } from '../../components/Summary.tsx';
import type { CodeError } from '../../kit/accountPage.ts';
import { tokens } from '../../theme/tokens.ts';
import { NO_TEXT } from '../numberNoText.ts';
import { PasteCode, usePasteCode } from '../PasteCode.tsx';

/** `refused`: no code can go this way, so the code field takes focus. */
export type Sending = 'sent' | 'failed' | 'refused';

/** Account's VerifyScreen with Paste code beside the field for a code sent to a phone number (sc-99215). The paste fills the field and sends nothing: Verify does. */
export function VerifyPasteScreen({
  pastes,
  open,
  title,
  lead,
  codeLabel,
  errors,
  spent,
  wait,
  prefill = '',
  startError = null,
  autoFocus = true,
  opener,
  onClose,
  onVerify,
  onResend,
  onTextInstead,
  note = null,
  undelivered = null,
  onEdit,
}: {
  /** A code sent to a phone number: Paste code shows. */
  pastes: boolean;
  open: boolean;
  title: string;
  lead: string;
  codeLabel: string;
  /** Each error in the words of the way the code goes now, so a handover to a text rewords it. */
  errors: Record<CodeError, string>;
  /** Expired or out of tries: its words, in the field's place. */
  spent: { title: string; line: string } | null;
  /** Seconds until a new code may be sent. */
  wait: number;
  prefill?: string;
  startError?: CodeError | null;
  autoFocus?: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  /** Resolves to why the code was not taken, or null once it is. */
  onVerify: (code: string) => Promise<CodeSays | null>;
  onResend: () => Promise<Sending>;
  /** Offered while the code went by WhatsApp. */
  onTextInstead: (() => Promise<Sending>) | null;
  /** Why the last step went nowhere, as a text that could not be sent: each new `answer` brings it into sight above the keys (sc-149434). */
  note?: { words: string; answer: object } | null;
  /** WhatsApp could not deliver and texts are closed: the words that take the lead's place (sc-201615). */
  undelivered?: string | null;
  /** Use a different number, offered while `undelivered` shows. */
  onEdit?: () => void;
}) {
  const { t } = useTranslation();
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<CodeError | null>(startError);
  const [verifying, setVerifying] = useState(false);
  const code = useRef(prefill);
  const field = useRef<TextInputInstance>(null);
  const [pasted, setPasted] = useState<{ code: string; count: number } | null>(null);
  const paste = usePasteCode((found) => {
    code.current = found;
    setError(null);
    setPasted((now) => ({ code: found, count: (now?.count ?? 0) + 1 }));
    setTimeout(() => focusChecked(field), 0);
  });

  async function verify(): Promise<void> {
    if (verifying) return;
    keysStayDown();
    setVerifying(true);
    const says = await onVerify(code.current);
    setVerifying(false);
    if (says == null) return;
    setError(says.error);
    if (says.checked) focusChecked(field);
    else focusRefused(field);
  }

  async function sendAgain(): Promise<void> {
    setError(null);
    const sending = await onResend();
    if (sending === 'refused') focusRefused(field);
    if (sending !== 'sent') return;
    code.current = '';
    setPasted(null);
    setSent((count) => count + 1);
  }

  async function textInstead(): Promise<void> {
    if ((await onTextInstead?.()) === 'refused') focusRefused(field);
  }

  return (
    <FocusedScreen
      open={open}
      title={title}
      verb={{
        label: t('account.verify'),
        on: spent == null,
        busy: verifying,
        onPress: () => void verify(),
        testID: 'account.verify.submit',
      }}
      waits={verifying}
      onCancel={onClose}
      cancelTestID="account.verify.cancel"
      opener={opener}
      testID="account.verify.screen"
    >
      {undelivered == null ? <Line text={lead} /> : <FieldError message={undelivered} />}
      {spent != null ? (
        <CodeExpired title={spent.title} line={spent.line} />
      ) : (
        <View style={styles.field}>
          <Field label={codeLabel} error={error && errors[error]}>
            <CodeField
              key={`${sent}.${pasted?.count ?? 0}`}
              ref={field}
              defaultValue={pasted?.code ?? (sent === 0 ? prefill : '')}
              wrong={error != null}
              submitting={verifying}
              autoFocus={autoFocus || sent > 0}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="done"
              onChangeText={(text) => {
                code.current = text;
                paste.typed();
                if (error != null) setError(null);
              }}
              onSubmitEditing={() => void verify()}
              submitBehavior="submit"
              accessibilityLabel={codeLabel}
              testID="account.verify.code"
            />
          </Field>
          {pastes && <PasteCode nothing={paste.nothing} onText={paste.onText} />}
        </View>
      )}
      <TextAction
        label={
          wait > 0
            ? t('verifyEmail.resendIn', { time: formatCountdown(wait) })
            : t('verifyEmail.resend')
        }
        off={wait > 0}
        figures
        onPress={() => void sendAgain()}
        consequence={t('verifyEmail.resendNote')}
        testID="account.verify.resend"
      />
      {onTextInstead != null && spent == null && (
        <TextAction
          label={t('verifyPhone.textInstead')}
          onPress={() => void textInstead()}
          testID="account.verify.text"
        />
      )}
      {undelivered != null && onEdit != null && (
        <TextAction label={NO_TEXT.useAnother} onPress={onEdit} testID="account.verify.another" />
      )}
      {note != null && (
        <AnswerInView answer={note.answer}>
          <FieldError message={note.words} />
        </AnswerInView>
      )}
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  field: { paddingTop: tokens.spaceXs },
});

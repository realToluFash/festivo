import { formatCountdown } from '@soirely/domain';
import { type RefObject, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import type { CodeError } from '../kit/accountPage.ts';
import type { Resent } from '../steps/useCodeCheck.ts';
import { tokens } from '../theme/tokens.ts';
import {
  CodeField,
  Field,
  FieldError,
  focusChecked,
  focusRefused,
  keysStayDown,
} from './Field.tsx';
import { PasteCode, usePasteCode } from './PasteCode.tsx';
import { AnswerInView } from './Screen.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { FocusedScreen, Line, TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

export const CODE_FIGURES = { fontVariant: ['tabular-nums' as const], letterSpacing: 1.5 };

/** A spent code takes the field's place until a new one is sent. */
export function CodeExpired({ title, line }: { title: string; line: string }) {
  return (
    <AnswerInView style={styles.expired}>
      <Text size={16} weight="semibold">
        {title}
      </Text>
      <Line text={line} />
    </AnswerInView>
  );
}

/** Why a code was not taken: `checked` when the client found it before sending. */
export interface CodeSays {
  error: CodeError;
  checked: boolean;
}

/** Check your email or your messages: the code, a new one after the wait, and a number on WhatsApp may take a text. */
export function VerifyScreen({
  pastes = false,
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
  refusesFirst,
  onVerify,
  onResend,
  onTextInstead,
  note = null,
  undelivered = null,
  onUseAnother,
}: {
  /** A code sent to a phone number: Paste code shows. It fills the field and sends nothing: Verify does (sc-99215). */
  pastes?: boolean;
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
  /** What the client finds wrong with the code before sending it: the button does not turn, and nothing is said as if it were checked (sc-170868). */
  refusesFirst?: ((code: string) => CodeError | null) | undefined;
  /** Resolves to why the code was not taken, or null once it is. */
  onVerify: (code: string) => Promise<CodeSays | null>;
  onResend: () => Promise<Resent>;
  /** Offered while the code went by WhatsApp. */
  onTextInstead: (() => Promise<Resent>) | null;
  /** Why the last step went nowhere, as a text that could not be sent: each new `answer` brings it into sight above the keys (sc-149434). */
  note?: { words: string; answer: object } | null;
  /** WhatsApp failed and no text can follow: the words in the lead's place (sc-201615). */
  undelivered?: string | null;
  /** Use a different number, offered while `undelivered` shows. */
  onUseAnother?: () => void;
}) {
  const { t } = useTranslation();
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<CodeError | null>(startError);
  const [refusal, setRefusal] = useState<object | null>(null);
  const [verifying, setVerifying] = useState(false);
  const code = useRef(prefill);
  const field = useRef<TextInputInstance>(null);
  const [pasted, setPasted] = useState<{ code: string; count: number } | null>(null);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const paste = usePasteCode((found) => {
    code.current = found;
    setError(null);
    setPasted((now) => ({ code: found, count: (now?.count ?? 0) + 1 }));
    setTimeout(() => focusChecked(field), 0);
  });

  async function verify(): Promise<void> {
    if (verifying) return;
    // Found before the button turns, so nothing is said as if it were checked (sc-170868).
    const found = refusesFirst?.(code.current) ?? null;
    if (found != null) {
      keysStayDown();
      show({ error: found, checked: true });
      return;
    }
    keysStayDown();
    setVerifying(true);
    const says = await onVerify(code.current);
    setVerifying(false);
    if (says != null) show(says);
  }

  function show(says: CodeSays): void {
    setError(says.error);
    reportRefusal();
    setRefusal(says.checked ? null : says);
    if (says.checked) focusChecked(field);
    else focusRefused(field);
  }

  async function sendAgain(): Promise<void> {
    setError(null);
    const resent = await onResend();
    if (resent === 'refused') focusRefused(field);
    if (resent !== 'sent') return;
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
          <Field
            label={codeLabel}
            error={error && errors[error]}
            refusal={refusal}
            errorAttempt={errorAttempt}
          >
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
      {undelivered != null && onUseAnother != null && (
        <TextAction
          label={t('verifyPhone.useAnother')}
          onPress={onUseAnother}
          testID="account.verify.another"
        />
      )}
      {note != null && (
        <AnswerInView answer={note.answer}>
          <FieldError message={note.words} attempt={note.answer} />
        </AnswerInView>
      )}
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  field: { paddingTop: tokens.spaceXs },
  expired: { gap: tokens.spaceXxs, paddingTop: tokens.spaceXs },
});

import { formatCountdown } from '@soirely/domain';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { type CodeStatus, asksForCode } from '../kit/code.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { CodeField, Field, focusChecked } from './Field.tsx';
import { Notice } from './Notice.tsx';
import { PasteCode, usePasteCode } from './PasteCode.tsx';
import { useSendingWords } from './ReadOut.tsx';
import { AnswerInView, useFocusOnAnswer } from './Screen.tsx';
import { Text } from './Text.tsx';

/** The code screens' form, an email's and a phone's: `copy` names whose words it speaks in. */
export function CodeForm({
  copy,
  status,
  cooldown,
  error,
  errorAttempt,
  onTyped,
  onLeft,
  onVerify,
  onResend,
  inputRef,
  codeLabel,
  pastes = false,
  children,
}: {
  copy: 'verifyEmail' | 'verifyPhone';
  /** In place of the copy's own, as a phone code from WhatsApp is labelled. */
  codeLabel?: string | undefined;
  status: CodeStatus;
  cooldown: number;
  error: string | null;
  errorAttempt?: unknown;
  onTyped: (code: string) => void;
  onLeft: (code: string) => void;
  onVerify: (code: string, sendingSaid: () => Promise<void>) => void;
  onResend: () => void;
  inputRef?: RefObject<TextInputInstance | null> | undefined;
  /** A code sent to a phone number: Paste code shows. It fills the field and sends nothing: the submit button does (sc-99215). */
  pastes?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const typed = useRef('');
  const verifying = status.kind === 'verifying';
  const sendingSaid = useSendingWords(verifying ? t(`${copy}.submitting`) : undefined);
  const answer = 'opened' in status ? undefined : status;
  const ownInput = useRef<TextInputInstance>(null);
  const input = inputRef ?? ownInput;
  // Send a new code in the code's place brings the field back, or a failure, in its place (sc-11173).
  const [resentInPlace, setResentInPlace] = useState<object | undefined>(undefined);
  const [pasted, setPasted] = useState<{ code: string; count: number } | null>(null);
  const paste = usePasteCode((found) => {
    typed.current = found;
    setResentInPlace(undefined);
    onTyped(found);
    setPasted((now) => ({ code: found, count: (now?.count ?? 0) + 1 }));
    setTimeout(() => focusChecked(input), 0);
  });
  function resend(): void {
    if (pasted != null) {
      typed.current = '';
      setPasted(null);
    }
    onResend();
  }
  useFocusOnAnswer<TextInputInstance>(
    status.kind === 'entering' ? resentInPlace : undefined,
    input,
  );

  return (
    <>
      {status.kind === 'expired' && (
        <AnswerInView answer={answer ?? null}>
          <Notice
            tone="attention"
            mark="!"
            title={t(`${copy}.expiredTitle`)}
            body={t(`${copy}.expiredBody`)}
            answer={answer}
            takesFocus
          />
        </AnswerInView>
      )}

      {status.kind === 'exhausted' && (
        <AnswerInView answer={answer ?? null}>
          <Notice
            tone="attention"
            mark="!"
            title={t(`${copy}.exhaustedTitle`)}
            body={t(`${copy}.exhaustedBody`)}
            answer={answer}
            takesFocus
          />
        </AnswerInView>
      )}

      {status.kind === 'failed' && (
        <AnswerInView answer={answer ?? null}>
          <Notice
            tone="broken"
            mark={tokens.marks.broken.glyph}
            title={t(`${copy}.failedTitle`)}
            body={t(`${copy}.failedBody`)}
            answer={answer}
            takesFocus={resentInPlace != null}
          />
        </AnswerInView>
      )}

      {!asksForCode(status) && (
        <PrimaryButton
          label={t(`${copy}.resend`)}
          onPress={() => {
            setResentInPlace({});
            resend();
          }}
          testID={`${copy}.resend`}
        />
      )}

      {asksForCode(status) && (
        <>
          <Field
            label={codeLabel ?? t(`${copy}.codeLabel`)}
            error={error}
            errorAttempt={errorAttempt ?? (status.kind === 'wrong' ? status : null)}
            refusal={status.kind === 'wrong' ? status : null}
          >
            <CodeField
              key={pasted?.count ?? 0}
              ref={input}
              defaultValue={pasted?.code}
              wrong={error != null}
              submitting={verifying}
              returnKeyType="done"
              onChangeText={(text) => {
                typed.current = text;
                setResentInPlace(undefined);
                paste.typed();
                onTyped(text);
              }}
              onBlur={() => onLeft(typed.current)}
              onSubmitEditing={() => {
                if (!verifying) onVerify(typed.current, sendingSaid);
              }}
              submitBehavior="submit"
              accessibilityLabel={codeLabel ?? t(`${copy}.codeLabel`)}
              testID={`${copy}.code`}
            />
          </Field>
          {pastes && <PasteCode nothing={paste.nothing} onText={paste.onText} />}

          <PrimaryButton
            label={t(`${copy}.submit`)}
            busyLabel={t(`${copy}.submitting`)}
            onPress={() => {
              setResentInPlace(undefined);
              onVerify(typed.current, sendingSaid);
            }}
            busy={verifying}
            testID={`${copy}.submit`}
          />

          <View style={styles.resend}>
            <SecondaryButton
              label={
                cooldown > 0
                  ? t(`${copy}.resendIn`, { time: formatCountdown(cooldown) })
                  : t(`${copy}.resend`)
              }
              onPress={() => {
                setResentInPlace(undefined);
                resend();
              }}
              off={cooldown > 0}
              testID={`${copy}.resendSoon`}
            />
            <Text size={tokens.typeSmall.size} style={styles.secondary}>
              {t(`${copy}.resendNote`)}
            </Text>
          </View>
        </>
      )}

      {children}
    </>
  );
}

const styles = StyleSheet.create({
  resend: { gap: tokens.spaceXs },
  secondary: { color: tokens.colorInkSecondary },
});

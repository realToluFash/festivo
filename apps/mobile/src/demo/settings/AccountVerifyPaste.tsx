import { formatCountdown } from '@soirely/domain';
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  Keyboard,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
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
import { bringIntoView, SETTLED_MS } from '../../components/intoView.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { FocusedScreen, Line, TextAction } from '../../components/Summary.tsx';
import type { CodeError } from '../../kit/accountPage.ts';
import { settledAnswer } from '../../kit/keyboard.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { PasteCode, usePasteCode } from '../PasteCode.tsx';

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
  noteAsked = 0,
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
  onResend: () => Promise<boolean>;
  /** Offered while the code went by WhatsApp. */
  onTextInstead: (() => Promise<void>) | null;
  /** Why the last step went nowhere, as a text that could not be sent. */
  note?: string | null;
  /** Counts each tap the note answers: each brings it wholly into sight above the keys once (sc-149434). */
  noteAsked?: number;
}) {
  const { t } = useTranslation();
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<CodeError | null>(startError);
  const [verifying, setVerifying] = useState(false);
  const code = useRef(prefill);
  const field = useRef<TextInputInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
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
    if (!(await onResend())) return;
    code.current = '';
    setPasted(null);
    setSent((count) => count + 1);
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
      scrollRef={scroll}
      testID="account.verify.screen"
    >
      <Line text={lead} />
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
          onPress={() => void onTextInstead()}
          testID="account.verify.text"
        />
      )}
      {note != null && <NoteAboveKeys message={note} asked={noteAsked} scroll={scroll} />}
    </FocusedScreen>
  );
}

/** The note under the tap it answers, scrolled wholly into sight above the keys for each answer, and again as the keys and the sheet settle as followIntoView does, never after, the keys and the code left as they are; already in sight, it stays put, and taller than the room, its first line rests at the top (sc-149434). */
function NoteAboveKeys({
  message,
  asked,
  scroll,
}: {
  message: string;
  asked: number;
  scroll: RefObject<ScrollViewInstance | null>;
}) {
  const origin = useWindowOrigin();
  const reduced = useReducedMotion();
  const shown = useRef<ViewInstance>(null);
  const bring = useEffectEvent(() => {
    const view = scroll.current;
    const content = view?.getInnerViewRef();
    const host = view?.getNativeScrollRef();
    if (view == null || content == null || host == null) return;
    host.measureInWindow((_x, hostY) =>
      content.measureInWindow((_cx, contentY) =>
        bringIntoView(
          { ref: scroll, offset: { current: hostY - contentY }, origin: { current: origin } },
          shown.current,
          !reduced,
          { aboveKeys: true },
        ),
      ),
    );
  });

  useEffect(() => {
    if (asked === 0) return;
    // As followIntoView: keys that rise, and Android's avoiding view shrinking after them, cover it afresh until it settles.
    const keys = [
      Keyboard.addListener('keyboardDidShow', () => bring()),
      Keyboard.addListener('keyboardDidChangeFrame', () => bring()),
    ];
    const unwatch = () => keys.forEach((key) => key.remove());
    let end = () => {};
    const timer = setTimeout(() => {
      end = settledAnswer(
        () => bring(),
        SETTLED_MS,
        (on) => {
          if (!on) unwatch();
        },
      );
    }, 0);

    return () => {
      clearTimeout(timer);
      end();
      unwatch();
    };
  }, [asked]);

  return (
    <View ref={shown}>
      <FieldError message={message} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { paddingTop: tokens.spaceXs },
});

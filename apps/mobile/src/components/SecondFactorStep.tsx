import { type SecondFactor } from '@soirely/api-client';
import { cleanCode, formatTimeOfDay } from '@soirely/domain';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useFieldRefusal } from '../kit/fieldRefusal.ts';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
import { type CodeMode, codeRefusal, typedCodeProblem } from '../kit/twoFactor.ts';
import { tokens } from '../theme/tokens.ts';
import { AuthFrame, AuthHeading } from './AuthFrame.tsx';
import { Footnote, PrimaryButton, QuietButton } from './Buttons.tsx';
import { CodeField, Field, focusChecked, keysStayDown, TextField } from './Field.tsx';
import { Notice } from './Notice.tsx';
import { AnswerInView } from './Screen.tsx';
import { Text } from './Text.tsx';
import { signInOver } from '../steps/signInOver.ts';

type Status =
  | { kind: 'ready' }
  | { kind: 'checking' }
  | { kind: 'wrong'; message: string }
  | { kind: 'paused'; time: string; liftsAt: number }
  | { kind: 'failed' };

/** "Enter your code" in a password reset, until the reset moves onto TwoFactorStep (sc-29071). */
export function SecondFactorStep({
  title,
  intro,
  recoveryIntro,
  submitLabel,
  pausedNote,
  failedTitle,
  failedBody,
  onVerify,
  onExpired,
  recoveryOnly = false,
}: {
  /** Passkeys and no app: the step takes a recovery code, with no app to switch to (sc-86888). */
  recoveryOnly?: boolean;
  title?: string;
  intro: string;
  recoveryIntro: string;
  submitLabel: string;
  pausedNote?: string;
  failedTitle: string;
  failedBody: string;
  onVerify: (factor: SecondFactor) => Promise<void>;
  onExpired: () => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<CodeMode>(recoveryOnly ? 'recovery' : 'app');
  const [status, setStatus] = useState<Status>({ kind: 'ready' });
  const [blank, setBlank, blankAttempt] = useFieldRefusal<string | null>(null);
  const typed = useRef('');
  const input = useRef<TextInputInstance>(null);

  const checking = status.kind === 'checking';
  const liftsAt = status.kind === 'paused' ? status.liftsAt : null;
  const error = blank ?? (status.kind === 'wrong' ? status.message : null);

  useEffect(() => {
    if (liftsAt == null) return;

    const lift = setTimeout(
      () => {
        input.current?.clear();
        typed.current = '';
        setStatus({ kind: 'ready' });
      },
      Math.max(0, liftsAt - Date.now()),
    );

    return () => clearTimeout(lift);
  }, [liftsAt]);

  function switchTo(next: CodeMode): void {
    setMode(next);
    typed.current = '';
    setBlank(null);
    if (status.kind === 'wrong') setStatus({ kind: 'ready' });
  }

  async function submit(): Promise<void> {
    if (checking || status.kind === 'paused') return;

    // Checked before sending, and a failed check costs no attempt.
    const problem = typedCodeProblem(mode, typed.current);
    setBlank(problem == null ? null : t(problem));
    if (problem != null) {
      focusChecked(input);
      return;
    }

    keysStayDown();
    setStatus({ kind: 'checking' });

    try {
      await onVerify(
        mode === 'app'
          ? { code: cleanCode(typed.current) }
          : { recoveryCode: typed.current.trim() },
      );
      setStatus({ kind: 'ready' });
    } catch (error) {
      const refusal = codeRefusal(error, mode);

      if (refusal.kind === 'expired') {
        onExpired();
        return;
      }

      setStatus(
        refusal.kind === 'wrong'
          ? { kind: 'wrong', message: t(refusal.message) }
          : refusal.kind === 'paused'
            ? {
                kind: 'paused',
                time: formatTimeOfDay(refusal.liftsAt, dateLocale()),
                liftsAt: refusal.liftsAt.getTime(),
              }
            : { kind: 'failed' },
      );
    }
  }

  const label = mode === 'app' ? t('twoFactor.code') : t('twoFactor.recoveryCode');
  const sharedInput = {
    ref: input,
    wrong: error != null,
    submitting: checking,
    onChangeText: (text: string) => {
      typed.current = text;
      setBlank(null);
      if (status.kind === 'wrong') setStatus({ kind: 'ready' });
    },
    returnKeyType: 'go' as const,
    submitBehavior: 'submit' as const,
    onSubmitEditing: () => void submit(),
    testID: 'twoFactor.code',
  };

  return (
    <AuthFrame
      saying={
        <AuthHeading
          title={mode === 'app' ? (title ?? t('twoFactor.title')) : t('twoFactor.recoveryTitle')}
          intro={mode === 'app' ? intro : recoveryIntro}
        />
      }
    >
      <>
        {status.kind === 'paused' && (
          <View style={styles.paused}>
            <AnswerInView answer={status}>
              <Notice
                tone="attention"
                mark="!"
                title={t('twoFactor.pausedTitle')}
                body={
                  pausedNote == null
                    ? t('twoFactor.pausedBody', { time: status.time })
                    : `${t('twoFactor.pausedBody', { time: status.time })} ${pausedNote}`
                }
                answer={status}
              />
            </AnswerInView>
            <Footnote
              question={t('twoFactor.notYou')}
              action={t('twoFactor.resetPassword')}
              onPress={() => {
                signInOver(false);
                router.push(`/forgot-password?from=${mode === 'app' ? 'code' : 'recovery'}`);
              }}
              role="link"
              testID="twoFactor.reset"
            />
          </View>
        )}

        {status.kind === 'failed' && (
          <AnswerInView answer={status}>
            <Notice
              tone="broken"
              mark={tokens.marks.broken.glyph}
              title={failedTitle}
              body={failedBody}
              answer={status}
            />
          </AnswerInView>
        )}

        {/* Keyed by mode, so switching never carries a typed code into the other field. */}
        <Field
          key={mode}
          label={label}
          error={error}
          errorAttempt={blank == null ? status : blankAttempt}
          refusal={status.kind === 'wrong' ? status : null}
        >
          {mode === 'app' ? (
            <CodeField {...sharedInput} accessibilityLabel={label} />
          ) : (
            <TextField
              {...sharedInput}
              accessibilityLabel={label}
              autoCapitalize="none"
              autoComplete="off"
              style={styles.figures}
            />
          )}
        </Field>

        <PrimaryButton
          label={
            status.kind === 'paused'
              ? t('twoFactor.tryAgainAt', { time: status.time })
              : mode === 'app'
                ? submitLabel
                : t('twoFactor.useThisCode')
          }
          onPress={() => void submit()}
          busy={checking}
          off={status.kind === 'paused'}
          testID="twoFactor.verify"
        />

        {!recoveryOnly && (
          <QuietButton
            label={mode === 'app' ? t('twoFactor.useRecovery') : t('twoFactor.useApp')}
            onPress={() => switchTo(mode === 'app' ? 'recovery' : 'app')}
            testID="twoFactor.switch"
          />
        )}

        <QuietButton
          label={t('twoFactor.back')}
          onPress={() => {
            signInOver(false);
            router.replace('/sign-in');
          }}
          testID="twoFactor.back"
        />

        <Text size={tokens.typeSmall.size} style={styles.secondary}>
          {t('twoFactor.lostBoth')}
        </Text>
      </>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  paused: { gap: tokens.spaceSm },
  figures: { fontVariant: ['tabular-nums'] },
  secondary: { color: tokens.colorInkSecondary },
});

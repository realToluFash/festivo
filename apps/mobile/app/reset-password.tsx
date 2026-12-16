import { ApiError, type HeldFactors } from '@soirely/api-client';
import { PASSWORD_MINIMUM_LENGTH, meetsPasswordLength } from '@soirely/domain';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';
import { useFieldRefusal } from '../src/kit/fieldRefusal.ts';
import { useTranslation } from 'react-i18next';

import { api } from '../src/api.ts';
import { nextAfterSignIn } from '../src/challenge.ts';
import { closeReset } from '../src/closeReset.ts';
import { PrimaryButton } from '../src/components/Buttons.tsx';
import { focusChecked, keysStayDown } from '../src/components/Field.tsx';
import { sayOnLanding } from '../src/components/LandingToast.tsx';
import { Pending } from '../src/components/Pending.tsx';
import { useSendingWords } from '../src/components/ReadOut.tsx';
import { SecondFactorStep } from '../src/components/SecondFactorStep.tsx';
import { codeStep, secondStep } from '../src/kit/passkeyFactors.ts';
import { ruleRefusal, signInRoute } from '../src/kit/signInRules.ts';
import { askPasskey, passkeysHere } from '../src/passkey.ts';
import { deadFrom, readFailure } from '../src/resetLink.ts';
import { FieldLine, InsideField } from '../src/steps/InsideField.tsx';
import { Heading, Plain, Says } from '../src/steps/Lines.tsx';
import { PasskeyStep } from '../src/steps/PasskeyStep.tsx';
import { NavBar, StepScreen } from '../src/steps/StepScreen.tsx';
import { tokens } from '../src/theme/tokens.ts';
import { unreachableFrom } from '../src/unreachable.ts';
import { signInOver } from '../src/steps/signInOver.ts';

type Status =
  | { kind: 'checking' }
  | { kind: 'unread'; failures: number; trying: boolean }
  | { kind: 'ready'; email: string; tapped?: boolean }
  | { kind: 'saving'; email: string }
  | { kind: 'failed'; email: string }
  | { kind: 'code'; email: string; factors: HeldFactors; codeInstead: boolean }
  | { kind: 'used'; tapped: boolean }
  | { kind: 'expired'; tapped: boolean }
  | { kind: 'invalid'; tapped: boolean };

/** "Set a new password", from the emailed link. */
export default function ResetPassword() {
  const { t } = useTranslation();
  const { token = '' } = useLocalSearchParams<{ token?: string }>();
  const [status, setStatus] = useState<Status>({ kind: 'checking' });
  const [reads, setReads] = useState(0);
  const [lengthMet, setLengthMet] = useState(false);
  const [short, setShort, shortAttempt] = useFieldRefusal(false);
  const [refusal, setRefusal, refusalAttempt] = useFieldRefusal<string | null>(null);
  const typed = useRef('');
  const sendingSaid = useSendingWords(
    status.kind === 'saving'
      ? t('recovery.saving')
      : status.kind === 'unread' && status.trying
        ? t('session.retrying')
        : undefined,
  );
  const passwordInput = useRef<TextInputInstance>(null);

  useEffect(() => {
    let live = true;

    api
      .checkResetLink(token)
      .then(async ({ email, twoFactor, factors }) => {
        // Only a read Try again started has words to wait for.
        if (reads > 0) await sendingSaid();
        if (!live) return;
        // With two-factor on the code comes first, and nothing changes until it passes.
        if (twoFactor) setStatus({ kind: 'code', email, factors, codeInstead: false });
        else setStatus({ kind: 'ready', email, tapped: reads > 0 });
      })
      .catch(async (error: unknown) => {
        const failure = readFailure(error);
        if (reads > 0 && failure !== 'unread') await sendingSaid();
        if (!live) return;

        if (failure === 'unreachable') {
          router.replace(unreachableFrom({ kind: 'reset', token }));
        } else if (failure === 'unread') {
          setStatus((was) => ({
            kind: 'unread',
            failures: was.kind === 'unread' ? was.failures + 1 : 0,
            trying: false,
          }));
        } else {
          setStatus({ kind: failure, tapped: reads > 0 });
        }
      });

    return () => {
      live = false;
    };
  }, [token, reads, sendingSaid]);

  function readAgain(): void {
    if (status.kind !== 'unread' || status.trying) return;
    setStatus({ ...status, trying: true });
    setReads((count) => count + 1);
  }

  async function submit(): Promise<void> {
    if (status.kind !== 'ready' && status.kind !== 'failed') return;
    // The rule is stated before submit, so a short password is never sent: the line under the field turns.
    if (!meetsPasswordLength(typed.current)) {
      setShort(true);
      focusChecked(passwordInput);
      return;
    }

    const email = status.email;
    keysStayDown();
    setStatus({ kind: 'saving', email });

    try {
      const next = await nextAfterSignIn(await api.resetPassword(token, typed.current));
      await sendingSaid();
      sayOnLanding('recovery.changed');
      router.replace(next);
    } catch (error) {
      const dead = deadFrom(error);
      const refusal = error instanceof ApiError ? ruleRefusal(error.problem) : null;

      if (refusal != null || dead != null) await sendingSaid();
      // The password is set, but signs in only where a password sign-in would (sc-69).
      if (refusal != null) {
        signInOver(false);
        router.replace(signInRoute(refusal, false));
      } else if (dead != null) {
        setStatus({ kind: dead, tapped: true });
      } else if (error instanceof ApiError && error.is('validation_failed')) {
        const violation = error.problem.violations?.find((v) => v.propertyPath === 'password');
        setRefusal(
          violation?.code === 'password_breached'
            ? t('register.breached')
            : (violation?.message ?? null),
        );
        setStatus({ kind: 'ready', email });
      } else {
        setStatus({ kind: 'failed', email });
      }
    }
  }

  if (status.kind === 'checking') {
    return (
      <StepScreen>
        <Pending />
      </StepScreen>
    );
  }

  if (status.kind === 'unread') {
    return (
      <StepScreen
        nav={<NavBar left="close" onLeft={closeReset} testID="recovery" />}
        foot={
          <PrimaryButton
            label={t('status.retry')}
            busyLabel={t('session.retrying')}
            onPress={readAgain}
            busy={status.trying}
            testID="recovery.tryAgain"
          />
        }
      >
        <Heading
          title={t('recovery.failedTitle')}
          intro={t('recovery.failedBody')}
          answer={status.failures === 0 ? undefined : status.failures}
        />
      </StepScreen>
    );
  }

  if (status.kind === 'used' || status.kind === 'expired' || status.kind === 'invalid') {
    return (
      <StepScreen
        nav={<NavBar left="close" onLeft={closeReset} testID="recovery" />}
        foot={
          <PrimaryButton
            label={t('recovery.sendNew')}
            onPress={() => {
              signInOver(false);
              router.replace('/forgot-password?from=link');
            }}
            testID="recovery.sendNew"
          />
        }
      >
        <Heading
          title={t(`recovery.${status.kind}Title`)}
          intro={t(`recovery.${status.kind}Body`)}
          answer={status.tapped ? status : undefined}
        />
      </StepScreen>
    );
  }

  if (status.kind === 'code') {
    const { email, factors } = status;

    if (secondStep(factors, passkeysHere()) === 'passkey' && !status.codeInstead)
      return (
        <PasskeyStep
          title={t('waysCard.proveTitle')}
          intro={t('passkey.resetLead', { email })}
          failedTitle={t('recovery.failedTitle')}
          failedBody={t('recovery.failedBody')}
          onUse={async () => {
            try {
              const answer = await askPasskey(await api.resetPasskeyOptions(token));
              if (answer == null) return 'closed';
              await api.passResetCode(token, { passkey: answer });
            } catch (error) {
              const dead = deadFrom(error);
              if (dead == null) return { refusal: error };
              setStatus({ kind: dead, tapped: true });
              return 'passed';
            }
            setStatus({ kind: 'ready', email, tapped: true });
            return 'passed';
          }}
          onCodeInstead={() => setStatus({ ...status, codeInstead: true })}
          onExpired={() => setStatus({ kind: 'expired', tapped: false })}
          onBack={closeReset}
        />
      );

    return (
      <SecondFactorStep
        recoveryOnly={codeStep(factors) === 'recovery'}
        intro={t('recovery.codeIntro', { email })}
        recoveryIntro={
          codeStep(factors) === 'recovery'
            ? t('passkey.recoveryLead')
            : t('recovery.codeRecoveryIntro')
        }
        submitLabel={t('recovery.continueToPassword')}
        pausedNote={t('recovery.nothingChanged')}
        failedTitle={t('recovery.failedTitle')}
        failedBody={t('recovery.failedBody')}
        onVerify={async (factor) => {
          try {
            await api.passResetCode(token, factor);
          } catch (error) {
            const dead = deadFrom(error);
            if (dead == null) throw error;
            setStatus({ kind: dead, tapped: true });
            return;
          }
          setStatus({ kind: 'ready', email, tapped: true });
        }}
        onExpired={() => setStatus({ kind: 'expired', tapped: false })}
      />
    );
  }

  const saving = status.kind === 'saving';
  const rule = t('register.ruleLength', { count: PASSWORD_MINIMUM_LENGTH });

  return (
    <StepScreen
      nav={<NavBar left="close" onLeft={closeReset} testID="recovery" />}
      foot={
        <PrimaryButton
          label={t('recovery.save')}
          busyLabel={t('recovery.saving')}
          onPress={() => void submit()}
          busy={saving}
          testID="recovery.save"
        />
      }
    >
      <Heading
        title={t('recovery.newTitle')}
        intro={t('recovery.newFor', { email: status.email })}
        answer={status.kind === 'ready' && status.tapped === true ? status : undefined}
      />
      {status.kind === 'failed' && <Says words={t('recovery.failedLine')} />}
      <View style={styles.first}>
        <InsideField
          ref={passwordInput}
          label={t('recovery.newPassword')}
          onChangeText={(text) => {
            typed.current = text;
            setLengthMet(meetsPasswordLength(text));
            setShort(false);
            setRefusal(null);
          }}
          password
          state={short || refusal != null ? 'blank' : 'plain'}
          line={refusal ?? rule}
          submitting={saving}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          submitBehavior="submit"
          onSubmitEditing={() => void submit()}
          autoFocus
          testID="recovery.password"
        />
        {refusal != null ? (
          <Says words={refusal} attempt={refusalAttempt} />
        ) : (
          <FieldLine
            words={rule}
            attempt={shortAttempt}
            tone={lengthMet ? 'met' : short ? 'wrong' : 'unmet'}
          />
        )}
      </View>
      <Plain top={tokens.spaceXl}>{t('recovery.signsOut')}</Plain>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: tokens.space3xl },
});

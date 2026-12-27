import { maskedPhone } from '@soirely/domain';
import { type Href, Redirect, router, useNavigation } from 'expo-router';
import { type SecondFactor } from '@soirely/api-client';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import {
  carryOnAfter,
  challengeCarryOn,
  heldChallenge,
  nextAfterSignIn,
  resumeAfterCode,
} from '../challenge.ts';
import { codeStep, type SecondStep, secondStep } from '../kit/passkeyFactors.ts';
import { askPasskey, passkeysHere } from '../passkey.ts';
import { codePassed } from '../providerSignIn.ts';
import { backToSignIn } from './backToSignIn.ts';
import { leaveTimedOutSignIn } from './leaveTimedOutSignIn.ts';
import { PasskeyStep } from './PasskeyStep.tsx';
import { TwoFactorStep } from './TwoFactorStep.tsx';

/** "Enter your code", or with `recovery`, "Enter a recovery code": the second half of a sign-in, reached only with a challenge held. */
export function SignInSecondFactor({ recovery = false }: { recovery?: boolean }) {
  const { t } = useTranslation();
  // Kept for this visit: following the account's language draws this again after the challenge is dropped.
  const [challenge] = useState(heldChallenge);
  const carryOn = challengeCarryOn();
  const here = useRef<(() => void) | null>(null);
  const navigation = useNavigation();
  const under = useRef<string | null>(null);
  // Not while drawing: the stack does not list this screen until its first draw is committed (sc-209382).
  useEffect(() => {
    const routes = navigation.getState()?.routes ?? [];
    const below = routes[routes.findIndex(({ name }) => name === 'sign-in-code') - 1];
    if (below != null) under.current = below.key;
  }, [navigation]);
  const [step, setStep] = useState<SecondStep>(() =>
    recovery || challenge == null ? 'recovery' : secondStep(challenge.factors, passkeysHere()),
  );

  if (challenge == null) return <Redirect href="/sign-in" />;

  async function verify(factor: SecondFactor): Promise<Href> {
    if (challenge == null) throw new Error('no challenge held');
    const signedIn = codePassed(await api.verifyTwoFactor(challenge.challenge, factor));
    const resumed = await resumeAfterCode(signedIn.account);
    if (resumed != null) {
      here.current = resumed;
      return '/';
    }
    const next = await nextAfterSignIn(signedIn);
    const after = carryOnAfter(signedIn, next);
    if (carryOn != null && after.kind === 'here') here.current = () => void carryOn(after.account);
    return next;
  }

  function passed(next: Href): void {
    // Back to the door code under the code screens, signed in there (sc-94849).
    if (here.current != null) {
      const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };
      const door = routes.findIndex(({ key }) => key === under.current);
      if (door !== -1) {
        // Counted now: Back, or a way to another code screen, still works while the code is being checked.
        if (index > door) router.dismiss(index - door);
        here.current();
        return;
      }
    }
    // Enter a recovery code sits on Enter your code, and neither is left under the account.
    if (recovery && router.canDismiss()) router.dismiss();
    router.replace(next);
  }

  if (step === 'passkey')
    return (
      <PasskeyStep
        title={t('passkey.waitTitle')}
        intro={
          challenge.email === '' && challenge.phone != null
            ? t('passkey.signInLead', { email: maskedPhone(challenge.phone) })
            : t('passkey.signInLead', { email: challenge.email })
        }
        failedTitle={t('signIn.failedTitle')}
        failedBody={t('signIn.failedBody')}
        onUse={async () => {
          try {
            const answer = await askPasskey(await api.signInPasskeyOptions(challenge.challenge));
            if (answer == null) return 'closed';
            passed(await verify({ passkey: answer }));

            return 'passed';
          } catch (refusal) {
            return { refusal };
          }
        }}
        onCodeInstead={() => setStep(codeStep(challenge.factors))}
        onExpired={leaveTimedOutSignIn}
        onBack={backToSignIn}
      />
    );

  const recoveryHere = step === 'recovery';
  const appHeld = challenge.factors.app || !challenge.factors.passkeys;

  return (
    <TwoFactorStep
      key={step}
      mode={recoveryHere ? 'recovery' : 'app'}
      intro={
        recoveryHere
          ? appHeld
            ? t('twoFactor.recoveryIntro')
            : t('passkey.recoveryLead')
          : challenge.email === '' && challenge.phone != null
            ? t('twoFactor.introNumber', { number: maskedPhone(challenge.phone) })
            : t('twoFactor.intro', { email: challenge.email })
      }
      failedTitle={t('signIn.failedTitle')}
      failedBody={t('signIn.failedBody')}
      onVerify={verify}
      onPassed={passed}
      onExpired={leaveTimedOutSignIn}
      onOtherWay={
        recovery
          ? () => router.back()
          : recoveryHere
            ? appHeld
              ? () => setStep('app')
              : undefined
            : () => router.push('/sign-in-recovery')
      }
      onLostBoth={() => router.push('/lost-two-factor')}
      onBack={recovery ? () => router.back() : backToSignIn}
    />
  );
}

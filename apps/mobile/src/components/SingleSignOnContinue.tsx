import { type Account, ProviderCancelled } from '@soirely/api-client';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { carryOnAfter, nextAfterSignIn } from '../challenge.ts';
import { signInThroughSingleSignOn } from '../ssoSignIn.ts';
import { signInOver } from '../steps/signInOver.ts';
import { PrimaryButton } from './Buttons.tsx';

/** Required sign-on's way on from a door code (sc-610): signed in, the screen carries on as the account, as its Google-or-Apple-only refusal does. */
export function SingleSignOnContinue({
  email,
  provider,
  onSignedIn,
}: {
  email: string;
  provider: string;
  onSignedIn: (account: Account) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  async function leave(): Promise<void> {
    setBusy(true);

    try {
      const outcome = await signInThroughSingleSignOn(email);
      const next = await nextAfterSignIn(outcome, { carryOn: onSignedIn });
      const after = carryOnAfter(outcome, next);
      if (after.kind === 'here') await onSignedIn(after.account);
      else router.push(after.to);
    } catch (error) {
      if (!(error instanceof ProviderCancelled)) {
        signInOver(true);
        router.push({ pathname: '/sign-in', params: { ssoFailed: '1' } });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <PrimaryButton
      label={t('signIn.ssoContinue', { provider })}
      busy={busy}
      onPress={() => void leave()}
      testID="signIn.sso.continue"
    />
  );
}

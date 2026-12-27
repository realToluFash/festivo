import { router } from 'expo-router';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

import { SignupClosedContent } from '../src/components/SignupClosedContent.tsx';
import { InSheet, NavBar, SheetsScrollView, useStepsInSheet } from '../src/steps/StepScreen.tsx';
import { signInOver } from '../src/steps/signInOver.ts';

const SUPPORT = 'support@soirely.com';

export default function SignupClosed() {
  const { t } = useTranslation();
  const sheet = useStepsInSheet() && router.canGoBack();

  return (
    <InSheet value={sheet}>
      <SheetsScrollView on={sheet} />
      <SignupClosedContent
        t={t}
        address={SUPPORT}
        nav={
          <NavBar left="close" onLeft={() => router.dismissTo('/welcome')} testID="signupClosed" />
        }
        onEmail={() => void Linking.openURL(`mailto:${SUPPORT}`).catch(() => {})}
        onSignIn={() => {
          signInOver(router.canGoBack());
          router.replace('/sign-in');
        }}
      />
    </InSheet>
  );
}

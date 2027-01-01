import { router, useLocalSearchParams } from 'expo-router';

import { AuthenticatorStep } from '../../../src/demo/AuthenticatorStep.tsx';
import { finish } from '../../../src/demo/DemoScreen.tsx';
import { SAMPLE } from '../../../src/demo/samples.ts';

export default function TwoFactor() {
  const params = useLocalSearchParams<{ email?: string }>();
  const email = params.email ?? SAMPLE.email;

  return (
    <AuthenticatorStep
      title="Enter your code"
      intro={`Open your authenticator app and enter the code for ${email}.`}
      label="Authenticator code, 6 digits"
      wrongWords="That code does not match. Codes change every 30 seconds, so use the newest one."
      onPassed={() => finish()}
      onRecovery={() => router.push({ pathname: '/demo/recovery', params: { email } })}
      onLost={() => router.push({ pathname: '/demo/lost', params: { email } })}
    />
  );
}

import { Platform, StyleSheet, View } from 'react-native';

import { PrimaryButton, QuietButton } from '../components/Buttons.tsx';
import { OneHeight } from '../components/OneHeight.tsx';
import { ProviderButton } from '../components/ProviderSignIn.tsx';
import { tokens } from '../theme/tokens.ts';
import { BoldAppleButton } from './boldText/BoldAppleButton.tsx';
import { useBoldTextSwitch } from './boldText/boldTextStore.ts';

/** Email leads; Apple then Google on iPhone and Google then Apple on Android, each as large as email; Create an account under them. */
export function Choices({
  onEmail,
  onApple,
  onGoogle,
  onCreate,
  onJoinCode,
  busy = false,
}: {
  onEmail: () => void;
  onApple: () => void;
  onGoogle: () => void;
  onCreate: () => void;
  /** The door code's way in, under Create an account (sc-31774). */
  onJoinCode?: () => void;
  /** A provider's answer is awaited: both provider buttons fade with their words kept, as the app's do (sc-22601). */
  busy?: boolean;
}) {
  const bold = useBoldTextSwitch();
  const apple =
    bold && Platform.OS === 'ios' ? (
      <BoldAppleButton
        key="apple"
        label="Continue with Apple"
        onPress={onApple}
        testID="demo.apple"
      />
    ) : (
      <ProviderButton
        key="apple"
        provider="apple"
        label="Continue with Apple"
        onPress={onApple}
        busy={busy}
        testID="demo.apple"
      />
    );
  const google = (
    <ProviderButton
      key="google"
      provider="google"
      label="Continue with Google"
      onPress={onGoogle}
      busy={busy}
      testID="demo.google"
    />
  );

  return (
    <View style={styles.choices}>
      <OneHeight style={styles.buttons}>
        <PrimaryButton label="Sign in with email" onPress={onEmail} testID="demo.email" />
        {Platform.OS === 'android' ? [google, apple] : [apple, google]}
      </OneHeight>
      <QuietButton label="Create an account" onPress={onCreate} testID="demo.create" />
      {onJoinCode != null && (
        <QuietButton label="Enter a door code" onPress={onJoinCode} testID="demo.joinCode" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { gap: tokens.spaceSm },
  buttons: { gap: tokens.spaceLg },
});

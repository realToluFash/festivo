import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type ViewInstance } from 'react-native';

import { Text } from '../../src/components/Text.tsx';
import { OnBrand, useLineSize, WelcomeBrand } from '../../src/components/Welcome.tsx';
import { withBoldText } from '../../src/demo/boldText/BoldTextSwitch.tsx';
import { Choices } from '../../src/demo/Choices.tsx';
import { GoogleChooser } from '../../src/demo/googleChooser/GoogleChooser.tsx';
import {
  ADDED,
  ANSWER_MS,
  GOOGLE_FAILED,
  accountsOn,
  afterChosen,
  googleStateOf,
} from '../../src/demo/googleChooser/googleChooser.ts';
import { DemoLanguageChoice } from '../../src/demo/language/LanguageSheet.tsx';
import { LegalLinks } from '../../src/demo/LegalLinks.tsx';
import { SAMPLE } from '../../src/demo/samples.ts';
import { CLOSED_PATH } from '../../src/demo/signUpClosed.ts';
import { coverLine, WelcomeFrame } from '../../src/demo/Welcome.tsx';
import { tokens } from '../../src/theme/tokens.ts';

const NOTICES = {
  signedOut: ['You were signed out', 'Sign in again to carry on.'],
  byRule: [
    'Signed out by Ire Events’s rule',
    'Ire Events signs people out after 30 days without use. Sign in again to carry on.',
  ],
} as const;

/** Sign in opens over welcome, so the iPad draws it as the sheet sc-29076 settled rather than full screen. */
const SIGN_IN = {
  email: '/demo/sign-in',
  timedOut: `/demo/sign-in?timedOut=1&email=${SAMPLE.email}`,
} as const;

function Welcome() {
  const { notice, signIn, state, google, open, signUp } = useLocalSearchParams<{
    notice?: keyof typeof NOTICES;
    signIn?: keyof typeof SIGN_IN;
    state?: string;
    google?: string;
    open?: string;
    signUp?: string;
  }>();
  // Sign-up closed (sc-202137): Create an account says so at once, and so does Google or Apple with no account behind it.
  const closed = signUp === 'closed';
  // Android opens Google's chooser over the app; iOS keeps the browser (sc-554). A board names the device's state.
  const device = googleStateOf(google) ?? (Platform.OS === 'android' ? 'chooser' : null);
  const [chooser, setChooser] = useState(open === '1' && device != null && device !== 'noPlay');
  const [added, setAdded] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [failed, setFailed] = useState(false);
  const opener = useRef<ViewInstance>(null);
  const said = failed ? GOOGLE_FAILED : notice != null ? NOTICES[notice] : undefined;
  const line = useLineSize();
  const accounts = added ? [ADDED] : device == null ? [] : accountsOn(device);

  useEffect(() => {
    if (!answering || device == null) return undefined;
    const timer = setTimeout(() => {
      setAnswering(false);
      const next = afterChosen(device);
      if (next == null) setFailed(true);
      else router.push(next);
    }, ANSWER_MS);

    return () => clearTimeout(timer);
  }, [answering, device]);

  function onGoogle(): void {
    if (closed) {
      router.push(CLOSED_PATH);
      return;
    }
    if (device == null) {
      router.push('/demo/organisation?via=google');
      return;
    }
    // Without Google Play services the chooser can never open, so welcome says so and keeps the button.
    if (device === 'noPlay') {
      setFailed(true);
      return;
    }
    setFailed(false);
    setChooser(true);
  }

  function choose(): void {
    setChooser(false);
    setAnswering(true);
  }

  useEffect(() => {
    if (signIn != null && signIn in SIGN_IN) router.push(SIGN_IN[signIn]);
  }, [signIn]);

  const renderWithTrigger = (trigger: ReactNode) => (
    <WelcomeFrame
      cover
      top={trigger}
      brand={
        <>
          <WelcomeBrand />
          {said != null ? (
            <OnBrand title={said[0]} body={said[1]} size={line} />
          ) : (
            <Text
              weight="bold"
              size={line}
              maxFontSizeMultiplier={1.25}
              style={[styles.onCover, coverLine(line)]}
            >
              {'Plan the event.\nRun the day.'}
            </Text>
          )}
        </>
      }
      choices={
        <View ref={opener}>
          <Choices
            onEmail={() => router.push('/demo/sign-in')}
            onApple={() => router.push(closed ? CLOSED_PATH : '/demo/apple')}
            onGoogle={onGoogle}
            onCreate={() => router.push(closed ? CLOSED_PATH : '/demo/create')}
            onJoinCode={() => router.push('/demo/redeem?state=enter')}
            busy={answering}
          />
          {/* Under the last button: Google and Apple make an account from here too (sc-29938). */}
          <LegalLinks />
          <GoogleChooser
            open={chooser}
            accounts={accounts}
            opener={opener}
            onChoose={choose}
            onAdd={() => (accounts.length === 0 ? setAdded(true) : choose())}
            onClose={() => setChooser(false)}
          />
        </View>
      }
    />
  );

  return <DemoLanguageChoice state={state} renderWithTrigger={renderWithTrigger} />;
}

export default withBoldText(Welcome, 'left');

const styles = StyleSheet.create({
  onCover: { color: tokens.colorInkOnDark },
});

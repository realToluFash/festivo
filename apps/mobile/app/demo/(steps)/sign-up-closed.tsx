import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { PrimaryButton, QuietButton } from '../../../src/components/Buttons.tsx';
import { useReadOut } from '../../../src/components/ReadOut.tsx';
import { Text } from '../../../src/components/Text.tsx';
import { DemoScreen, goBack, NavBar } from '../../../src/demo/DemoScreen.tsx';
import {
  CLOSED_WORDS,
  type ClosedLink,
  closedLang,
  closedLinkNote,
} from '../../../src/demo/signUpClosed.ts';
import { currentLocale } from '../../../src/i18n/index.ts';
import { DemoOnly, Heading } from '../../../src/steps/Lines.tsx';
import { tokens } from '../../../src/theme/tokens.ts';

/** Sign-up closed: why, Pricing, an address for questions and Sign in. It asks for nothing. */
export default function SignUpClosed() {
  const { lang } = useLocalSearchParams<{ lang?: string }>();
  const w = CLOSED_WORDS[closedLang(lang, currentLocale())];
  const [opened, setOpened] = useState<ClosedLink | null>(null);
  const note = opened == null ? null : closedLinkNote(opened, Platform.OS);

  useReadOut(note);

  return (
    <DemoScreen
      nav={<NavBar left="close" onLeft={goBack} />}
      foot={
        <>
          <PrimaryButton
            label={w.pricing}
            onPress={() => setOpened('pricing')}
            testID="demo.closed.pricing"
          />
          <QuietButton
            label={w.signIn}
            onPress={() => router.replace('/demo/sign-in')}
            testID="demo.closed.signIn"
          />
        </>
      }
    >
      <Heading title={w.title} intro={w.body} />
      <Pressable
        onPress={() => setOpened('email')}
        style={({ pressed }) => [styles.email, pressed && styles.pressed]}
        accessibilityRole="link"
        testID="demo.closed.email"
      >
        <Text size={16} weight="medium" style={styles.link}>
          {w.questions}
        </Text>
      </Pressable>
      {note != null && (
        <DemoOnly title="Demo: what that opens">
          <Text size={tokens.typeBodyPhone.size} style={styles.ink}>
            {note}
          </Text>
        </DemoOnly>
      )}
    </DemoScreen>
  );
}

const styles = StyleSheet.create({
  email: { marginTop: tokens.spaceLg, minHeight: tokens.sizeHit, justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  link: { color: tokens.colorAccentText, lineHeight: 23 },
  ink: { color: tokens.colorInk },
});

import { type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { TFunction } from 'i18next';

import { Heading } from '../steps/Lines.tsx';
import { StepScreen } from '../steps/StepScreen.tsx';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton } from './Buttons.tsx';
import { Text } from './Text.tsx';

export function SignupClosedContent({
  t,
  address,
  nav,
  onEmail,
  onSignIn,
  children,
  testID = 'signupClosed',
}: {
  t: TFunction;
  address: string;
  nav: ReactNode;
  onEmail: () => void;
  onSignIn: () => void;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <StepScreen
      nav={nav}
      foot={
        <PrimaryButton label={t('signIn.title')} onPress={onSignIn} testID={`${testID}.signIn`} />
      }
    >
      <Heading title={t('signupClosed.title')} intro={t('signupClosed.body')} />
      <Pressable
        onPress={onEmail}
        style={({ pressed }) => [styles.email, pressed && styles.pressed]}
        accessibilityRole="link"
        testID={`${testID}.email`}
      >
        <Text size={16} weight="medium" style={styles.link}>
          {t('signupClosed.support', { address })}
        </Text>
      </Pressable>
      {children}
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  email: { marginTop: tokens.spaceLg, minHeight: tokens.sizeHit, justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  link: { color: tokens.colorAccentText, lineHeight: 23 },
});

import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import { AuthFrame, AuthHeading } from './AuthFrame.tsx';
import { PrimaryButton } from './Buttons.tsx';
import { type DrawnStep, StepLink } from './DeleteAccount.tsx';
import { Line } from './Summary.tsx';

/** What stays once the session has gone with the account. */
export function DeleteEnd({
  step,
  to,
}: {
  step: Pick<DrawnStep<string>, 'at' | 'title' | 'lines' | 'link'>;
  to: Href;
}) {
  const { t } = useTranslation();

  return (
    <AuthFrame>
      <AuthHeading title={step.title} intro={step.lines[0]} introLive answer={step.at} />
      <View style={styles.lines}>
        {step.lines.slice(1).map((line) => (
          <Line key={line} quiet={false} text={line} size={17} />
        ))}
        <StepLink link={step.link} />
      </View>
      <PrimaryButton
        label={t('deleteAccount.welcome')}
        onPress={() => router.replace(to)}
        testID="delete.welcome"
      />
    </AuthFrame>
  );
}

const styles = StyleSheet.create({ lines: { gap: tokens.spaceMd } });

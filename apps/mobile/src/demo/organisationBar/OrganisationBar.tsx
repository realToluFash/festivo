import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { DestructiveButton } from '../../components/Buttons.tsx';
import { Text } from '../../components/Text.tsx';
import { StepBar } from '../../steps/StepScreen.tsx';
import { tokens } from '../../theme/tokens.ts';
import { closeFlow } from '../DemoScreen.tsx';
import { barStep } from './organisationBarRules.ts';

/** The organisation step's bar (sc-190530): the step's name where a title sits, Sign out as an outlined button at the right, and the progress under both. */
export function OrganisationBar({
  short = false,
  onSignOut = () => closeFlow('/demo/welcome'),
}: {
  short?: boolean;
  onSignOut?: () => void;
}) {
  const { t } = useTranslation();
  const [step, steps] = barStep(short);

  return (
    <View style={styles.bar}>
      <View style={styles.row}>
        <Text
          size={tokens.typeRowTitle.size}
          weight="semibold"
          style={styles.title}
          testID="demo.organisationBar.title"
        >
          {t('steps.organisationTitle')}
        </Text>
        <DestructiveButton
          label={t('steps.signOut')}
          stacked={false}
          onPress={onSignOut}
          testID="demo.organisationBar.signOut"
        />
      </View>
      <View style={styles.progress}>
        <StepBar step={step} steps={steps} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: tokens.spaceSm },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXs,
  },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: tokens.space6xl * 3 },
  progress: { flexDirection: 'row', marginHorizontal: -tokens.spaceLg },
});

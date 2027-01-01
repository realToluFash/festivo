import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { DestructiveButton, SecondaryButton } from '../../components/Buttons.tsx';
import { Text, TitleCap } from '../../components/Text.tsx';
import { GrownWords } from '../../components/Title.tsx';
import { atAccessibilitySizes, titleSize } from '../../layout/textSize.ts';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { useStepTitleSize } from '../../steps/Lines.tsx';
import { StepBar } from '../../steps/StepScreen.tsx';
import { tokens } from '../../theme/tokens.ts';
import { closeFlow } from '../DemoScreen.tsx';
import { barStep, nameBasis, signOutRoom } from './organisationBarRules.ts';

/** The organisation step's bar (sc-190530): the step's name where a title sits, Sign out as an outlined button at the right, and the progress under both. At the accessibility sizes Sign out takes the line under the name, and neither breaks a word. */
export function OrganisationBar({
  short = false,
  onSignOut = () => closeFlow('/demo/welcome'),
}: {
  short?: boolean;
  onSignOut?: () => void;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const heading = useStepTitleSize();
  const [room, setRoom] = useState(0);
  const [step, steps] = barStep(short);
  const name = t('steps.organisationTitle');
  const signOut = t('steps.signOut');
  const progress = (
    <View style={styles.progress}>
      <StepBar step={step} steps={steps} />
    </View>
  );

  if (atAccessibilitySizes(fontScale)) {
    return (
      <TitleCap.Provider value={titleSize(heading, fontScale)}>
        <View style={styles.bar} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
          <GrownWords
            size={tokens.typeRowTitle.size}
            weight="semibold"
            room={room}
            testID="demo.organisationBar.title"
          >
            {name}
          </GrownWords>
          <SecondaryButton
            label={signOut}
            paired
            room={signOutRoom(room)}
            onPress={onSignOut}
            testID="demo.organisationBar.signOut"
          />
          {progress}
        </View>
      </TitleCap.Provider>
    );
  }

  return (
    <View style={styles.bar}>
      <View style={styles.row}>
        <Text
          size={tokens.typeRowTitle.size}
          weight="semibold"
          style={[styles.title, { flexBasis: nameBasis(fontScale) }]}
          testID="demo.organisationBar.title"
        >
          {name}
        </Text>
        <DestructiveButton
          label={signOut}
          stacked={false}
          onPress={onSignOut}
          testID="demo.organisationBar.signOut"
        />
      </View>
      {progress}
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
  title: { flexGrow: 1, flexShrink: 1 },
  progress: { flexDirection: 'row', marginHorizontal: -tokens.spaceLg },
});

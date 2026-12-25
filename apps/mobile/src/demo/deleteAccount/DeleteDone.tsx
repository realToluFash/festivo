import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AuthFrame, AuthHeading } from '../../components/AuthFrame.tsx';
import { PrimaryButton } from '../../components/Buttons.tsx';
import { Line } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import { StepLink } from './DeleteFlow.tsx';
import { W, deleteStateOf, flowOf, viewOf } from './deleteAccountModel.ts';

/** Signed out by now, so no app around it: the receipt, or what signing in again says until the account is gone (sc-206806). */
export function DeleteDoneRoute() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const drawn = deleteStateOf(state) ?? 'receipt';
  const view = viewOf(flowOf(drawn));

  return (
    <AuthFrame>
      <AuthHeading title={view.title} intro={view.lines[0]} introLive answer={drawn} />
      <View style={styles.lines}>
        {view.lines.slice(1).map((line) => (
          <Line key={line} quiet={false} text={line} size={17} />
        ))}
        <StepLink view={view} onPrivacy={() => undefined} />
      </View>
      <PrimaryButton
        label={W.welcome}
        onPress={() => router.replace('/demo/welcome')}
        testID="delete.welcome"
      />
    </AuthFrame>
  );
}

const styles = StyleSheet.create({ lines: { gap: tokens.spaceMd } });

import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TurnHoldView } from '../../modules/turn-hold/index.ts';
import { useLayout, useWindowFrame } from '../layout/useLayout.ts';

/** Keeps an Android phone from drawing a turn until the page has that side's margins. Reads the same SafeAreaProvider as the screens, so its numbers land in their commit (sc-217280). */
export function TurnHold() {
  const { kind } = useLayout();
  const { width, height } = useWindowFrame();
  const { left, right } = useSafeAreaInsets();

  if (TurnHoldView == null || kind !== 'phone') return null;

  return (
    <TurnHoldView
      page={{ landscape: width > height, left, right }}
      style={styles.hold}
      pointerEvents="none"
    />
  );
}

const styles = StyleSheet.create({
  hold: { position: 'absolute', top: 0, left: 0, width: 0, height: 0 },
});

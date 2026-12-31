import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { hiddenBehind } from './layerHooks.ts';

/** Laid out only for its children's own `onLayout`. It has no height and cuts what is outside it, which takes their controls out of Android's keyboard focus: being hidden from a screen reader does not. They are cut as one view: a control drawn a little above its row, cut by itself, would stay. That view is out of the flow: in it, a box of no height would give it none, and every height read there would be 0. */
export function Measured({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.measured}
      collapsable={false}
      removeClippedSubviews
      pointerEvents="none"
      {...hiddenBehind(true)}
    >
      <View style={styles.whole} collapsable={false}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  measured: { position: 'absolute', left: 0, right: 0, top: 0, height: 0, opacity: 0 },
  whole: { position: 'absolute', left: 0, right: 0, top: 0 },
});

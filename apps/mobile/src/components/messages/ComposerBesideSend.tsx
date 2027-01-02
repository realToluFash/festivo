import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';

const SEND_INSET = 14;
const SEND_FOOT = tokens.sizeHit + tokens.spaceMd;

export const pageBesideSend = { marginRight: tokens.sizeHit + SEND_INSET };

export function ComposerBesideSend({ children }: { children: ReactNode }) {
  return <View style={styles.send}>{children}</View>;
}

const styles = StyleSheet.create({
  // Reserve a column without taking any height from the scroll view above the keys.
  send: {
    alignSelf: 'flex-end',
    height: SEND_FOOT,
    marginTop: -SEND_FOOT,
    marginRight: SEND_INSET,
  },
});

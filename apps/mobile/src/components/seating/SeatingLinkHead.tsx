import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { breakableName } from '../../kit/nameBreaks.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

/** A heading and its link on one row while both fit whole, and the link on the row under it once they do not (sc-204943). */
export function SeatingLinkHead({ title, link }: { title: string; link?: ReactNode }) {
  return (
    <View style={styles.head}>
      <Text size={17} weight="bold" accessibilityRole="header" style={styles.title}>
        {breakableName(title)}
      </Text>
      {link}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
  },
  // Yoga starts a row's one child that both grows and shrinks from no width, and the row would never wrap.
  title: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
});

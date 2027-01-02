import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { LOOK } from '../look/look.ts';
import { Text } from './Text.tsx';

/** Controls the design does not have, dashed so nobody takes them for the product. */
export function DemoOnly({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.box}>
      <Text size={14} weight="semibold" style={styles.title}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 10,
    padding: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: LOOK.field,
    borderRadius: 18,
  },
  title: { color: LOOK.second },
});

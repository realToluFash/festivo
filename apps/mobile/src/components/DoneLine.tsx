import { StyleSheet, View } from 'react-native';

import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { Text } from './Text.tsx';

/** Done, said as it shows: the tick and its words. */
export function DoneLine({
  text,
  size = 15,
  reads = true,
}: {
  text: string;
  size?: number;
  /** False where the line's words are said by whatever comes next. */
  reads?: boolean;
}) {
  useReadOut(reads ? text : null);

  return (
    <View style={styles.done}>
      <View style={styles.doneMark}>
        <Glyph name="tick" size={17} ink={tokens.marks.done.fill} weight={2.6} />
      </View>
      <Text size={size} weight="semibold" style={[styles.grow, { lineHeight: size * 1.4 }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  done: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  doneMark: { paddingTop: 1 },
});

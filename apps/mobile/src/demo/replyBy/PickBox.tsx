import type { Ref } from 'react';
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark } from '../coverEditor/CoverEditorKit.tsx';
import { useMarkSize } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';

/** A day, a time or a choice as a box to press. With none chosen it is the same box with a hint of what goes in it. */
export function PickBox({
  ref,
  says,
  shown,
  hint,
  glyph,
  error = null,
  off = false,
  greys = off,
  onPress,
  style,
  testID,
}: {
  ref?: Ref<ViewInstance>;
  /** Its name and what is chosen, as one label. */
  says: string;
  shown: string | null;
  hint: string;
  glyph: KitGlyph;
  error?: string | null;
  off?: boolean;
  greys?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const mark = useMarkSize(18);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.box,
        error != null && styles.boxWrong,
        pressed && styles.pressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={says}
      {...(error != null && { accessibilityHint: error })}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <Wording
        size={17}
        line={1.3}
        ink={shown == null || greys ? tokens.colorInkSecondary : tokens.colorInk}
        figures
        style={styles.shown}
      >
        {shown ?? hint}
      </Wording>
      <KitMark name={glyph} size={mark} ink={tokens.colorInkSecondary} weight={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  box: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  boxWrong: { borderWidth: 2, paddingHorizontal: 11, borderColor: tokens.colorBroken },
  shown: { flex: 1, minWidth: 0 },
});

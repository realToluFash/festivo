import { StyleSheet } from 'react-native';

import type { CaptionSize } from '../../kit/seatingCaption.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';

/** The room's name and dimensions laid out unseen at their full size, so the room knows whether they fit beside its tools. */
export function SeatingCaptionSizer({
  line,
  width,
  onSize,
}: {
  line: string;
  width: number;
  onSize: (size: CaptionSize) => void;
}) {
  return (
    <Text
      size={12.5}
      weight="semibold"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.sizer, { maxWidth: width - 2 * tokens.spaceXl }]}
      onLayout={({ nativeEvent: { layout } }) =>
        onSize({ w: Math.ceil(layout.width), h: Math.ceil(layout.height) })
      }
      testID="seating.captionSizer"
    >
      {line}
    </Text>
  );
}

const styles = StyleSheet.create({
  sizer: { position: 'absolute', left: 0, top: 0, opacity: 0, pointerEvents: 'none' },
});

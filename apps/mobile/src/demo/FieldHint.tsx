import { StyleSheet, View } from 'react-native';

import { Text } from '../components/Text.tsx';

/** What an empty field asks for, on the field's own line: iOS sets its own a few points low once the text grows. */
export function FieldHint({
  size,
  ink,
  words,
  figures = false,
}: {
  /** As it is drawn, the reader's text size included. */
  size: number;
  ink: string;
  words: string;
  figures?: boolean;
}) {
  return (
    <View
      style={styles.hint}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        size={size}
        allowFontScaling={false}
        accessible={false}
        numberOfLines={1}
        style={[{ color: ink }, figures && styles.figures]}
      >
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  figures: { fontVariant: ['tabular-nums'] },
});

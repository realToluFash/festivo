import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { TYPE, useGrownLabel } from '../../components/SettingsParts.tsx';
import { Text } from '../../components/Text.tsx';
import { grownPad } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

/** `SeatingSectionActions` with `spaceXl` at each button's sides, so the pair stays inside Name's edges in every language (sc-204195). */
export function SeatingSectionButtons({
  cancelLabel,
  addLabel,
  disabled,
  onCancel,
  onAdd,
}: {
  cancelLabel: string;
  addLabel: string;
  disabled: boolean;
  onCancel: () => void;
  onAdd: () => void;
}) {
  const { fontScale } = useWindowDimensions();

  return (
    <View style={[styles.pair, fontScale > 1 && styles.pairWraps]}>
      <SectionButton
        label={cancelLabel}
        kind="secondary"
        onPress={onCancel}
        testID="seating.section.cancel"
      />
      <SectionButton
        label={addLabel}
        kind={disabled ? 'off' : 'primary'}
        onPress={onAdd}
        testID="seating.section.submit"
      />
    </View>
  );
}

const LOOK = {
  primary: { fill: tokens.colorAccent, ink: tokens.colorInkOnDark, ring: 0 },
  secondary: { fill: tokens.colorCard, ink: tokens.colorInk, ring: 1.5 },
  off: { fill: tokens.colorNeutralFill, ink: tokens.colorInkSecondary, ring: 0 },
} as const;

function SectionButton({
  label,
  kind,
  onPress,
  testID,
}: {
  label: string;
  kind: keyof typeof LOOK;
  onPress: () => void;
  testID: string;
}) {
  const { fill, ink, ring } = LOOK[kind];
  const off = kind === 'off';
  const size = TYPE.body;
  const paddingVertical = grownPad(tokens.sizeHit, size, ring);
  const grown = useGrownLabel({
    on: true,
    label,
    size,
    glyph: 0,
    beside: 0,
    chrome: 2 * (tokens.spaceXl + ring),
    pad: paddingVertical + ring,
    ring,
  });

  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      onLayout={(event) => grown.room(event.nativeEvent.layout.width)}
      style={({ pressed }) => [
        styles.button,
        { paddingVertical, backgroundColor: fill, borderWidth: ring },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={label}
      testID={testID}
    >
      {grown.measure}
      <Text
        size={size}
        weight="semibold"
        maxFontSizeMultiplier={grown.multiplier}
        accessible={false}
        style={[styles.label, { color: ink }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: tokens.spaceMd },
  pairWraps: { flexWrap: 'wrap' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.radiusPill,
    borderColor: tokens.colorBorder,
  },
  label: { textAlign: 'center' },
  pressed: { opacity: tokens.opacityPressed },
});

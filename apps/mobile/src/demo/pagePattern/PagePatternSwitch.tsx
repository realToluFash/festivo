import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { unbroken } from '../writeToGuests/writeLines.ts';
import { PROPOSED } from './pagePatternTokens.ts';
import { settingWord } from './pagePatternRules.ts';

const CONTROL = PROPOSED.typeControl;
const SMALL = tokens.typeSmall;
const TIP_TARGET = 44;
const TIP_OVER_LINE = -(TIP_TARGET - Math.ceil(SMALL.size * SMALL.lineHeight)) / 2;

export interface Consequence {
  words: string;
  /** What the mark that shows them is called. */
  opens: string;
}

const STATES = { on: settingWord(true), off: settingWord(false) };

/** The word beside the switch keeps its state from being the track's colour alone. Where both do not fit beside the label, they go under it at the right, in either state. */
export function SwitchRow({
  label,
  help,
  consequence,
  states = STATES,
  start = true,
  onChange,
  testID = 'demo.pattern.switch',
}: {
  label: string;
  help?: string;
  /** All that the switch does, where `help` is its short form. */
  consequence?: Consequence;
  states?: { on: string; off: string };
  start?: boolean;
  onChange?: (on: boolean) => void;
  testID?: string;
}) {
  const [on, setOn] = useState(start);
  const [open, setOpen] = useState(false);
  useReadOut(open && consequence != null ? consequence.words : null, { interrupts: true });
  const set = (next: boolean) => {
    setOn(next);
    onChange?.(next);
  };

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <View style={styles.labelWithHelp}>
          <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight}>
            {label}
          </Text>
          {help !== undefined && (
            <View style={styles.help}>
              <Text size={SMALL.size} muted wholeLines={SMALL.lineHeight} style={styles.shrink}>
                {help}
              </Text>
              {consequence != null && (
                <Pressable
                  onPress={() => setOpen(!open)}
                  style={({ pressed }) => [styles.tipMark, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={consequence.opens}
                  accessibilityState={{ expanded: open }}
                  testID={`${testID}.tip`}
                >
                  <Glyph
                    name="info"
                    size={tokens.sizeMark}
                    ink={open ? tokens.colorAccent : tokens.colorInkSecondary}
                  />
                </Pressable>
              )}
            </View>
          )}
        </View>
        <View style={styles.setting}>
          <View>
            <Text
              size={CONTROL.size}
              muted
              wholeLines={CONTROL.lineHeight}
              accessible={false}
              style={styles.state}
            >
              {on ? states.on : states.off}
            </Text>
            <View
              style={styles.widest}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {[states.on, states.off].map((word) => (
                <Text key={word} size={CONTROL.size} accessible={false}>
                  {word}
                </Text>
              ))}
            </View>
          </View>
          <Switch
            value={on}
            onValueChange={set}
            trackColor={{ true: tokens.colorAccent, false: tokens.colorTrack }}
            ios_backgroundColor={tokens.colorTrack}
            accessibilityLabel={label}
            accessibilityHint={consequence?.words ?? help}
            testID={testID}
          />
        </View>
      </View>
      {open && consequence != null && (
        <View style={styles.tip} testID={`${testID}.tip.words`}>
          <Text size={tokens.typeBodyPhone.size} wholeLines={1.45}>
            {unbroken(consequence.words)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  shrink: { flexShrink: 1 },
  block: { paddingVertical: tokens.spaceXs, gap: tokens.spaceXs },
  row: {
    minHeight: tokens.sizeHitPhonePrimary - 2 * tokens.spaceXs,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXs,
  },
  // No flexGrow: Yoga takes a row's only child that grows and shrinks as 0 wide, so the row would never wrap.
  labelWithHelp: { flexShrink: 1, flexBasis: 'auto' },
  help: { flexDirection: 'row', alignItems: 'center' },
  tipMark: {
    width: TIP_TARGET,
    height: TIP_TARGET,
    marginVertical: TIP_OVER_LINE,
    marginLeft: -5,
    marginRight: -13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setting: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    marginLeft: 'auto',
  },
  state: { textAlign: 'right' },
  /** Both words, unseen, so that turning the switch moves nothing. */
  widest: { height: 0, overflow: 'hidden', opacity: 0 },
  tip: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
});

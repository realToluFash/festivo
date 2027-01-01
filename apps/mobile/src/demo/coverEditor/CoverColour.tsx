import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { SWATCHES, type SwatchName } from '../coverChoice/coverChoiceRules.ts';
import { AtFirstLine, useStacked } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { WholeLine, Wording } from '../WholeLine.tsx';
import { Hair, KitMark } from './CoverEditorKit.tsx';
import { CHOICES, type Choice, FRAME_RATIO } from './coverEditorRules.ts';
import { useCoverWords } from './CoverSpeech.tsx';

const DOT = 48;
const RING = 3;
const GAP = 3;
const WIDE_LEAST = 420;

/** Default, Photo or Colour: one is always selected, and its tick says so beside the heavier word. */
export function CoverChoices({
  on,
  off,
  onPick,
}: {
  on: Choice;
  off: boolean;
  onPick: (choice: Choice) => void;
}) {
  const W = useCoverWords();
  const titles: Record<Choice, string> = {
    default: W.optionDefault,
    photo: W.photo,
    colour: W.colour,
  };

  return (
    <View style={styles.choices}>
      <Wording size={15} line={1.3} weight="semibold" heading>
        {W.useAs}
      </Wording>
      <View accessibilityRole="radiogroup" accessibilityLabel={W.useAs}>
        {CHOICES.map((choice, at) => {
          const chosen = choice === on;

          return (
            <View key={choice}>
              {at > 0 && <Hair />}
              <Pressable
                onPress={() => onPick(choice)}
                disabled={off}
                style={({ pressed }) => [styles.choice, (pressed || off) && styles.pressed]}
                accessibilityRole="radio"
                accessibilityLabel={titles[choice]}
                accessibilityState={{ checked: chosen, selected: chosen, disabled: off }}
                testID={`demo.cover.choice.${choice}`}
              >
                <View style={styles.grow}>
                  <Wording size={17} line={1.3} weight={chosen ? 'semibold' : 'regular'}>
                    {titles[choice]}
                  </Wording>
                </View>
                {chosen && <KitMark name="tick" size={20} ink={tokens.colorAccent} weight={2.4} />}
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** The six named colours: three to a row on a phone and six on an iPad. At the accessibility sizes each has a row of its own, so its name stays whole. */
export function SwatchPicker({
  on,
  off,
  onPick,
}: {
  on: SwatchName | null;
  off: boolean;
  onPick: (swatch: SwatchName) => void;
}) {
  const W = useCoverWords();
  const stacked = useStacked();
  const [across, setAcross] = useState(0);
  const tile = stacked ? styles.line : across >= WIDE_LEAST ? styles.sixth : styles.third;

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={W.colour}
      onLayout={(event) => setAcross(event.nativeEvent.layout.width)}
      style={[styles.swatches, !stacked && styles.grid]}
    >
      {SWATCHES.map(({ name, hex }) => {
        const chosen = name === on;

        return (
          <Pressable
            key={name}
            onPress={() => onPick(name)}
            disabled={off}
            style={({ pressed }) => [tile, (pressed || off) && styles.pressed]}
            accessibilityRole="radio"
            accessibilityLabel={W[name]}
            accessibilityState={{ checked: chosen, selected: chosen, disabled: off }}
            testID={`demo.cover.pick.${name}`}
          >
            <View style={[styles.ring, chosen && styles.ringOn]}>
              <View style={[styles.dot, { backgroundColor: hex }]}>
                {chosen && (
                  <KitMark name="tick" size={22} ink={tokens.colorInkOnDark} weight={2.6} />
                )}
              </View>
            </View>
            <WholeLine
              size={stacked ? 17 : 13}
              weight={chosen ? 'semibold' : 'regular'}
              ink={chosen ? tokens.colorInk : tokens.colorInkSecondary}
              centred={!stacked}
              accessible={false}
              style={stacked ? styles.grow : styles.name}
            >
              {W[name]}
            </WholeLine>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Where the colour will stand, before one is chosen. */
export function NoColourYet({
  across,
  radius = 18,
}: {
  across: number;
  radius?: number | undefined;
}) {
  const W = useCoverWords();

  return (
    <View
      style={[
        styles.none,
        { width: across, minHeight: across * FRAME_RATIO, borderRadius: radius },
      ]}
      testID="demo.coverEditor.part.noColour"
    >
      <Wording size={15} line={1.4} ink={tokens.colorInkSecondary}>
        {W.noColour}
      </Wording>
    </View>
  );
}

/** What the choice still needs, or what saving it takes away. `refused` once Create event was pressed without it. */
export function InfoLine({
  refused = false,
  testID,
  children,
}: {
  refused?: boolean;
  testID: string;
  children: string;
}) {
  const ink = refused ? tokens.colorBrokenText : tokens.colorInkSecondary;

  return (
    <View style={styles.info} accessibilityRole={refused ? 'alert' : undefined} testID={testID}>
      <AtFirstLine on words={15} line={1.4} mark={18}>
        <KitMark name={refused ? 'warn' : 'info'} size={18} ink={ink} />
      </AtFirstLine>
      <View style={styles.grow}>
        <Wording size={15} line={1.4} weight={refused ? 'semibold' : 'regular'} ink={ink}>
          {children}
        </Wording>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  choices: { paddingTop: 8 },
  choice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  swatches: { paddingVertical: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  third: { width: '33.33%', alignItems: 'center', gap: 4 },
  sixth: { width: '16.66%', alignItems: 'center', gap: 4 },
  line: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { alignSelf: 'stretch', paddingHorizontal: 2 },
  ring: {
    flexShrink: 0,
    padding: GAP,
    borderWidth: RING,
    borderColor: 'transparent',
    borderRadius: DOT / 2 + GAP + RING,
  },
  ringOn: { borderColor: tokens.colorInk },
  dot: {
    width: DOT,
    height: DOT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: DOT / 2,
  },
  none: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorInset,
  },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 10 },
});

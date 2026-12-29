import type { GuestAnswer } from '@soirely/api-client';
import { REPLY_KEY } from '@soirely/domain';
import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { AlertLine } from '../../components/AlertLine.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { ReplyMark as HeldMark } from '../../components/ReplyMark.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { ReplyMark } from '../guestList/GuestListParts.tsx';
import {
  AtFirstLine,
  Mark,
  Words,
  useMarkSize,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { FORM_SIDE } from './GuestPageLayer.tsx';
import { useSpeech } from './GuestPageSpeech.tsx';
import { heldPlaceLine } from './guestPageWords.ts';
import type { PlaceAnswer } from './recordRules.ts';
import type { PlaceWords, Summary } from './recordWords.ts';

/** Past this the line under the bar would leave the form no room to be answered in. */
const COMERS_MOST = 2;

export function Legend({ text }: { text: string }) {
  return (
    <Text size={15} weight="bold" accessibilityRole="header">
      {text}
    </Text>
  );
}

/** What a question still needs. Its first choice says it too, as focus comes there. */
export function Wrong({ words }: { words: string }) {
  const mark = useMarkSize(15);

  return (
    <View style={styles.wrong} accessibilityRole="alert" testID="demo.guestPage.record.wrong">
      <AtFirstLine on words={15} mark={mark}>
        <Mark name="warn" size={mark} ink={tokens.colorBrokenText} weight={2.4} />
      </AtFirstLine>
      <Words
        size={15}
        weight="semibold"
        ink={tokens.colorBrokenText}
        accessible
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

/** Who a Save would record as coming, kept under the bar while the form moves. */
export function Comers({ summary }: { summary: Summary }) {
  const mark = useMarkSize(18);
  const capped = { maxFontSizeMultiplier: COMERS_MOST };
  const words = 15 * Math.min(1, COMERS_MOST / useTextScale());

  return (
    <View
      style={styles.comers}
      accessible
      accessibilityLabel={summary.said}
      testID="demo.guestPage.record.comers"
    >
      <AtFirstLine on words={words} mark={mark}>
        {summary.held ? (
          <HeldMark kind="held" side={mark} />
        ) : (
          <ReplyMark standing="coming" size={18} />
        )}
      </AtFirstLine>
      <View style={styles.comersWords}>
        <Words size={15} weight="bold" figures {...capped}>
          {summary.line}
        </Words>
        {summary.waiting != null && (
          <Words size={13} weight="semibold" ink={tokens.colorInkSecondary} {...capped}>
            {summary.waiting}
          </Words>
        )}
      </View>
    </View>
  );
}

export function AnswerRow({
  ref,
  answer,
  on,
  wrong,
  onPress,
}: {
  ref?: Ref<ViewInstance>;
  answer: GuestAnswer;
  on: boolean;
  wrong?: string | undefined;
  onPress: () => void;
}) {
  const { t } = useSpeech();
  const word = t(REPLY_KEY[answer]);

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.answer, on && styles.lit, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={word}
      accessibilityHint={wrong}
      testID={`demo.guestPage.record.${answer}`}
    >
      <ReplyMark standing={answer} size={24} />
      <Text
        size={17}
        weight="semibold"
        accessible={false}
        style={[styles.grow, on && styles.accent]}
      >
        {word}
      </Text>
      <RadioMark on={on} />
    </Pressable>
  );
}

const CHOICES: readonly PlaceAnswer[] = ['coming', 'notComing'];

/** A place's own question. `shown` is what a press brings into sight: the question down to both its choices. */
export function Place({
  shown,
  first,
  words,
  held,
  answer,
  wrong,
  onChoose,
  testID,
}: {
  shown: Ref<ViewInstance>;
  first: Ref<ViewInstance>;
  words: PlaceWords;
  held: boolean;
  answer: PlaceAnswer | null;
  wrong: boolean;
  onChoose: (answer: PlaceAnswer) => void;
  testID: string;
}) {
  const { t } = useSpeech();

  return (
    <View collapsable={false} style={styles.place} testID={testID}>
      <View ref={shown} style={styles.placeIn} accessibilityRole="radiogroup">
        <View accessible accessibilityRole="header" accessibilityLabel={words.said}>
          {words.legend != null && (
            <Words size={17} weight="semibold">
              {words.legend}
            </Words>
          )}
          <Words
            size={words.legend == null ? 17 : 16}
            weight={words.legend == null ? 'semibold' : 'medium'}
          >
            {words.ask}
          </Words>
        </View>
        {held && (
          <Words size={13} line={1.4} ink={tokens.colorInkSecondary} accessible>
            {heldPlaceLine(t)}
          </Words>
        )}
        {wrong && <Wrong words={words.needed} />}
        <View style={styles.chips}>
          {CHOICES.map((one, at) => {
            const on = answer === one;
            const word = t(REPLY_KEY[one]);

            return (
              <Chip
                key={one}
                {...(at === 0 && { ref: first })}
                on={on}
                word={word}
                said={`${words.said} ${word}`}
                hint={at === 0 && wrong ? words.needed : undefined}
                mark={<ReplyMark standing={one} size={18} />}
                onPress={() => onChoose(one)}
                testID={`${testID}.${one}`}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

function Chip({
  ref,
  on,
  word,
  said = word,
  hint,
  edged = false,
  mark,
  onPress,
  testID,
}: {
  ref?: Ref<ViewInstance>;
  on: boolean;
  word: string;
  said?: string;
  hint?: string | undefined;
  edged?: boolean;
  mark: ReactNode;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        on && styles.chipOn,
        edged && styles.edged,
        pressed && styles.pressed,
      ]}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={said}
      accessibilityHint={hint}
      testID={testID}
    >
      {mark}
      <Text
        size={15}
        weight="semibold"
        accessible={false}
        style={[styles.shrink, on && styles.accent]}
      >
        {word}
      </Text>
    </Pressable>
  );
}

export function HowChips<How extends string>({
  legend,
  choices,
  value,
  wrong,
  edged = false,
  whole,
  first,
  onChoose,
  testID,
}: {
  legend: string;
  choices: readonly (readonly [How, string])[];
  value: How | null;
  wrong: string | null;
  /** As the app's own forms mark it, its chips edged in red. */
  edged?: boolean;
  whole: Ref<ViewInstance>;
  first: Ref<ViewInstance>;
  onChoose: (how: How) => void;
  testID: string;
}) {
  return (
    <View ref={whole} style={styles.question} accessibilityRole="radiogroup">
      <Legend text={legend} />
      {wrong != null && (edged ? <AlertLine text={wrong} /> : <Wrong words={wrong} />)}
      <View style={styles.chips}>
        {choices.map(([one, word], at) => (
          <Chip
            key={one}
            {...(at === 0 && { ref: first })}
            on={value === one}
            word={word}
            hint={at === 0 && wrong != null ? wrong : undefined}
            edged={edged && wrong != null}
            mark={
              value === one && (
                <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
              )
            }
            onPress={() => onChoose(one)}
            testID={`${testID}.${one}`}
          />
        ))}
      </View>
    </View>
  );
}

export function Tick({
  ref,
  label,
  line,
  on,
  wrong,
  onPress,
  testID,
}: {
  ref?: Ref<ViewInstance>;
  label: string;
  line: string;
  on: boolean;
  wrong?: string | undefined;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${label}, ${line}`}
      accessibilityHint={wrong}
      testID={testID}
    >
      <View style={[styles.box, on && styles.boxOn]}>
        {on && <Glyph name="tick" size={15} ink={tokens.colorInkOnDark} weight={3} />}
      </View>
      <View style={styles.grow}>
        <Text size={16} weight="semibold" accessible={false}>
          {label}
        </Text>
        <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
          {line}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  pressed: { opacity: tokens.opacityPressed },
  question: { gap: 7 },
  wrong: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  comers: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingTop: 8,
    paddingBottom: 10,
    paddingLeft: FORM_SIDE,
    paddingRight: 8,
  },
  comersWords: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: 8,
  },
  answer: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: -12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: tokens.radiusRow,
  },
  lit: { backgroundColor: tokens.colorAccentTint },
  place: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
  },
  placeIn: { gap: 5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  chip: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: tokens.colorAccentTintBorder, backgroundColor: tokens.colorAccentTint },
  edged: { borderColor: tokens.colorBroken },
  check: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: tokens.colorControlBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
});

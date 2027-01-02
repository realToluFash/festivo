import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  Chevron,
  Hairline,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { nameOf, reachWords, summaryWords } from './automaticLines.ts';
import { type Summary, summaryOf } from './automaticPaid.ts';
import { HEED, INK2, StateWord, useDayHeld } from './AutomaticParts.tsx';
import { MESSAGES, type Setup } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { type Speech, story } from './automaticWords.ts';

interface Line {
  words: string;
  day?: string;
  short: boolean;
}

function linesOf(speech: Speech, { noReplyBy, line }: Summary): Line[] {
  return [
    ...(noReplyBy ? [{ words: story(speech.t, 'noReplyBy'), short: false }] : []),
    ...(line == null
      ? []
      : [{ words: summaryWords(speech, line), day: line.day, short: line.kind === 'short' }]),
    ...(line?.kind === 'sent' ? [{ words: reachWords(speech.t, line), short: false }] : []),
  ];
}

/** The way in from the Messages tab: each automatic message, whether it is on, and its next date where it has one. With the timeline open beside it, a draft's sentence is said there alone. */
export function AutomaticSummary({
  setup,
  loading,
  open,
  onPress,
  ref,
}: {
  setup: Setup;
  loading: boolean;
  /** The timeline is beside it. */
  open: boolean;
  onPress: () => void;
  ref: Ref<ViewInstance>;
}) {
  const speech = useWords();
  const { t } = speech;
  const stacked = useStacked();
  const side = useMarkSize(28);
  const mark = useMarkSize(16);
  const small = useMarkSize(15);
  const heading = t('eventMessages.automatic.heading');
  const whenLive = setup.live || loading || open ? null : story(t, 'whenLive');
  const rows = MESSAGES.map((message) => {
    const summary = summaryOf(setup, message);

    return {
      message,
      name: nameOf(t, message),
      state: loading ? null : summary.state,
      lines: loading ? [] : linesOf(speech, summary),
    };
  });
  const said = [
    heading,
    ...rows.flatMap(({ name, state, lines }) => [
      ...(state == null
        ? [name]
        : [`${name}, ${t(`eventMessages.automatic.${state === 'on' ? 'on' : 'off'}`)}`]),
      ...lines.map(({ words }) => words),
    ]),
    ...(whenLive == null ? [] : [whenLive]),
  ]
    .map((part) => part.replace(/\.$/u, '').replaceAll(' · ', ', '))
    .join('. ');
  const named = (
    <Wording size={17} weight="bold" tracking={-0.01} style={!stacked && styles.grow}>
      {heading}
    </Wording>
  );

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [styles.card, open && styles.open, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityState={{ selected: open }}
      testID="demo.automatic.summary"
    >
      <View style={styles.head}>
        <View style={[styles.tile, { width: side, height: side }]}>
          <MessageGlyph name="clock" size={mark} ink={tokens.colorAccent} weight={2.2} />
        </View>
        {stacked ? <View style={styles.grow} /> : named}
        <Chevron />
      </View>
      {stacked && named}
      {rows.map(({ message, name, state, lines }, at) => (
        <Row key={message} first={at === 0} name={name} lines={lines} state={state} />
      ))}
      {whenLive != null && (
        <View style={styles.whenLive}>
          <AtFirstLine on words={13} line={1.4} mark={small}>
            <KitMark name="info" size={small} ink={INK2} weight={2.2} />
          </AtFirstLine>
          <Words size={13} line={1.4} ink={INK2} style={styles.shrink}>
            {whenLive}
          </Words>
        </View>
      )}
    </Pressable>
  );
}

function Row({
  first,
  name,
  lines,
  state,
}: {
  first: boolean;
  name: string;
  lines: readonly Line[];
  state: Summary['state'] | null;
}) {
  const stacked = useStacked();
  const warn = useMarkSize(14);
  const dayHeld = useDayHeld();

  return (
    <View>
      {!first && <Hairline />}
      <View style={[styles.row, stacked && styles.rowStacked]}>
        <View style={[styles.words, stacked ? styles.wide : styles.grow]}>
          <Wording size={17}>{name}</Wording>
          {lines.map(({ words, day, short }) => (
            <View key={words} style={styles.line}>
              {short && (
                <AtFirstLine on words={13} line={1.35} mark={warn}>
                  <KitMark name="warn" size={warn} ink={HEED} weight={2.3} />
                </AtFirstLine>
              )}
              <Words
                size={13}
                line={1.35}
                weight={short ? 'semibold' : 'regular'}
                ink={short ? tokens.colorInk : INK2}
                figures
                style={styles.shrink}
              >
                {day == null ? words : dayHeld(words, day)}
              </Words>
            </View>
          ))}
        </View>
        {state != null && <StateWord state={state} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  card: {
    marginTop: 12,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 4,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  open: {
    paddingTop: 11.5,
    paddingHorizontal: 15.5,
    paddingBottom: 3.5,
    borderWidth: 1.5,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorRowSelected,
  },
  head: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: tokens.colorAccentTint,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
  },
  rowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  words: { gap: 1 },
  wide: { alignSelf: 'stretch' },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  whenLive: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingTop: 2,
    paddingBottom: 10,
  },
});

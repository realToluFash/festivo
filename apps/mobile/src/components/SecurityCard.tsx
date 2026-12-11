import type { Ref } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useReadOut } from './ReadOut.tsx';
import type { TextHandle } from './Text.tsx';
import { tokens } from '../theme/tokens.ts';
import { useCardWords } from './Cover.tsx';
import { resultReadOut, type SecurityLine } from '../kit/securityPage.ts';
import { CardGlyph, CardSays, OnCard, ShapeMark, type StepProps, SummaryCard } from './Summary.tsx';

/** How you are protected on Confetti: the shield, two-factor on or off and what signs you in, then what just happened or why it matters. */
export function SecurityCard({
  says,
  counts,
  line,
  wide,
  step,
  saysRef,
  lineRef,
}: {
  says: string;
  counts: string;
  line: SecurityLine;
  wide: boolean;
  step: StepProps | null;
  saysRef: Ref<TextHandle>;
  /** The done line, where focus goes on Android, and when the card takes the place of the line drawn alone. */
  lineRef?: Ref<TextHandle> | undefined;
}) {
  const face = wide ? 64 : 56;
  const size = wide ? 24 : 22;
  const words = useCardWords(line?.text ?? null);

  useReadOut(resultReadOut(line, Platform.OS), { quietAtMount: true });

  return (
    <SummaryCard
      size={wide ? 'wide' : 'page'}
      height={200}
      step={step}
      words={words.boxes}
      testID="security.card"
    >
      <View style={styles.face} onLayout={words.onArea}>
        <CardGlyph name="shield" side={face} />
        <View style={styles.words} onLayout={words.onWords}>
          <CardSays
            ref={saysRef}
            text={says}
            size={size}
            heading
            besideGlyph
            testID="security.says"
          />
          <OnCard text={counts} />
        </View>
      </View>
      {line?.kind === 'todo' && (
        <View style={styles.line} onLayout={words.onLine}>
          <OnCard text={line.text} strong />
        </View>
      )}
      {line?.kind === 'done' && (
        <View style={styles.done} onLayout={words.onLine} testID="security.said">
          <View style={styles.mark}>
            <ShapeMark kind="yes" side={16} ink={tokens.colorInkOnDark} />
          </View>
          <View style={styles.grow}>
            {/* An Android Text is not focusable unless marked accessible, so TalkBack would land on the whole card and say its other words too. */}
            <OnCard ref={lineRef} text={line.text} strong accessible />
          </View>
        </View>
      )}
    </SummaryCard>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  words: { flexShrink: 1, minWidth: 0, gap: tokens.spaceHair },
  line: { alignSelf: 'flex-start' },
  done: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    alignSelf: 'flex-start',
    gap: tokens.spaceSm,
  },
  mark: { marginTop: tokens.spaceHair },
  grow: { flexShrink: 1, minWidth: 0 },
});

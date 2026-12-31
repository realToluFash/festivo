import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import { Wording } from '../WholeLine.tsx';
import type { Cue, Listed } from './eventsHomeRules.ts';
import { cueLines, offlineWords } from './eventsHomeWords.ts';

const LOOKS = {
  card: {
    first: { size: 15.5, weight: 'bold' },
    rest: { size: 13.5, weight: 'medium' },
    stale: 'semibold',
    ink: tokens.colorInkOnDark,
    staleInk: tokens.colorInkOnDark,
    above: 5,
  },
  row: {
    first: { size: 14.5, weight: 'semibold' },
    rest: { size: 14.5, weight: 'semibold' },
    stale: 'medium',
    ink: tokens.colorInk,
    staleInk: tokens.colorInkSecondary,
    above: tokens.spaceHair,
  },
} as const;

/** What is on now and what is next. `asOf` is when its programme was last read, once that is worth saying. A row has room for the first of the two alone. */
export function CueLines({
  cue,
  event,
  asOf,
  now,
  look,
  speech,
}: {
  cue: Cue;
  event: Listed;
  asOf: number | null;
  now: Date;
  look: keyof typeof LOOKS;
  speech: Speech;
}) {
  const big = useStacked();
  const wifi = useMarkSize(14);
  const { first, rest, stale, ink, staleInk, above } = LOOKS[look];
  const lines = cueLines(cue, event, now, speech).slice(0, look === 'row' ? 1 : 2);
  const old = asOf == null ? null : offlineWords(asOf, now, speech, event.zone);
  useReadOut(old == null ? null : `${event.name}. ${old}`);

  return (
    <View
      accessible
      accessibilityLabel={[...lines, ...(old == null ? [] : [old])].join('. ')}
      testID={`demo.eventsHome.cue.${event.id}`}
    >
      <View style={styles.lines}>
        {lines.map((line, index) => (
          <Wording key={line} line={1.35} {...(index === 0 ? first : rest)} ink={ink} figures>
            {line}
          </Wording>
        ))}
      </View>
      {old != null && (
        <View
          style={[styles.old, big && styles.fromTop, { marginTop: above }]}
          testID={`demo.eventsHome.cue.${event.id}.old`}
        >
          <AtFirstLine on={big} words={13.5} line={1.35} mark={wifi}>
            <Glyph name="wifiOff" size={wifi} ink={staleInk} weight={2.4} />
          </AtFirstLine>
          <Words
            size={13.5}
            line={1.35}
            weight={stale}
            ink={staleInk}
            figures
            style={styles.shrink}
          >
            {old}
          </Words>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  lines: { gap: 1 },
  old: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  fromTop: { alignItems: 'flex-start' },
});

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { Words, useMarkSize, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { AutomaticCard } from './AutomaticCard.tsx';
import type { Act, Flow } from './automaticFlow.ts';
import { dayWords, guestsWords, timingWords } from './automaticLines.ts';
import { type Hold, INK2 } from './AutomaticParts.tsx';
import { type Message, type RailEntry, type Timing, railOf } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

const RAIL = 22;
const GAP = 12;
const DOT = 14;
const HEAD = 15;
const LINE = 1.3;

type Dot = 'next' | 'later' | 'undated' | 'marker';

const keyOf = (entry: RailEntry): string => {
  if (entry.kind === 'marker') return entry.marker;

  return entry.kind === 'undated'
    ? `${entry.message}.undated`
    : `${entry.point.message}.${entry.point.day}`;
};

/** Every send still to go in the order of its day, each message's card at its first one, and what has no day before them all. */
export function Rail({
  flow,
  act,
  hold,
  onElse,
}: {
  flow: Flow;
  act: (one: Act) => void;
  hold: Hold;
  onElse: (what: string) => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const entries = railOf(flow.live.setup);
  const card = (message: Message) => (
    <View ref={hold(`${message}.card`)} collapsable={false}>
      <AutomaticCard message={message} flow={flow} act={act} hold={hold} onElse={onElse} />
    </View>
  );

  return (
    <View style={styles.rail} testID="demo.automatic.rail">
      {entries.map((entry, at) => {
        const ends = { first: at === 0, last: at === entries.length - 1 };
        const key = keyOf(entry);
        if (entry.kind === 'marker')
          return (
            <Stop
              key={key}
              {...ends}
              dot="marker"
              date={dayWords(speech, entry.day)}
              what={story(t, entry.marker)}
            />
          );
        if (entry.kind === 'undated') {
          const before = entries[at - 1];
          const follows = before?.kind === 'undated' && before.why === entry.why;

          return (
            <Stop
              key={key}
              {...ends}
              dot={follows ? null : 'undated'}
              what={follows ? null : story(t, entry.why)}
            >
              {card(entry.message)}
            </Stop>
          );
        }
        const { point, next, carriesCard } = entry;

        return (
          <Stop
            key={key}
            {...ends}
            dot={next ? 'next' : 'later'}
            date={dayWords(speech, point.day)}
            what={guestsWords(t, point.sends.length)}
            timings={point.timings}
          >
            {carriesCard && card(point.message)}
          </Stop>
        );
      })}
    </View>
  );
}

function Stop({
  dot,
  first,
  last,
  date,
  what,
  timings = [],
  children,
}: {
  /** A card that follows another under one heading has none of its own. */
  dot: Dot | null;
  first: boolean;
  last: boolean;
  date?: string;
  what: string | null;
  timings?: readonly Timing[];
  children?: ReactNode;
}) {
  const speech = useWords();
  const stacked = useStacked();
  const side = useMarkSize(DOT);
  const middle = Math.round((HEAD * LINE * useTextScale()) / 2);
  const reasons = timings.map((timing) => timingWords(speech, timing));
  const said = [
    [date, what].filter((part) => part != null).join(', '),
    ...reasons.flatMap(({ line, under }) => [line, ...(under == null ? [] : [under])]),
  ].join('. ');
  const across = Math.max(RAIL, side + 8);

  return (
    <View style={styles.stop}>
      <View
        style={{ width: across }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View
          style={[
            styles.line,
            { left: across / 2 - 1, top: first ? middle : 0 },
            last ? { height: first ? 0 : middle } : styles.lineOn,
          ]}
        />
        {dot != null && (
          <View style={[styles.dotAt, { top: middle - side / 2 }]}>
            <DotMark dot={dot} side={side} />
          </View>
        )}
      </View>
      <View style={[styles.beside, !last && styles.on, dot == null && styles.follows]}>
        {what != null && (
          <View style={styles.head}>
            {/* Its first line says them all: Android's keyboard would stop at a part marked for the reader, and not at a text. */}
            <Words size={HEAD} line={LINE} ink={INK2} figures accessible accessibilityLabel={said}>
              {date != null && (
                <Words size={HEAD} line={LINE} weight="semibold" figures>
                  {date}
                </Words>
              )}
              {date == null ? what : ` · ${what}`}
            </Words>
            {reasons.length > 0 && (
              <View
                style={styles.reasons}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {reasons.map(({ line, under }) => (
                  <View key={line} style={styles.reason}>
                    {reasons.length > 1 && <Bullet />}
                    <View style={styles.grow}>
                      <Words size={14} line={1.4} ink={INK2} figures>
                        {line}
                      </Words>
                      {under != null && (
                        <Words size={13} line={1.4} ink={INK2}>
                          {under}
                        </Words>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
        {children != null && children !== false && (
          <View style={stacked && { marginLeft: -(across + GAP) }}>{children}</View>
        )}
      </View>
    </View>
  );
}

function Bullet() {
  const scale = useTextScale();

  return <View style={[styles.bullet, { marginTop: (14 * 1.4 * scale) / 2 - 2 }]} />;
}

function DotMark({ dot, side }: { dot: Dot; side: number }) {
  if (dot === 'undated')
    return (
      <Svg width={side} height={side} viewBox="0 0 14 14">
        <Circle
          cx={7}
          cy={7}
          r={6}
          fill={tokens.colorCard}
          stroke={BOARD.colorReplyGrey}
          strokeWidth={2}
          strokeDasharray="2.7 2.01"
        />
      </Svg>
    );
  if (dot === 'marker') return <View style={styles.marker} />;

  return (
    <View
      style={[
        { width: side, height: side, borderRadius: side / 2 },
        dot === 'next' ? styles.next : styles.later,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  rail: { paddingTop: 4 },
  stop: { flexDirection: 'row', gap: GAP },
  line: { position: 'absolute', width: 2, backgroundColor: BOARD.colorLine },
  lineOn: { bottom: 0 },
  dotAt: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  next: {
    backgroundColor: tokens.colorAccent,
    boxShadow: `0 0 0 4px ${tokens.colorAccentTint}`,
  },
  later: { borderWidth: 2, borderColor: BOARD.colorLine, backgroundColor: tokens.colorCard },
  marker: {
    width: 10,
    height: 10,
    marginVertical: 2,
    borderRadius: 2,
    backgroundColor: INK2,
    transform: [{ rotate: '45deg' }],
  },
  beside: { flex: 1, minWidth: 0, gap: 8 },
  on: { paddingBottom: 12 },
  follows: { paddingTop: 16 },
  head: { gap: 2 },
  reasons: { gap: 2 },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bullet: { width: 4, height: 4, borderRadius: 2, backgroundColor: BOARD.colorChevron },
});

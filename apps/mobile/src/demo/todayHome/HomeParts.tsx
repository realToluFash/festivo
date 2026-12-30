import { type ReactNode, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD, type Jewel, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import type { HomeEvent } from './todayHomeSample.ts';

export const unheard = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export const across = ([from, to]: readonly [string, string]) => ({
  backgroundColor: from,
  backgroundImage: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
});

export function EventMark({
  event: { colours },
  side,
  round,
}: {
  event: Pick<HomeEvent, 'colours'>;
  side: number;
  round: number;
}) {
  const drawn = useMarkSize(side);

  return (
    <View
      {...unheard}
      style={[
        styles.fixed,
        { width: drawn, height: drawn, borderRadius: (round * drawn) / side },
        across(colours),
      ]}
    />
  );
}

/** Where a card leads, at the end of its heading. */
export function CardLink({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const chevron = useMarkSize(15);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      accessible
      accessibilityRole="link"
      accessibilityLabel={label}
      testID={testID}
    >
      <Words size={14} line={1.2} weight="semibold" ink={tokens.colorAccent}>
        {label}
      </Words>
      <Glyph name="chevron" size={chevron} ink={tokens.colorAccent} weight={2.4} />
    </Pressable>
  );
}

const TONES = {
  plain: { fill: { backgroundColor: BOARD.colorHairline }, ink: tokens.colorInkSecondary },
  strong: { fill: { backgroundColor: BOARD.colorHairline }, ink: tokens.colorInk },
  soon: { fill: { backgroundColor: BOARD.colorReplyMaybeFill }, ink: BOARD.colorReplyMaybeInk },
  live: { fill: jewelFill('ruby'), ink: tokens.colorInkOnDark },
} as const;

const PILL = 12.5;

/** At the largest text its longest word steps it down rather than break, and a live one's dot stays by its first line. */
export function StatePill({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  const { fill, ink } = TONES[tone];
  const { fontScale } = useWindowDimensions();
  const [drawn, setDrawn] = useState<number | null>(null);
  const big = useStacked();
  const tall = useMarkSize(22);
  const dot = useMarkSize(6);

  return (
    <View style={[styles.pill, big && styles.pillTall, { minHeight: tall }, fill]}>
      {tone === 'live' && (
        <AtFirstLine
          on={big}
          words={drawn == null ? PILL : drawn / fontScale}
          line={1.25}
          mark={dot}
        >
          <View style={[styles.liveDot, { width: dot, height: dot }]} />
        </AtFirstLine>
      )}
      <Wording
        size={PILL}
        line={1.25}
        weight={tone === 'strong' || tone === 'live' ? 'bold' : 'semibold'}
        ink={ink}
        figures
        style={styles.shrink}
        {...(big && { onDrawn: setDrawn })}
      >
        {children}
      </Wording>
    </View>
  );
}

const COUNT = { size: 12.5, line: 1.2 };

/** A count in a disc: as wide as it is tall at any text size. */
export function CountBadge({ count, jewel }: { count: number; jewel: Jewel }) {
  const { size, line } = COUNT;
  const side = Math.max(useMarkSize(22), Math.ceil(size * line * useTextScale()));

  return (
    <View
      {...unheard}
      style={[styles.badge, { minWidth: side, minHeight: side }, jewelFill(jewel)]}
    >
      <Words {...COUNT} weight="bold" ink={tokens.colorInkOnDark} figures>
        {String(count)}
      </Words>
    </View>
  );
}

export function GroupLabel({ first, children }: { first: boolean; children: string }) {
  return (
    <View style={first ? styles.groupFirst : styles.group}>
      <Words
        size={12.5}
        weight="bold"
        ink={tokens.colorInkSecondary}
        tracking={0.05}
        accessible
        accessibilityRole="header"
        accessibilityLabel={children}
      >
        {children.toLocaleUpperCase()}
      </Words>
    </View>
  );
}

export function SoftLine({
  children,
  under = false,
  testID,
}: {
  children: ReactNode;
  under?: boolean;
  testID?: string;
}) {
  return (
    <View style={[styles.softLine, under && styles.lined]} testID={testID}>
      <Words size={14} line={1.35} ink={tokens.colorInkSecondary} accessible>
        {children}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  fixed: { flexShrink: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  link: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceHair,
  },
  pill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: tokens.spaceSm,
    borderRadius: 11,
  },
  pillTall: { alignItems: 'flex-start' },
  liveDot: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorInkOnDark },
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
    borderRadius: tokens.radiusPill,
  },
  groupFirst: { paddingTop: tokens.spaceXxs, paddingBottom: tokens.spaceHair },
  group: {
    paddingTop: tokens.spaceLg,
    paddingBottom: tokens.spaceHair,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
  },
  softLine: { minHeight: 36, justifyContent: 'center' },
  lined: { borderTopWidth: 1, borderTopColor: BOARD.colorHairline },
});

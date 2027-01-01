import type { ComponentProps } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { type MarkKind as ShapeKind, ShapeMark } from '../../components/StatusMark.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import type { Speech } from './calendarSpeech.ts';
import type { Phase } from './dayRules.ts';
import type { KeyKind, MarkKind } from './weekRules.ts';

export const INK = {
  other: '#8B8B9A',
  sunk: '#E4E4EB',
  step: 'rgba(13,13,18,0.30)',
} as const;

export const unheard = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** `#0A7F5E` as a wash of itself. */
export const washed = (colour: string) => `${colour}29`;

/** How far iOS sets a line no taller than its letters above the middle, for each point of size. */
const IOS_RISES = 0.09;

/** Words of the month's own, which keep their size: its look changes at the largest text instead. */
export function Fixed({ line = 1, style, ...rest }: ComponentProps<typeof Words>) {
  const down = Platform.OS === 'ios' && line === 1 ? rest.size * IOS_RISES : 0;

  return (
    <Words
      {...{ line }}
      numberOfLines={1}
      allowFontScaling={false}
      {...rest}
      style={[down > 0 && { top: down }, style]}
    />
  );
}

export function KindMark({ kind, big = false }: { kind: MarkKind; big?: boolean }) {
  if (kind === 'late')
    return <Glyph name="clock" size={big ? 16 : 11} ink={tokens.colorBrokenText} weight={2.6} />;
  if (kind === 'meeting')
    return <Glyph name="users" size={big ? 17 : 12} ink={tokens.colorAccent} weight={2.4} />;
  const side = big ? 11 : 8;

  return (
    <View
      style={[
        { width: side, height: side },
        kind === 'needs' ? [styles.dot, { borderRadius: side / 2 }] : styles.square,
      ]}
    />
  );
}

const SHAPE: Partial<Record<Phase, ShapeKind>> = {
  draft: 'notyet',
  paused: 'paused',
  finished: 'ended',
  calledOff: 'ended',
};

/** What a bar says of its booking's state, where it is neither published nor under way. */
export function PhaseMark({ phase }: { phase: Phase }) {
  const shape = SHAPE[phase];

  return shape == null ? null : <ShapeMark kind={shape} side={10} ink={tokens.colorInkSecondary} />;
}

function KeyMark({ kind, big }: { kind: KeyKind; big: boolean }) {
  if (kind !== 'event') return <KindMark kind={kind} big={big} />;

  return <View style={styles.sample} />;
}

const keySaid = (kind: KeyKind, { t }: Speech): string => {
  switch (kind) {
    case 'event':
      return t('calendar.keyEvent');
    case 'late':
      return t('todayScreen.overdue');
    case 'needs':
      return t('todayScreen.needsYou');
    case 'milestone':
      return t('calendar.keyMilestone');
    case 'meeting':
      return t('calendar.keyConsultation');
  }
};

/** What the marks in the month stand for. Aloud each day already says its counts in words. */
export function MonthKey({
  kinds,
  big,
  speech,
}: {
  kinds: readonly KeyKind[];
  big: boolean;
  speech: Speech;
}) {
  if (kinds.length === 0) return null;

  return (
    <View {...unheard} style={[styles.key, big && styles.keyBig]} testID="calendar.key">
      {kinds.map((kind) => (
        <View key={kind} style={[styles.kind, big && styles.kindBig]}>
          <KeyMark kind={kind} big={big} />
          <Fixed
            size={big ? 24 : 12.5}
            line={1.2}
            weight="medium"
            ink={tokens.colorInkSecondary}
            testID={`calendar.key.${kind}`}
          >
            {keySaid(kind, speech)}
          </Fixed>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { backgroundColor: BOARD.colorReplyMaybe },
  square: { borderRadius: 2, backgroundColor: INK.other },
  sample: {
    width: 18,
    height: 10,
    borderRadius: 3,
    borderLeftWidth: 3,
    borderLeftColor: tokens.colorAccent,
    backgroundColor: washed(tokens.colorAccent),
  },
  key: {
    minHeight: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: tokens.spaceXl,
    rowGap: tokens.spaceHair,
  },
  keyBig: { marginTop: -tokens.spaceXxs },
  kind: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  kindBig: { gap: tokens.spaceSm },
});

import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { DeliveryMark, type MarkKey } from '../../components/MessageMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';

interface Drawn {
  ring?: string;
  fill?: string;
  ink: string;
  weight: number;
  paths: readonly string[];
}

const TICK = 'M11.2 5.6 6.7 10.1 4.7 8.1';
const DASH = 'M5.5 8h5';
const MARKS: Readonly<Partial<Record<MarkKey, Drawn>>> = {
  delivered: { fill: BOARD.colorDone, ink: tokens.colorInkOnDark, weight: 1.4, paths: [TICK] },
  sent: { ring: BOARD.colorDone, ink: BOARD.colorDone, weight: 1.4, paths: [TICK] },
  none: { ring: BOARD.colorReplyGrey, ink: BOARD.colorReplyGrey, weight: 2, paths: [DASH] },
  sending: { ink: tokens.colorAccent, weight: 2, paths: ['M12.95 3.05A7 7 0 0 0 3.05 12.95'] },
  unconfirmed: {
    ring: BOARD.colorReplyMaybeInk,
    ink: BOARD.colorReplyMaybeInk,
    weight: 1.6,
    paths: ['M6 6.3a2 2 0 1 1 2.9 1.8c-.6.3-.9.7-.9 1.3', 'M8 11.5h.01'],
  },
  bounced: {
    ring: tokens.colorBroken,
    ink: tokens.colorBrokenText,
    weight: 1.4,
    paths: ['M10.5 5.5l-5 5', 'M5.5 5.5l5 5'],
  },
};

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** What became of a message, as Who it reached draws it: the same shape by a guest's line and in the sum. */
export function WhoMark({ mark, side }: { mark: MarkKey | 'updated'; side: number }) {
  if (mark === 'updated')
    return (
      <View style={[styles.updated, { width: side, height: side }]} {...hidden}>
        <View style={[styles.dash, { width: (side * 7) / 16 }]} />
      </View>
    );
  const drawn = MARKS[mark];
  if (drawn == null) return <DeliveryMark mark={mark} side={side} />;
  const { ring, fill, ink, weight, paths } = drawn;

  return (
    <Svg
      width={side}
      height={side}
      viewBox="0 0 16 16"
      fill="none"
      stroke={ink}
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...hidden}
    >
      {fill != null && <Circle cx={8} cy={8} r={8} fill={fill} stroke="none" />}
      {ring != null && <Circle cx={8} cy={8} r={7.25} stroke={ring} strokeWidth={1.5} />}
      {paths.map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

/** What a part of the sum's bar is filled with, and its own mark's colour. */
export const partFill = (mark: MarkKey): string =>
  MARKS[mark]?.fill ?? MARKS[mark]?.ring ?? MARKS[mark]?.ink ?? tokens.colorInkTertiary;

const styles = StyleSheet.create({
  updated: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    backgroundColor: BOARD.colorReplyMaybeFill,
  },
  dash: { height: 2, borderRadius: 1, backgroundColor: BOARD.colorReplyMaybeInk },
});

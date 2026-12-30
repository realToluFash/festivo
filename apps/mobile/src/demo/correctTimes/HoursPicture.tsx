import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';

const GOLD = '#E3A72F';
const LILAC = '#8B6CD6';
const ROSE = '#D96C8A';
const BLUE = BOARD.colorGuests;
const TICK = '#DBD4FC';

const HALVES = [
  [11, GOLD, 44, 28, -18],
  [8, ROSE, 236, 70, 200],
  [7, BLUE, 20, 62, -70],
  [8, LILAC, 66, 128, 150],
] as const;

const STRIPS = [
  [24, LILAC, 214, 22, 24],
  [22, GOLD, 222, 118, -40],
  [20, ROSE, 36, 104, 62],
] as const;

const BOX = { width: 260, height: 140 };

const ARCS = [
  ['M87.6 49.5A48 48 0 0 1 112 27.5', GOLD],
  ['M152.5 29.6A48 48 0 0 1 177.5 65.3', ROSE],
  ['M116.8 118.1A48 48 0 0 1 86.1 91.5', BLUE],
] as const;

export function ClockPicture({ width }: { width: number }) {
  return (
    <Svg
      width={width}
      height={Math.round((width * BOX.height) / BOX.width)}
      viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={130} cy={72} r={60} fill={tokens.colorAccentTint} />
      {HALVES.map(([r, fill, x, y, turn]) => (
        <Path
          key={x}
          d={`M${-r} ${r / 2}A${r} ${r} 0 0 1 ${r} ${r / 2}Z`}
          fill={fill}
          transform={`translate(${x} ${y}) rotate(${turn})`}
        />
      ))}
      {STRIPS.map(([wide, fill, x, y, turn]) => (
        <G key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <Rect x={-wide / 2} y={-4} width={wide} height={8} rx={4} fill={fill} />
        </G>
      ))}
      {ARCS.map(([d, ink]) => (
        <Path key={d} d={d} fill="none" stroke={ink} strokeWidth={5} strokeLinecap="round" />
      ))}
      <Circle cx={130} cy={76} r={38} fill="rgba(90,61,240,0.16)" />
      <Circle
        cx={130}
        cy={72}
        r={36}
        fill={tokens.colorCard}
        stroke={tokens.colorAccent}
        strokeWidth={5}
      />
      {[0, 90, 180, 270].map((turn) => (
        <G key={turn} transform={`rotate(${turn} 130 72)`}>
          <Rect x={128.5} y={43} width={3} height={7} rx={1.5} fill={TICK} />
        </G>
      ))}
      <Path
        d="M130 72V54M130 72L150 82"
        fill="none"
        stroke={tokens.colorInk}
        strokeWidth={4}
        strokeLinecap="round"
      />
      <Circle cx={130} cy={72} r={4.5} fill={ROSE} />
    </Svg>
  );
}

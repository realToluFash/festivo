import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { useMarkSize } from '../overviewStages/StageMarks.tsx';

const SUN = '#E3A72F';
const SKY = '#3B7DD8';
const ROSE = '#D96C8A';
const LILAC = '#8B6CD6';

/** Two speech bubbles among confetti, over what starts a first message. */
export function BubblesPicture({ size }: { size: number }) {
  const width = useMarkSize(size);

  return (
    <Svg
      width={width}
      height={(width * 84) / 150}
      viewBox="0 0 150 84"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={76} cy={42} r={38} fill={tokens.colorAccentTint} />
      <Path d="M10 17a7 7 0 0 1 13 -4z" fill={SUN} />
      <Path d="M4 40a5 5 0 0 1 4 -8l-1 9z" fill={SKY} />
      <Path d="M139 33a5 5 0 0 0 9 2z" fill={ROSE} />
      <Rect x={9} y={54} width={5} height={13} rx={2.5} fill={ROSE} transform="rotate(-25 11 60)" />
      <Rect
        x={123}
        y={4}
        width={15}
        height={5}
        rx={2.5}
        fill={LILAC}
        transform="rotate(24 130 6)"
      />
      <Rect
        x={128}
        y={66}
        width={14}
        height={5}
        rx={2.5}
        fill={SUN}
        transform="rotate(-38 135 68)"
      />
      <Path
        d="M72 14h30a8 8 0 0 1 8 8v13a8 8 0 0 1-3 6l1 9-9-7H72a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8z"
        fill={tokens.colorCard}
      />
      <Path
        d="M75 23h24M75 31h16"
        stroke={LILAC}
        strokeOpacity={0.45}
        strokeWidth={3.4}
        strokeLinecap="round"
      />
      <Path
        d="M43 38h35a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H53l-14 12 3-12a8 8 0 0 1-7-8V46a8 8 0 0 1 8-8z"
        fill={tokens.colorAccent}
      />
      {[51, 61, 71].map((x) => (
        <Circle key={x} cx={x} cy={52} r={2.6} fill={tokens.colorInkOnDark} />
      ))}
    </Svg>
  );
}

import { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

const PARTS = [
  ['#734FE6', '#402092', 'M8 23A16 16 0 0 1 40 23Z'],
  ['#F36454', '#D73C56', 'M10.5 27h21a2.5 2.5 0 0 1 0 5h-21a2.5 2.5 0 0 1 0 -5z'],
  ['#08A193', '#006D73', 'M16.5 36h21a2.5 2.5 0 0 1 0 5h-21a2.5 2.5 0 0 1 0 -5z'],
] as const;

export function SoirelyMark({ size }: { size: number }) {
  const id = `mark${useId().replaceAll(/\W/gu, '')}`;

  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Defs>
        {PARTS.map(([from, to], index) => (
          <LinearGradient key={from} id={`${id}${index}`} x1="0" y1="0.48" x2="1" y2="0.52">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        ))}
      </Defs>
      {PARTS.map(([from, , d], index) => (
        <Path key={from} fill={`url(#${id}${index})`} d={d} />
      ))}
    </Svg>
  );
}

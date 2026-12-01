import type { ChairState } from '@soirely/domain';
import Svg, { Circle, Path } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';

export const CHAIR_TAKEN = '#34343F';
export const CHAIR_EDGE = '#8B8B9A';
export const CHAIR_OFF = '#D3D3DB';
export const CHAIR_OFF_EDGE = '#6E6E7E';

/** A chair's state as a shape, beside its words. */
export function ChairMark({ state, side = 22 }: { state: ChairState; side?: number }) {
  const r = side / 2 - 1.5;
  const c = side / 2;
  const k = r * 0.45;

  return (
    <Svg
      width={side}
      height={side}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {state === 'taken' && <Circle cx={c} cy={c} r={r} fill={CHAIR_TAKEN} />}
      {state === 'held' && (
        <>
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill={tokens.colorCard}
            stroke={CHAIR_TAKEN}
            strokeWidth={2}
          />
          <Path d={`M${c} ${c - r}A${r} ${r} 0 0 0 ${c} ${c + r}Z`} fill={CHAIR_TAKEN} />
        </>
      )}
      {state === 'empty' && (
        <Circle cx={c} cy={c} r={r} fill={tokens.colorCard} stroke={CHAIR_EDGE} strokeWidth={2} />
      )}
      {state === 'unusable' && (
        <>
          <Circle cx={c} cy={c} r={r} fill={CHAIR_OFF} stroke={CHAIR_OFF_EDGE} strokeWidth={2} />
          <Path
            d={`M${c - k} ${c - k}L${c + k} ${c + k}M${c + k} ${c - k}L${c - k} ${c + k}`}
            stroke={tokens.colorInkSecondary}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}

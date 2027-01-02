import type { SeatingPlan } from '@soirely/api-client';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import type { ListRow } from '../../kit/seatingList.ts';
import type { RoomView, Size } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { hidden, placeShape } from './SeatingShapes.tsx';

const MAP_WIDTH = 160;
const MAP_HEIGHT = 120;

/** The small map from 200%: the whole room, the part on screen outlined. */
export function SeatingMiniMap({
  plan,
  rows,
  view,
  box,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  view: RoomView;
  box: Size;
}) {
  const s = Math.min(MAP_WIDTH / plan.widthCm, MAP_HEIGHT / plan.lengthCm);
  const map = { s, ox: 0, oy: 0 };

  return (
    <View {...hidden} style={styles.map}>
      <Svg width={plan.widthCm * s} height={plan.lengthCm * s}>
        <Rect
          x={0}
          y={0}
          width={plan.widthCm * s}
          height={plan.lengthCm * s}
          fill={tokens.colorCard}
        />
        {rows.map((row) => placeShape({ plan, item: row.item, v: map, look: {}, labels: [] }))}
        <Rect
          x={0.75}
          y={0.75}
          width={plan.widthCm * s - 1.5}
          height={plan.lengthCm * s - 1.5}
          fill="none"
          stroke={tokens.colorInk}
          strokeWidth={1.5}
        />
        <Rect
          x={(-view.ox / view.s) * s}
          y={(-view.oy / view.s) * s}
          width={(box.w / view.s) * s}
          height={(box.h / view.s) * s}
          fill={tokens.colorAccent}
          fillOpacity={0.12}
          stroke={tokens.colorAccent}
          strokeWidth={2}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    padding: tokens.spaceXs,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: 4,
  },
});

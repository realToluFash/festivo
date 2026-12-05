import type { SeatingPlan } from '@soirely/api-client';
import { type FloorItem, chairStateOf, chairsOf, isRoundShape, rowSeatsOf } from '@soirely/domain';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { CHAIR_EDGE, CHAIR_OFF, CHAIR_TAKEN } from './SeatingMarks.tsx';

const PAD = 6;
const FIRST_WIDTH = 346;
const NAME_SIZE = 10;

function chairs(item: FloorItem): { seat: number; x: number; y: number }[] {
  if (item.kind === 'table') return chairsOf(item.one);
  if (item.kind === 'row') return rowSeatsOf(item.one);
  return [{ seat: 1, x: 0, y: 0 }];
}

function Place({
  plan,
  row,
  scale,
  lit,
}: {
  plan: SeatingPlan;
  row: ListRow;
  scale: number;
  lit: boolean;
}) {
  const { item } = row;
  const rotation = item.kind === 'seat' ? 0 : item.one.rotation;
  const unusable = item.kind === 'seat' ? (item.one.unusable ? [1] : []) : item.one.unusableSeats;
  const fill = lit ? tokens.colorAccentTint : tokens.colorInset;
  const stroke = lit ? tokens.colorAccent : CHAIR_EDGE;
  const edge = lit ? 2.5 : 1;

  return (
    <G x={PAD + item.one.xCm * scale} y={PAD + item.one.yCm * scale}>
      <G rotation={rotation}>
        {item.kind === 'table' &&
          (isRoundShape(item.one.shape) ? (
            <Circle
              r={(item.one.widthCm / 2) * scale}
              fill={fill}
              stroke={stroke}
              strokeWidth={edge}
            />
          ) : (
            <Rect
              x={(-item.one.widthCm / 2) * scale}
              y={(-item.one.lengthCm / 2) * scale}
              width={item.one.widthCm * scale}
              height={item.one.lengthCm * scale}
              rx={2}
              fill={fill}
              stroke={stroke}
              strokeWidth={edge}
            />
          ))}
        {chairs(item).map((chair) => {
          const { state } = chairStateOf(plan, row.id, chair.seat, unusable.includes(chair.seat));

          return (
            <Circle
              key={chair.seat}
              cx={chair.x * scale}
              cy={chair.y * scale}
              r={Math.max(1.5, 18 * scale)}
              fill={
                state === 'taken' || state === 'held'
                  ? CHAIR_TAKEN
                  : state === 'unusable'
                    ? CHAIR_OFF
                    : tokens.colorCard
              }
              stroke={lit && item.kind !== 'table' ? tokens.colorAccent : CHAIR_EDGE}
              strokeWidth={1}
            />
          );
        })}
      </G>
      {item.kind === 'table' && item.one.widthCm * scale >= item.one.name.length * 5 && (
        <SvgText
          y={NAME_SIZE * 0.35}
          fontSize={NAME_SIZE}
          fontWeight="600"
          textAnchor="middle"
          fill={tokens.colorInk}
        >
          {item.one.name}
        </SvgText>
      )}
    </G>
  );
}

/** The room read only, to find a table: nothing on it moves or seats, and to a screen reader it is one image (sc-4016). */
export function SeatingRoomCard({
  plan,
  rows,
  lit,
  label,
}: {
  plan: SeatingPlan;
  rows: readonly ListRow[];
  lit: readonly string[];
  label: string;
}) {
  const [width, setWidth] = useState(FIRST_WIDTH);
  const scale = (width - PAD * 2) / plan.widthCm;
  const height = Math.round(plan.lengthCm * scale) + PAD * 2;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={styles.card}
      testID="seating.room"
    >
      <View
        style={{ height }}
        onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width={width} height={height}>
          {rows.map((row) => (
            <Place key={row.id} plan={plan} row={row} scale={scale} lit={lit.includes(row.id)} />
          ))}
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
});

import type { SeatingPlan } from '@soirely/api-client';
import { boxOf } from '@soirely/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { CARD_NAME_SIZE, type CardView, cardNames } from '../../kit/seatingCard.ts';
import type { ListRow } from '../../kit/seatingList.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Text } from '../Text.tsx';
import { hidden, placeShape } from './SeatingShapes.tsx';
import type { ShapeLabel } from '../../kit/seatingRoomWords.ts';

const EDGE = 6;
const FIRST_WIDTH = 362;
const WALL = 2.5;
const LABEL_WIDTH = 160;
const LABEL_HEIGHT = 20;

/** The room read only, to find a table, drawn as the demo's card (sc-4027): the floor inside its walls, each item edged in its section's colour, and its name placed beside it. Nothing on it moves or seats, and to a screen reader it is one image (sc-4016). */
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
  const { t } = useTranslation();
  const [width, setWidth] = useState(FIRST_WIDTH);
  const inner = width - tokens.spaceSm * 2;
  const v: CardView = { s: (inner - EDGE * 2) / plan.widthCm, ox: EDGE, oy: EDGE };
  const height = Math.round(plan.lengthCm * v.s) + EDGE * 2;
  const labels: ShapeLabel[] = [];
  const shapes = rows.map((row) =>
    placeShape({ plan, item: row.item, v, look: { lit: lit.includes(row.id) }, labels }),
  );
  const names = cardNames(
    rows.map((row) => ({
      id: row.id,
      name: placeName(t, row),
      yCm: row.item.one.yCm,
      box: boxOf(row.item),
      table: row.item.kind === 'table',
    })),
    v,
    plan,
  );

  for (const name of names) {
    const row = rows.find((one) => one.id === name.id);
    if (row != null) labels.push({ key: `${name.id}.name`, ...name, words: placeName(t, row) });
  }

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={styles.card}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      testID="seating.room"
    >
      <View style={{ width: inner, height }} {...hidden}>
        <Svg width={inner} height={height} style={StyleSheet.absoluteFill}>
          <Rect
            x={v.ox}
            y={v.oy}
            width={plan.widthCm * v.s}
            height={plan.lengthCm * v.s}
            fill={tokens.colorCard}
          />
          {shapes}
          <Rect
            x={v.ox}
            y={v.oy}
            width={plan.widthCm * v.s}
            height={plan.lengthCm * v.s}
            fill="none"
            stroke={tokens.colorInk}
            strokeWidth={WALL}
          />
        </Svg>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {labels.map((one) => (
            <View
              key={one.key}
              style={[
                styles.label,
                { left: one.x - LABEL_WIDTH / 2, top: one.y - LABEL_HEIGHT / 2 },
              ]}
            >
              <Text
                size={CARD_NAME_SIZE}
                weight="bold"
                allowFontScaling={false}
                numberOfLines={1}
                accessible={false}
                style={styles.name}
              >
                {one.words}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.spaceSm,
    borderRadius: tokens.spaceXxl,
    backgroundColor: tokens.colorInset,
    overflow: 'hidden',
  },
  label: {
    position: 'absolute',
    width: LABEL_WIDTH,
    height: LABEL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { color: tokens.colorInk, fontVariant: ['tabular-nums'] },
});

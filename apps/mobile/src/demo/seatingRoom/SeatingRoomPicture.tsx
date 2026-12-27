import type { SeatingPlan, SeatingTable } from '@soirely/api-client';
import { isRoundShape } from '@soirely/domain';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';

import { SECTION_INK } from '../../components/seating/SeatingMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { pictureOf } from './seatingRoomPicture.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { type Sizes, landmarkName } from './seatingRoomWords.ts';

const FONT = 'InstrumentSans-SemiBold';

function Table({
  table,
  ink,
  lit,
  scale,
}: {
  table: SeatingTable;
  ink: string;
  lit: boolean | null;
  scale: number;
}) {
  const look = {
    fill: lit === true ? tokens.colorAccentTint : `${ink}24`,
    stroke: lit === true ? tokens.colorAccent : ink,
    strokeWidth: lit === true ? 2.5 : 1.5,
  };
  const [x, y] = [table.xCm * scale, table.yCm * scale];
  const [wide, long] = [table.widthCm * scale, table.lengthCm * scale];
  const radius = wide / 2;
  const number = /\d+$/u.exec(table.name)?.[0];

  return (
    <G opacity={lit === false ? 0.4 : 1}>
      {isRoundShape(table.shape) ? (
        <Circle cx={x} cy={y} r={radius} {...look} />
      ) : (
        <Rect
          x={x - wide / 2}
          y={y - Math.max(long, 9) / 2}
          width={wide}
          height={Math.max(long, 9)}
          rx={3}
          transform={`rotate(${table.rotation} ${x} ${y})`}
          {...look}
        />
      )}
      {isRoundShape(table.shape) && radius >= 9.5 && number != null && (
        <SvgText
          x={x}
          y={y + 4.2}
          textAnchor="middle"
          fontFamily={FONT}
          fontSize={12}
          fill={tokens.colorInk}
        >
          {number}
        </SvgText>
      )}
    </G>
  );
}

/** The room as one picture: nothing on it moves, seats or takes a press. `fits` are the places lit while somebody is picked. */
export function RoomPicture({
  plan,
  fits,
  sizes,
}: {
  plan: SeatingPlan;
  fits: readonly string[] | null;
  sizes: Sizes;
}) {
  const { t, language } = useSpeech();
  const [across, setAcross] = useState(0);
  const { scale, width, height, features } = pictureOf(plan, across);
  const size = { width: sizes.shown(plan.widthCm), roomLength: sizes.shown(plan.lengthCm) };
  const named = plan.roomName != null;
  const described = [
    t(named ? 'seating.roomGroup' : 'seating.roomGroupUnnamed', { name: plan.roomName, ...size }),
    ...plan.features.map((feature) => landmarkName(language, feature)),
  ].join(', ');
  const inkOf = ({ sectionId }: SeatingTable) => {
    const colour = plan.sections.find(({ id }) => id === sectionId)?.colour;

    return colour == null ? tokens.seatEdge : SECTION_INK[colour];
  };

  return (
    <View
      style={styles.inset}
      accessible
      accessibilityRole="image"
      accessibilityLabel={described}
      testID="demo.seatingRoom.picture"
    >
      <View style={styles.across} onLayout={(event) => setAcross(event.nativeEvent.layout.width)}>
        {across > 0 && (
          <Svg width={width} height={height}>
            <Rect
              x={0.75}
              y={0.75}
              width={width - 1.5}
              height={height - 1.5}
              rx={6}
              fill={tokens.colorCard}
              stroke={BOARD.colorLine}
              strokeWidth={1.5}
            />
            {features.map(({ feature, box, names }) =>
              feature.kind === 'exit' ? (
                <Rect key={feature.id} {...box} rx={1} fill={tokens.colorInk} />
              ) : (
                <G key={feature.id}>
                  <Rect
                    {...box}
                    rx={2}
                    fill={tokens.colorInset}
                    stroke={tokens.colorInk}
                    strokeWidth={1}
                  />
                  {names && (
                    <SvgText
                      x={box.x + box.width / 2}
                      y={box.y + box.height / 2 + 4.2}
                      textAnchor="middle"
                      fontFamily={FONT}
                      fontSize={12}
                      fill={tokens.colorInk}
                    >
                      {landmarkName(language, feature)}
                    </SvgText>
                  )}
                </G>
              ),
            )}
            {plan.tables.map((table) => (
              <Table
                key={table.id}
                table={table}
                ink={inkOf(table)}
                lit={fits == null ? null : fits.includes(table.id)}
                scale={scale}
              />
            ))}
          </Svg>
        )}
      </View>
      <Words size={13} line={1.4} ink={tokens.colorInkSecondary} figures style={styles.centred}>
        {t(named ? 'seating.roomLine' : 'seating.roomLineUnnamed', {
          name: plan.roomName,
          ...size,
        })}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  inset: {
    gap: 6,
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 10,
    borderRadius: 20,
    backgroundColor: tokens.colorInset,
  },
  across: { alignItems: 'center' },
  centred: { textAlign: 'center' },
});

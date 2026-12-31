import type { SeatingPlan } from '@soirely/api-client';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';

import { SECTION_INK } from '../../components/seating/SeatingMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { type Picture, pictureOf } from './seatingRoomPicture.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { type Sizes, landmarkName } from './seatingRoomWords.ts';

const FONT = 'InstrumentSans-SemiBold';

function Place({
  item,
  mark,
  ink,
  lit,
}: Picture['places'][number] & { ink: string; lit: boolean | null }) {
  const look = {
    fill: lit === true ? tokens.colorAccentTint : `${ink}24`,
    stroke: lit === true ? tokens.colorAccent : ink,
    strokeWidth: lit === true ? 2.5 : 1.5,
  };
  const { x, y } = mark;
  const number = item.kind === 'table' ? /\d+$/u.exec(item.one.name)?.[0] : null;

  return (
    <G opacity={lit === false ? 0.4 : 1}>
      {mark.round ? (
        <Circle cx={x} cy={y} r={mark.radius} {...look} />
      ) : (
        <Rect
          x={x - mark.wide / 2}
          y={y - mark.long / 2}
          width={mark.wide}
          height={mark.long}
          rx={3}
          transform={`rotate(${mark.rotation} ${x} ${y})`}
          {...look}
        />
      )}
      {mark.round && mark.radius >= 9.5 && number != null && (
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
  const { width, height, features, places } = pictureOf(plan, across);
  const size = { width: sizes.shown(plan.widthCm), roomLength: sizes.shown(plan.lengthCm) };
  const named = plan.roomName != null;
  const described = [
    t(named ? 'seating.roomGroup' : 'seating.roomGroupUnnamed', { name: plan.roomName, ...size }),
    ...plan.features.map((feature) => landmarkName(language, feature)),
  ].join(', ');
  const inkOf = (sectionId: string | null) => {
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
            {places.map(({ item, mark }) => (
              <Place
                key={item.one.id}
                item={item}
                mark={mark}
                ink={inkOf(item.one.sectionId)}
                lit={fits == null ? null : fits.includes(item.one.id)}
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

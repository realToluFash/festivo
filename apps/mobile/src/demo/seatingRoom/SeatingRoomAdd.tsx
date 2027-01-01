import { TABLE_DEFAULTS, TABLE_SHAPES, type TableShape } from '@soirely/api-client';
import { Pressable, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { BareShapeTile } from '../../components/seating/SeatingMarks.tsx';
import { tableSizeText } from '../../kit/seatingArrange.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import type { Act, Floor, Sheet as SheetOf } from './seatingRoomFlow.ts';
import { INK2, MARKED, OfflineLine, Rule, TickDisc, shared } from './SeatingRoomParts.tsx';
import { Sheet } from './SeatingRoomSheet.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { story, tied } from './seatingRoomWords.ts';

const SHAPE_WORD: Record<TableShape, string> = {
  round: 'seating.shapeRound',
  rectangular: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
};

export function AddSheet({
  floor,
  sheet,
  act,
}: {
  floor: Floor;
  sheet: Extract<SheetOf, { kind: 'add' }>;
  act: (act: Act) => void;
}) {
  const { t } = useSpeech();
  const { online, sending } = floor;
  const { failed, noFit } = sheet;
  const adding = sending?.save.kind === 'table' ? sending.save.shape : null;
  const lost = failed?.save.kind === 'table' ? failed.save.shape : null;
  useReadOut(adding == null ? null : t('seating.addTable'), { quietAtMount: true });

  return (
    <Sheet
      title={t('seating.addTable')}
      back={t('seating.cancel')}
      onClose={() => act({ act: 'close' })}
      testID="demo.seatingRoom.add"
    >
      {!online && <OfflineLine />}
      {online && noFit && (
        <Notice kind="fail" words={story(t, 'noFit')} testID="demo.seatingRoom.add.noFit" />
      )}
      {online && failed != null && adding == null && (
        <Notice
          kind="fail"
          words={t('seating.notSaved')}
          actions={[
            {
              label: t('seating.tryAgain'),
              onPress: () => act({ act: 'retry' }),
              testID: 'demo.seatingRoom.add.retry',
            },
          ]}
          testID="demo.seatingRoom.add.failed"
        />
      )}
      <View style={[shared.card, styles.card]}>
        {TABLE_SHAPES.map((shape, index) => (
          <View key={shape}>
            {index > 0 && <Rule inset={72} />}
            <ShapeRow
              shape={shape}
              system={floor.system}
              marked={shape === lost || shape === adding}
              busy={sending != null}
              off={!online}
              onPress={() => act({ act: 'add', shape })}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

function ShapeRow({
  shape,
  system,
  marked,
  busy,
  off,
  onPress,
}: {
  shape: TableShape;
  system: Floor['system'];
  marked: boolean;
  busy: boolean;
  off: boolean;
  onPress: () => void;
}) {
  const { t, language } = useSpeech();
  const stacked = useStacked();
  const mark = useMarkSize(20);
  const { seats, widthCm, lengthCm } = TABLE_DEFAULTS[shape];
  const name = t(SHAPE_WORD[shape]);
  const size = tableSizeText(t, language, { shape, widthCm, lengthCm }, system);
  const places = t(shape === 'cocktail' ? 'seating.placesCount' : 'seating.seatsCount', {
    count: seats,
  });

  return (
    <Pressable
      onPress={onPress}
      disabled={busy || off}
      style={({ pressed }) => [
        styles.row,
        marked && MARKED,
        pressed && shared.pressed,
        off && styles.off,
      ]}
      accessibilityRole="button"
      accessibilityLabel={t('seating.addMenuLine', { shape: name, size, seats: places })}
      accessibilityState={{ disabled: busy || off, selected: marked }}
      testID={`demo.seatingRoom.add.${shape}`}
    >
      {!stacked && (
        <BareShapeTile shape={shape} side={44} ink={marked ? tokens.colorAccent : INK2} />
      )}
      <View style={[shared.grow, styles.words]}>
        <Words size={17} weight="semibold">
          {name}
        </Words>
        <Words size={15} ink={INK2} figures>
          {tied(`${size} · ${places}`)}
        </Words>
      </View>
      {marked ? (
        <TickDisc />
      ) : (
        <KitMark name="plus" size={mark} ink={tokens.colorAccent} weight={2.4} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  off: { opacity: 0.45 },
  words: { gap: 2 },
});

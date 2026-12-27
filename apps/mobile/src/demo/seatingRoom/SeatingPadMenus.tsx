import {
  type SeatingPlan,
  TABLE_DEFAULTS,
  TABLE_SHAPES,
  type TableShape,
} from '@soirely/api-client';
import { View } from 'react-native';

import { SeatIcon } from '../../components/seating/SeatingMarks.tsx';
import { tableSizeText } from '../../kit/seatingArrange.ts';
import type { Size } from '../../kit/seatingRoom.ts';
import { useMarkSize } from '../overviewStages/StageMarks.tsx';
import { type Pad, type Step, canChange } from './seatingPad.ts';
import type { Beside } from './seatingPadBeside.ts';
import {
  ActRow,
  Hair,
  PickRow,
  PopLabel,
  Popover,
  Swatch,
  usePopoverWide,
} from './SeatingPadPopover.tsx';
import { KeyRows } from './SeatingPadTools.tsx';
import { sectionChoices, showCounts } from './seatingRoomFilter.ts';
import { INK2 } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { story } from './seatingRoomWords.ts';

const [ADD_WIDE, FILTER_WIDE, KEY_WIDE] = [300, 288, 248];
const ROW_SEATS = 10;

interface MenuProps {
  pad: Pad;
  plan: SeatingPlan;
  place: (size: Size) => Beside | null;
  act: (step: Step) => void;
}

const SHAPE_WORD: Record<TableShape, string> = {
  round: 'seating.shapeRound',
  rectangular: 'seating.shapeRectangular',
  head: 'seating.shapeHead',
  cocktail: 'seating.shapeCocktail',
};

function Shape({ shape }: { shape: TableShape | 'row' | 'seat' }) {
  return <SeatIcon shape={shape} size={useMarkSize(18)} ink={INK2} />;
}

const shut = (act: MenuProps['act']) => () => act({ pad: 'shut' });

/** Each with the size and the seats it starts with. */
export function AddMenu({ pad, place, act }: Omit<MenuProps, 'plan'>) {
  const { t, language } = useSpeech();
  const off = !canChange(pad);
  const add = (what: TableShape | 'row' | 'seat') => () => act({ pad: 'add', what });

  return (
    <Popover
      wide={usePopoverWide(ADD_WIDE)}
      place={place}
      label={t('account.add')}
      onShut={shut(act)}
      testID="demo.seatingPad.addMenu"
    >
      <View accessibilityRole="menu" style={{ paddingBottom: FOOT }}>
        <PopLabel>{t('seating.addTable')}</PopLabel>
        {TABLE_SHAPES.map((shape) => {
          const { seats, widthCm, lengthCm } = TABLE_DEFAULTS[shape];
          const size = tableSizeText(t, language, { shape, widthCm, lengthCm }, pad.floor.system);
          const places = t(shape === 'cocktail' ? 'seating.placesCount' : 'seating.seatsCount', {
            count: seats,
          });

          return (
            <ActRow
              key={shape}
              label={t(SHAPE_WORD[shape])}
              lead={<Shape shape={shape} />}
              sub={`${size} · ${places}`}
              off={off}
              onPress={add(shape)}
              testID={`demo.seatingPad.add.${shape}`}
            />
          );
        })}
        <Hair />
        <ActRow
          label={t('seating.addRow')}
          lead={<Shape shape="row" />}
          sub={t('seating.seatsCount', { count: ROW_SEATS })}
          off={off}
          onPress={add('row')}
          testID="demo.seatingPad.add.row"
        />
        <ActRow
          label={t('seating.addSeat')}
          lead={<Shape shape="seat" />}
          off={off}
          onPress={add('seat')}
          testID="demo.seatingPad.add.seat"
        />
      </View>
    </Popover>
  );
}

const SHOWS = [
  ['all', 'seating.listAll'],
  ['space', 'seating.listWithSpace'],
  ['full', 'seating.listFull'],
] as const;

/** One filter for the three views. The first three counts follow the section that is chosen. */
export function FilterMenu({ pad, plan, place, act }: MenuProps) {
  const { t } = useSpeech();
  const { show, section } = pad.shows;
  const counts = showCounts(plan, section);
  const all = showCounts(plan, null).all;
  const number = (n: number) => t('seating.trayCount', { n });

  return (
    <Popover
      wide={usePopoverWide(FILTER_WIDE)}
      place={place}
      label={t('eventMessages.who.filter')}
      onShut={shut(act)}
      testID="demo.seatingPad.filterMenu"
    >
      <View style={{ paddingBottom: FOOT }}>
        <PopLabel>{t('calendar.show')}</PopLabel>
        <View accessibilityRole="radiogroup">
          {SHOWS.map(([key, word]) => (
            <PickRow
              key={key}
              label={t(word)}
              count={number(counts[key])}
              on={key === show}
              onPress={() => act({ pad: 'shows', shows: { show: key } })}
              testID={`demo.seatingPad.filter.${key}`}
            />
          ))}
        </View>
        <Hair />
        <PopLabel>{t('seating.section')}</PopLabel>
        <View accessibilityRole="radiogroup">
          <PickRow
            label={t('seating.allSections')}
            count={number(all)}
            on={section == null}
            onPress={() => act({ pad: 'shows', shows: { section: null } })}
            testID="demo.seatingPad.filter.section.all"
          />
          {sectionChoices(plan).map(({ id, name, colour, count }) => (
            <PickRow
              key={id}
              label={name ?? t('seating.noSection')}
              count={number(count)}
              on={id === section}
              lead={<Swatch colour={colour} />}
              onPress={() => act({ pad: 'shows', shows: { section: id } })}
              testID={`demo.seatingPad.filter.section.${id}`}
            />
          ))}
        </View>
      </View>
    </Popover>
  );
}

export function KeyCard({ plan, place, act }: Omit<MenuProps, 'pad'>) {
  const { t } = useSpeech();

  return (
    <Popover
      wide={usePopoverWide(KEY_WIDE)}
      place={place}
      label={story(t, 'seatsInRoom')}
      onShut={shut(act)}
      testID="demo.seatingPad.keyCard"
    >
      <KeyRows plan={plan} />
    </Popover>
  );
}

const FOOT = 6;

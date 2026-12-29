import type { SeatingChair, SeatingPlan } from '@soirely/api-client';
import { type FloorItem, seatingName } from '@soirely/domain';

import { useReadOut } from '../../components/ReadOut.tsx';
import type { ListRow } from '../../kit/seatingList.ts';
import type { Size } from '../../kit/seatingRoom.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { useArrival } from '../layerHooks.ts';
import { type Pad, type Step, canChange } from './seatingPad.ts';
import type { Beside } from './seatingPadBeside.ts';
import { ActRow, Hair, PopHead, Popover, usePopoverWide } from './SeatingPadPopover.tsx';
import { type ChairHere, STATE_WORD } from './seatingPadSaid.ts';
import { chairsIn } from './seatingRoomChairs.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { type Say, spaceWords, story } from './seatingRoomWords.ts';

const WIDE = { taken: 248, empty: 264, unusable: 264, held: 200 } as const;

interface ActsProps {
  pad: Pad;
  chair: SeatingChair;
  item: FloorItem;
  here: ChairHere;
  act: (step: Step) => void;
}

/** What can be done with one chair, for somebody who manages seating. A held one has nothing: its guest's companion has no name yet. */
export function ChairActs({ pad, chair, item, here, act }: ActsProps) {
  const { t } = useSpeech();
  const { state, guest, space } = here;
  const off = !canChange(pad);
  const mark = (
    <ActRow
      label={t(state === 'unusable' ? 'seating.markUsable' : 'seating.markUnusable')}
      glyph={state === 'unusable' ? 'tick' : 'x'}
      off={off}
      onPress={() => act({ pad: 'mark', chair })}
      testID="demo.seatingPad.chair.mark"
    />
  );
  const converts = item.kind === 'table' && item.one.shape !== 'cocktail' && (
    <ActRow
      label={story(t, space ? 'chairBack' : 'makeSpace')}
      off={off}
      onPress={() => act({ pad: 'space', chair })}
      testID="demo.seatingPad.chair.space"
    />
  );
  if (state === 'unusable') return mark;
  if (state === 'empty')
    return (
      <>
        <ActRow
          label={story(t, 'seatAGuest')}
          glyph="users"
          sub={story(t, 'chooseHere')}
          off={off}
          onPress={() => act({ pad: 'seatAGuest', chair })}
          testID="demo.seatingPad.chair.seat"
        />
        {converts}
        {mark}
      </>
    );
  if (state !== 'taken' || guest == null) return null;
  const name = seatingName(t, guest);

  return (
    <>
      <ActRow
        label={t('seating.unseat')}
        glyph="userX"
        sub={story(t, 'guestGoesBack', { name })}
        off={off}
        onPress={() => act({ act: 'unseat', guestId: guest.id })}
        testID="demo.seatingPad.chair.unseat"
      />
      <ActRow
        label={t('seating.moveTo')}
        said={t('seating.moveWho', { name })}
        glyph="arrow"
        off={off}
        onPress={() => act({ act: 'move', guestId: guest.id })}
        testID="demo.seatingPad.chair.move"
      />
      <ActRow
        label={t('seating.swap')}
        glyph="updown"
        off={off}
        onPress={() => act({ act: 'move', guestId: guest.id })}
        testID="demo.seatingPad.chair.swap"
      />
      {converts}
    </>
  );
}

function lineOf(t: Say, { state, guest, space }: ChairHere): string {
  return spaceWords(
    t,
    space,
    state === 'taken' && guest != null
      ? t('seating.takenBy', { name: seatingName(t, guest) })
      : t(STATE_WORD[state]),
  );
}

export function ChairPopover({
  pad,
  plan,
  row,
  chair,
  place,
  waits,
  act,
}: {
  pad: Pad;
  plan: SeatingPlan;
  row: ListRow;
  chair: SeatingChair;
  place: (size: Size) => Beside | null;
  waits: boolean;
  act: (step: Step) => void;
}) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const here = chairsIn(plan, row.item).find(({ seat }) => seat === chair.seat);
  const wide = usePopoverWide(WIDE[here?.state ?? 'empty']);
  const line = here == null ? null : lineOf(t, here);
  useReadOut(line, { quietAtMount: true });
  if (here == null) return null;
  const title =
    row.item.kind === 'seat'
      ? placeName(t, row)
      : t('seating.chairTitle', { name: placeName(t, row), n: chair.seat });

  return (
    <Popover
      wide={wide}
      place={place}
      waits={waits}
      onShut={() => act({ pad: 'shut' })}
      testID="demo.seatingPad.chairMenu"
    >
      <PopHead titleRef={heading} title={title} line={line} />
      {pad.floor.may.manageSeating && here.state !== 'held' && (
        <>
          <Hair />
          <ChairActs pad={pad} chair={chair} item={row.item} here={here} act={act} />
        </>
      )}
    </Popover>
  );
}

import type { SeatingChair, SeatingPlan } from '@soirely/api-client';
import { seatingName } from '@soirely/domain';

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
import { story } from './seatingRoomWords.ts';

const WIDE = { taken: 248, empty: 264, unusable: 264, held: 200 } as const;

interface ActsProps {
  pad: Pad;
  chair: SeatingChair;
  here: ChairHere;
  act: (step: Step) => void;
  onElse: (what: string) => void;
}

/** What can be done with one chair, for somebody who manages seating. A held one has nothing: its guest's companion has no name yet. */
export function ChairActs({ pad, chair, here, act, onElse }: ActsProps) {
  const { t } = useSpeech();
  const { state, guest } = here;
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
        {chair.kind === 'table' && (
          <ActRow
            label={story(t, 'makeSpace')}
            off={off}
            onPress={() => onElse(story(t, 'makeSpace'))}
            testID="demo.seatingPad.chair.space"
          />
        )}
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
    </>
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
  onElse,
}: {
  pad: Pad;
  plan: SeatingPlan;
  row: ListRow;
  chair: SeatingChair;
  place: (size: Size) => Beside | null;
  waits: boolean;
  act: (step: Step) => void;
  onElse: (what: string) => void;
}) {
  const { t } = useSpeech();
  const heading = useArrival(false);
  const here = chairsIn(plan, row.item).find(({ seat }) => seat === chair.seat);
  const wide = usePopoverWide(WIDE[here?.state ?? 'empty']);
  if (here == null) return null;
  const { state, guest } = here;
  const title =
    row.item.kind === 'seat'
      ? placeName(t, row)
      : t('seating.chairTitle', { name: placeName(t, row), n: chair.seat });

  return (
    <Popover
      wide={wide}
      place={place}
      waits={waits}
      label={title}
      onShut={() => act({ pad: 'shut' })}
      testID="demo.seatingPad.chairMenu"
    >
      <PopHead
        titleRef={heading}
        title={title}
        line={
          state === 'taken' && guest != null
            ? t('seating.takenBy', { name: seatingName(t, guest) })
            : t(STATE_WORD[state])
        }
      />
      {pad.floor.may.manageSeating && state !== 'held' && (
        <>
          <Hair />
          <ChairActs pad={pad} chair={chair} here={here} act={act} onElse={onElse} />
        </>
      )}
    </Popover>
  );
}

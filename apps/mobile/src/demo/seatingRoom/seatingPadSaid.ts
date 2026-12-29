import type { SeatingPlan } from '@soirely/api-client';
import { type ChairState, seatingName } from '@soirely/domain';

import type { ListRow } from '../../kit/seatingList.ts';
import { placeName, placeOccupancySaid, sectionWords } from '../../kit/seatingWords.ts';
import type { chairsIn } from './seatingRoomChairs.ts';
import { type PlaceFilter, showCounts } from './seatingRoomFilter.ts';
import { chairsOf } from './seatingRoomRows.ts';
import { type Say, spaceWords, story } from './seatingRoomWords.ts';

export type ChairHere = ReturnType<typeof chairsIn>[number];

export const STATE_WORD: Record<ChairState, string> = {
  taken: 'seating.taken',
  held: 'seating.held',
  empty: 'seating.empty',
  unusable: 'seating.unusable',
};

/** Who is in a chair, or what it is. */
export function chairWord(t: Say, chair: ChairHere): string {
  const { state, guest, space } = chair;

  return spaceWords(
    t,
    space,
    state === 'taken' && guest != null ? seatingName(t, guest) : t(STATE_WORD[state]),
  );
}

export function chairSaid(t: Say, row: ListRow, chair: ChairHere): string {
  const word = chairWord(t, chair);
  if (row.item.kind === 'seat') return `${placeName(t, row)}, ${word}`;

  return `${placeName(t, row)}, ${t('seating.seatSaid', { seat: chair.seat, state: word })}`;
}

/** With its section, which the room shows by colour alone. */
export function placeSaid(t: Say, plan: SeatingPlan, row: ListRow): string {
  const { taken } = row;
  const said = placeOccupancySaid(t, placeName(t, row), { taken, seats: chairsOf(row) });

  return row.item.one.sectionId == null ? said : `${said}, ${sectionWords(t, plan, row)}`;
}

/** Why Tables or List has nothing to show: the whole room's words are untrue of one section. */
export function nothingSaid(t: Say, plan: SeatingPlan, { show, section }: PlaceFilter): string {
  if (section == null) return t(show === 'space' ? 'seating.everyFull' : 'seating.nothingFull');
  if (showCounts(plan, section).all === 0) return story(t, 'sectionEmpty');

  return story(t, show === 'space' ? 'sectionNoSpace' : 'sectionNoneFull');
}

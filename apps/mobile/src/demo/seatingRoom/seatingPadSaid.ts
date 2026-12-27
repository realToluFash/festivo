import type { SeatingPlan } from '@soirely/api-client';
import { type ChairState, seatingName } from '@soirely/domain';

import type { ListRow } from '../../kit/seatingList.ts';
import { placeName, placeOccupancySaid, sectionWords } from '../../kit/seatingWords.ts';
import type { chairsIn } from './seatingRoomChairs.ts';
import { chairsOf } from './seatingRoomRows.ts';
import type { Say } from './seatingRoomWords.ts';

export type ChairHere = ReturnType<typeof chairsIn>[number];

export const STATE_WORD: Record<ChairState, string> = {
  taken: 'seating.taken',
  held: 'seating.held',
  empty: 'seating.empty',
  unusable: 'seating.unusable',
};

/** Who is in a chair, or what it is. */
export function chairWord(t: Say, { state, guest }: ChairHere): string {
  return state === 'taken' && guest != null ? seatingName(t, guest) : t(STATE_WORD[state]);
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

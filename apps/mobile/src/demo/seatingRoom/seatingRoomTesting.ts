import type { SeatingPlan } from '@soirely/api-client';
import { guestOf } from '@soirely/domain';

import { type Answer, type Done, type Placement, seatGuest } from './seatingRoomRules.ts';
import { guestId } from './seatingRoomSample.ts';

export function ok(answer: Answer): Done {
  if (answer.kind !== 'done') throw new Error(`refused: ${answer.kind}`);

  return answer;
}

export const placing = (name: string, placeId: string, chair: number | null = null): Placement => ({
  guestId: guestId(name),
  placeId,
  chair,
  alone: false,
});
export const seat = (
  plan: SeatingPlan,
  name: string,
  placeId: string,
  chair: number | null = null,
) => ok(seatGuest(plan, placing(name, placeId, chair))).plan;
export const seatOf = (plan: SeatingPlan, name: string) => {
  const at = guestOf(plan, guestId(name))?.seat;

  return at == null ? null : `${at.id} ${at.seat}`;
};

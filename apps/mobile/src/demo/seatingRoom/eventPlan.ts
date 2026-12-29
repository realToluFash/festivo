import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';

import { type Guest, stateOf } from '../guestList/guestListRules.ts';
import type { Seat } from '../guestPage/guestPageRules.ts';
import { rowOf } from './seatingRoomRows.ts';
import { settled } from './seatingRoomRules.ts';
import { WEDDING } from './seatingRoomSample.ts';

export type Seats = ReadonlyMap<string, Seat>;

function seatingGuests(guests: readonly Guest[]): SeatingGuest[] {
  return guests
    .flatMap((guest) => {
      const reply = stateOf(guest);
      if (reply === 'notComing' || reply === 'notYetInvited') return [];
      const lead = {
        id: guest.id,
        fullName: guest.name as string | null,
        household: null as string | null,
        leadId: null as string | null,
        reply,
        groupId: guest.group,
        groupName: guest.group,
        seat: null,
      };
      const companions = guest.companions
        .filter((one) => one.away !== true)
        .map(({ id, name }) => ({
          ...lead,
          id,
          fullName: name,
          household: name == null ? guest.name : null,
          leadId: guest.id,
        }));

      return [lead, ...companions];
    })
    .map((guest, at) => ({ ...guest, position: at + 1 }));
}

/** The plan with the list as it now is. A chair goes free when who sat in it is no longer coming or has gone. */
export function withGuests(plan: SeatingPlan, guests: readonly Guest[]): SeatingPlan {
  const chairs = new Map(plan.guests.map(({ id, seat }) => [id, seat]));

  return settled({
    ...plan,
    guests: seatingGuests(guests).map((guest) => ({
      ...guest,
      seat: chairs.get(guest.id) ?? null,
    })),
  });
}

/** The room the boards draw, with an event's own guests in the chairs its pages say. */
export function planFor(guests: readonly Guest[], seats: Seats): SeatingPlan {
  const tables = new Map(WEDDING.tables.map(({ id, name }) => [name, id]));

  return settled({
    ...WEDDING,
    guests: seatingGuests(guests).map((guest) => {
      const at = seats.get(guest.id);
      if (at == null) return guest;
      const id = tables.get(at.table);
      if (id == null) throw new Error(`the drawn room has no ${at.table}`);

      return { ...guest, seat: { kind: 'table', id, seat: at.seat } };
    }),
  });
}

export function seatsAt(plan: SeatingPlan): Seats {
  return new Map(
    plan.guests.flatMap(({ id, seat }) => {
      const row = seat == null ? null : rowOf(plan, seat.id);
      if (seat == null || row == null) return [];
      const { item } = row;
      const section = plan.sections.find((one) => one.id === item.one.sectionId)?.name ?? null;
      const table = item.kind === 'row' ? item.one.label : item.one.name;

      return [[id, { table, seat: seat.seat, section, row }] as const];
    }),
  );
}

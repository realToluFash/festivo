import type { ZoneRow } from '@soirely/domain';

import { instantOf, wallOf } from './EventsModel.ts';

export interface Wall {
  date: string;
  time: string;
}

function usable(wall: Wall | null): wall is Wall {
  return wall != null && /^\d{4}-\d{2}-\d{2}$/.test(wall.date) && /^\d{2}:\d{2}$/.test(wall.time);
}

/** "-04:00": the zone's offset at the instant the form would save for that wall time in that zone. */
export function offsetAt(zone: string, wall: Wall): string {
  const at = instantOf(wall.date, wall.time, zone);
  const seen = wallOf(at, zone);
  const minutes = Math.round(
    (Date.parse(`${seen.date}T${seen.time}:00Z`) - Date.parse(at)) / 60000,
  );
  const size = Math.abs(minutes);
  const pad = (n: number) => String(n).padStart(2, '0');

  return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

/** The event zone list at the draft's start (sc-190508, 18 Dec): each row's offset in its own zone then; with no usable start, the list's own offset, today's, as Account shows it. */
export function zonesAtStart(rows: readonly ZoneRow[], start: Wall | null): readonly ZoneRow[] {
  if (!usable(start)) return rows;

  return rows.map((row) => ({ ...row, offset: offsetAt(row.id, start) }));
}

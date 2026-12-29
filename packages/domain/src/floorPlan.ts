import type {
  ProposalOutcome,
  ProposedRoom,
  RoomAccepted,
  RoomAdded,
  RoomLeftOut,
  RoomPart,
} from '@soirely/api-client';

export type FloorRowAt = 'pending' | 'added' | 'discarded' | 'refused';

export interface FloorRow {
  part: RoomPart;
  at: FloorRowAt;
  /** Why the last Accept refused it alone, in the reader's words. */
  why?: string;
  /** The item its Accept added, as Undo names it. */
  added?: RoomAdded;
}

/** The room read from one floor plan (sc-3996), kept in the asker's conversation on this device, never the event's. */
export interface FloorCard {
  interactionId: string;
  callId: string;
  file: string;
  rows: readonly FloorRow[];
  leftOut: readonly RoomLeftOut[];
  charged: { credits: number; creditsLeft: number };
  recorded: ProposalOutcome | null;
}

export const FLOOR_UNDO_MS = 10_000;

export function floorCardOf(
  turn: { interactionId: string; callId: string; file: string },
  room: ProposedRoom,
): FloorCard {
  return {
    ...turn,
    rows: room.parts.map((part) => ({ part, at: 'pending' })),
    leftOut: room.leftOut,
    charged: room.charged,
    recorded: null,
  };
}

/** Neither added nor discarded: an item refused alone can still be accepted, so it counts. */
export function isOpenFloorRow(row: FloorRow): boolean {
  return row.at === 'pending' || row.at === 'refused';
}

export function openFloorRows(card: FloorCard | null): readonly FloorRow[] {
  return card?.rows.filter(isOpenFloorRow) ?? [];
}

/** Whether the file showed no table and no feature, so there is no proposal to draw. */
export function isNothingSeen(card: FloorCard): boolean {
  return card.rows.length === 0 && card.leftOut.length === 0;
}

export function floorCounts(rows: readonly FloorRow[]): {
  tables: number;
  seats: number;
  features: number;
} {
  const tables = rows.flatMap(({ part }) => (part.item === 'table' ? [part] : []));

  return {
    tables: tables.length,
    seats: tables.reduce((sum, part) => sum + part.seats, 0),
    features: rows.length - tables.length,
  };
}

function withRows(card: FloorCard, change: (row: FloorRow) => FloorRow): FloorCard {
  return { ...card, rows: card.rows.map(change) };
}

export function acceptedFloorRows(
  card: FloorCard,
  done: Pick<RoomAccepted, 'added' | 'refused'>,
): FloorCard {
  return withRows(card, (row) => {
    const added = done.added.find((one) => one.key === row.part.key);
    if (added != null) {
      const { kind, id, version } = added;

      return { part: row.part, at: 'added', added: { kind, id, version } };
    }
    const refused = done.refused.find((one) => one.key === row.part.key);

    return refused == null ? row : { part: row.part, at: 'refused', why: refused.reason };
  });
}

export function undoneFloorRows(card: FloorCard, keys: readonly string[]): FloorCard {
  return withRows(card, (row) =>
    row.at === 'added' && keys.includes(row.part.key) ? { part: row.part, at: 'pending' } : row,
  );
}

/** One open item, or every open one. */
export function discardedFloorRows(card: FloorCard, key: string | null): FloorCard {
  return withRows(card, (row) =>
    isOpenFloorRow(row) && (key == null || row.part.key === key)
      ? { part: row.part, at: 'discarded' }
      : row,
  );
}

export function broughtBackFloorRow(card: FloorCard, key: string): FloorCard {
  return withRows(card, (row) =>
    row.at === 'discarded' && row.part.key === key ? { part: row.part, at: 'pending' } : row,
  );
}

/** Null while an item is still to decide, and for a card that proposed nothing; every open item refused, with none added, is stale-refused until it is accepted or discarded. */
export function settledFloorOutcome(card: FloorCard): ProposalOutcome | null {
  if (card.rows.length === 0 || card.rows.some((row) => row.at === 'pending')) return null;
  const added = card.rows.filter((row) => row.at === 'added').length;
  const refused = card.rows.some((row) => row.at === 'refused');

  if (added === card.rows.length) return 'accepted';
  if (added > 0) return refused ? null : 'partly_accepted';
  return refused ? 'stale_refused' : 'discarded';
}

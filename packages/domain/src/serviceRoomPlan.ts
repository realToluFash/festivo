import {
  type FloorRead,
  type FloorTable,
  type FloorWord,
  type RoomAlertRead,
  floorTables,
  inFloorOrder,
} from './serviceFloor.ts';
import type { GuestRequestRead } from './serviceRequests.ts';

/** The room (sc-4026): Plan and List read the same tables, in the plan's order. */
export type RoomView = 'plan' | 'list';

export interface RoomSection {
  id: string;
  name: string;
  people: { id: string; name: string }[];
  tables: FloorTable[];
  behind: boolean;
}

function collator(locale: string): Intl.Collator {
  return new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
}

/** Section by section, by name with numbers by value, then by table within each; tables in no section come last, as a section with no name. */
export function roomSections(floor: FloorRead, locale: string): RoomSection[] {
  const tables = inFloorOrder(floorTables(floor), locale);
  const sections = new Map<string, RoomSection>();

  for (const table of tables) {
    const id = table.section?.id ?? '';
    const section = sections.get(id) ?? {
      id,
      name: table.section?.name ?? '',
      people: [],
      tables: [],
      behind: floor.room?.sections.find((one) => (one.id ?? '') === id)?.behind === true,
    };
    section.tables.push(table);
    for (const person of table.people)
      if (!section.people.some((one) => one.id === person.id))
        section.people.push({ id: person.id, name: person.name });
    sections.set(id, section);
  }

  const order = collator(locale);

  return [...sections.values()].sort(
    (a, b) => Number(a.id === '') - Number(b.id === '') || order.compare(a.name, b.name),
  );
}

/** A table's word on Plan and List (sc-4026): Waiting for a choice (sc-59384) second, after Behind, ahead of every other word. */
export type RoomWord = FloorWord | 'waitingForChoice';

export function roomWord(table: FloorTable): RoomWord {
  if (table.word === 'behind') return 'behind';
  const waits = table.guests.some((guest) => (guest.order?.waitingForChoice?.length ?? 0) > 0);

  return waits ? 'waitingForChoice' : table.word;
}

export function planOrder(sections: readonly RoomSection[]): string[] {
  return sections.flatMap((section) => section.tables.map((table) => table.key));
}

/** Where Tab lands in Plan: the open table, else the one focused last, else the first. */
export function planStop(
  order: readonly string[],
  open: string | null,
  last: string | null,
): string | null {
  if (open != null && order.includes(open)) return open;
  if (last != null && order.includes(last)) return last;

  return order[0] ?? null;
}

/** The table a key moves to in Plan, or null for a key Plan leaves alone; focus stays put at either end. */
export function planStep(order: readonly string[], from: string, key: string): string | null {
  const at = order.indexOf(from);
  if (at < 0) return null;
  const end = order.length - 1;
  const to: Record<string, number> = {
    ArrowRight: Math.min(at + 1, end),
    ArrowDown: Math.min(at + 1, end),
    ArrowLeft: Math.max(at - 1, 0),
    ArrowUp: Math.max(at - 1, 0),
    Home: 0,
    End: end,
  };
  const next = to[key];

  return next == null ? null : (order[next] ?? null);
}

export type RoomSortKey = 'table' | 'section' | 'wait';

export interface RoomSort {
  key: RoomSortKey;
  reversed: boolean;
}

function tableLabel(table: FloorTable): string {
  return table.name ?? table.seats[0] ?? '';
}

/** Table and Section ascending, Wait longest first with no wait last; a second press reverses the whole list. */
export function sortedRows(
  tables: readonly FloorTable[],
  sort: RoomSort,
  locale: string,
): FloorTable[] {
  const order = collator(locale);
  const byTable = (a: FloorTable, b: FloorTable) => order.compare(tableLabel(a), tableLabel(b));
  const compare: Record<RoomSortKey, (a: FloorTable, b: FloorTable) => number> = {
    table: byTable,
    section: (a, b) => order.compare(a.section?.name ?? '', b.section?.name ?? '') || byTable(a, b),
    wait: (a, b) => {
      if (a.wait == null || b.wait == null)
        return Number(a.wait == null) - Number(b.wait == null) || byTable(a, b);

      return b.wait - a.wait || byTable(a, b);
    },
  };
  const rows = [...tables].sort(compare[sort.key]);

  return sort.reversed ? rows.reverse() : rows;
}

export function pressSort(sort: RoomSort, key: RoomSortKey): RoomSort {
  return sort.key === key ? { key, reversed: !sort.reversed } : { key, reversed: false };
}

export function ariaSort(sort: RoomSort, key: RoomSortKey): 'ascending' | 'descending' | 'none' {
  if (sort.key !== key) return 'none';
  const first = key === 'wait' ? 'descending' : 'ascending';
  if (!sort.reversed) return first;

  return first === 'ascending' ? 'descending' : 'ascending';
}

/** The view the page opens on: the one last chosen on this device, but List while there is no plan to draw. */
export function openingView(stored: string | null, hasPlan: boolean): RoomView {
  if (!hasPlan) return 'list';

  return stored === 'list' ? 'list' : 'plan';
}

/** The panel's open requests, oldest first, with the one a request alert went to at the top. */
export function panelRequests(
  requests: readonly GuestRequestRead[],
  top: string | null,
): GuestRequestRead[] {
  const first = requests.filter((one) => one.id === top);

  return [...first, ...requests.filter((one) => one.id !== top)];
}

export function roomAlerts(floor: FloorRead): RoomAlertRead[] {
  return floor.room?.alerts ?? [];
}

export function hasOpenRequest(floor: FloorRead, key: string): boolean {
  return (floor.requests ?? []).some((one) => one.table === key && one.closed == null);
}

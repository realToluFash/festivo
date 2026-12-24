import {
  type FeatureShape,
  type RoomFeatureKind,
  type SectionColour,
  type TableShape,
} from './seating.ts';

/** A section of a layout's room; tables, rows and single seats name it by its place in `sections`. */
export interface LayoutSection {
  name: string;
  colour: SectionColour;
}

export interface LayoutTable {
  name: string;
  section: number | null;
  shape: TableShape;
  seats: number;
  widthCm: number;
  lengthCm: number;
  endSeats: number;
  rotation: number;
  xCm: number;
  yCm: number;
  unusableSeats: number[];
  wheelchairSpaces: number[];
}

export interface LayoutRow {
  label: string;
  section: number | null;
  seats: number;
  spacingCm: number;
  rotation: number;
  xCm: number;
  yCm: number;
  unusableSeats: number[];
}

export interface LayoutSeat {
  name: string;
  section: number | null;
  xCm: number;
  yCm: number;
  unusable: boolean;
}

export interface LayoutFeature {
  kind: RoomFeatureKind;
  name: string | null;
  shape: FeatureShape;
  widthCm: number;
  lengthCm: number;
  rotation: number;
  xCm: number;
  yCm: number;
}

/** What Duplicate event copies of a plan (sc-3593), and nothing of the guests (sc-4718). */
export interface LayoutRoom {
  roomName: string | null;
  widthCm: number;
  lengthCm: number;
  sections: LayoutSection[];
  tables: LayoutTable[];
  rows: LayoutRow[];
  singleSeats: LayoutSeat[];
  features: LayoutFeature[];
}

/** `tables` counts tables only; `seats` counts usable seats at tables, in rows and single seats (sc-4016). */
export interface SeatingLayout {
  id: string;
  name: string;
  tables: number;
  seats: number;
  room: LayoutRoom;
}

export interface SeatingLayouts {
  layouts: SeatingLayout[];
  limit: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRoom(raw: unknown): raw is LayoutRoom {
  return (
    isRecord(raw) &&
    typeof raw.widthCm === 'number' &&
    typeof raw.lengthCm === 'number' &&
    (raw.roomName === null || typeof raw.roomName === 'string') &&
    Array.isArray(raw.sections) &&
    Array.isArray(raw.tables) &&
    Array.isArray(raw.rows) &&
    Array.isArray(raw.singleSeats) &&
    Array.isArray(raw.features)
  );
}

export function asSeatingLayout(raw: unknown): SeatingLayout | null {
  if (!isRecord(raw)) return null;
  const { id, name, tables, seats, room } = raw;

  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof tables !== 'number' ||
    typeof seats !== 'number' ||
    !isRoom(room)
  )
    return null;

  return { id, name, tables, seats, room };
}

export function asSeatingLayouts(raw: unknown): SeatingLayouts | null {
  if (!isRecord(raw) || !Array.isArray(raw.layouts) || typeof raw.limit !== 'number') return null;
  const layouts = raw.layouts.map(asSeatingLayout);

  if (layouts.some((one) => one == null)) return null;

  return { layouts: layouts.filter((one): one is SeatingLayout => one != null), limit: raw.limit };
}

import type { components } from './schema.d.ts';

/** An event's seating plan as the API answers and the hub publishes it (sc-3998, sc-4000, sc-4003). */

export const SECTION_COLOURS = [
  'blue',
  'purple',
  'plum',
  'wine',
  'rose',
  'brown',
  'olive',
  'teal',
] as const;

export type SectionColour = (typeof SECTION_COLOURS)[number];

export type MeasurementSystem = 'metric' | 'us';

/** Generated from the API's App\Enum\TableShape: a fifth spelling fails here, not on a drawing. */
export type TableShape = components['schemas']['TableShape'];

export const TABLE_SHAPES = [
  'round',
  'rectangular',
  'head',
  'cocktail',
] as const satisfies readonly TableShape[];

type EveryShapeListed =
  Exclude<TableShape, (typeof TABLE_SHAPES)[number]> extends never ? true : never;
const everyShapeListed: EveryShapeListed = true;
void everyShapeListed;

/** The API's TableShape::defaults(): a round or cocktail table's width and length are its diameter. */
export const TABLE_DEFAULTS: Record<
  TableShape,
  { widthCm: number; lengthCm: number; seats: number }
> = {
  round: { widthCm: 180, lengthCm: 180, seats: 10 },
  rectangular: { widthCm: 180, lengthCm: 76, seats: 6 },
  head: { widthCm: 240, lengthCm: 76, seats: 4 },
  cocktail: { widthCm: 60, lengthCm: 60, seats: 4 },
};

/** A guest in one of a place's chairs, by seat number from 1 (sc-4013). */
export interface SeatedGuest {
  seat: number;
  guestId: string;
}

export type SeatingPlaceKind = 'table' | 'row' | 'seat';

/** A chair: a table's, a row's or a single seat's (always seat 1). */
export interface SeatingChair {
  kind: SeatingPlaceKind;
  id: string;
  seat: number;
}

export type SeatingReply = 'noReply' | 'coming' | 'maybe';

/** A guest who may be seated: never Not coming or off the list; a companion's reply is their lead's, and `fullName` is null for a companion with no name yet. */
export interface SeatingGuest {
  id: string;
  accessRequest?: string;
  fullName: string | null;
  leadId: string | null;
  /** sc-5223: the named guest of a household coming without them, who is not on the plan's list. */
  household?: string | null;
  position: number;
  reply: SeatingReply;
  groupId: string | null;
  groupName: string | null;
  seat: SeatingChair | null;
}

/** One guest's move in a seating action: `from` and `to` are null for Without a seat. Sent back whole, they are its Undo. */
export interface SeatingMove {
  guestId: string;
  from: SeatingChair | null;
  to: SeatingChair | null;
}

export interface SeatingMoved {
  seating: Seating;
  moves: SeatingMove[];
  /** A party at a table with room but no run of neighbouring free chairs. */
  apart: boolean;
}

export interface SeatingTable {
  id: string;
  name: string;
  sectionId: string | null;
  shape: TableShape;
  seats: number;
  /** A round or cocktail table's diameter, as `lengthCm` is too. */
  widthCm: number;
  lengthCm: number;
  endSeats: number;
  rotation: number;
  /** The table's centre from the room's top left corner. */
  xCm: number;
  yCm: number;
  unusableSeats: number[];
  /** Chairs taken away for a wheelchair (sc-4010): still seats, by seat number from 1. */
  wheelchairSpaces: number[];
  version: number;
  changedBy: string | null;
  seated: SeatedGuest[];
}

export interface SeatingTableChanges {
  name?: string;
  sectionId?: string | null;
  shape?: TableShape;
  seats?: number;
  widthCm?: number;
  lengthCm?: number;
  endSeats?: number;
  rotation?: number;
  unusableSeats?: number[];
  wheelchairSpaces?: number[];
}

/** The six things a room has that hold nobody (sc-4010). */
export const ROOM_FEATURE_KINDS = [
  'stage',
  'dance_floor',
  'bar',
  'exit',
  'pillar',
  'area',
] as const;

export type RoomFeatureKind = (typeof ROOM_FEATURE_KINDS)[number];

export type FeatureShape = 'rectangle' | 'oval';

/** A stage, a bar, an exit: drawn under the furniture, never counted and never seated at (sc-4010). */
export interface RoomFeature {
  id: string;
  kind: RoomFeatureKind;
  /** Always set on an area; null when the host gave another kind none. */
  name: string | null;
  shape: FeatureShape;
  widthCm: number;
  lengthCm: number;
  rotation: number;
  /** The feature's centre from the room's top left corner. */
  xCm: number;
  yCm: number;
  version: number;
  changedBy: string | null;
}

export interface RoomFeatureChanges {
  name?: string | null;
  shape?: FeatureShape;
  widthCm?: number;
  lengthCm?: number;
  rotation?: number;
}

/** The plan after Add to the room, the new feature's id, and whether it landed at the room's centre or the nearest free space. */
export interface RoomFeatureAdded {
  seating: Seating;
  featureId: string;
  atCentre: boolean;
}

/** One item in a Floor plan step: where it goes, and a table's or row's turn and a table's size (sc-5028). */
export interface SeatingArrangement {
  kind: 'table' | 'row' | 'seat' | 'feature';
  id: string;
  version: number;
  xCm: number;
  yCm: number;
  rotation?: number;
  widthCm?: number;
  lengthCm?: number;
}

export interface SeatingArrangementVersion {
  id: string;
  version: number;
}

function arrangementVersions(raw: unknown): SeatingArrangementVersion[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Missing floor plan save versions');

  return raw.map((item) => {
    if (!isRecord(item) || typeof item.id !== 'string' || !isCount(item.version)) {
      throw new Error('Invalid floor plan save version');
    }
    return { id: item.id, version: item.version };
  });
}

export function seatingArrangementSave(raw: unknown) {
  if (!isRecord(raw) || typeof raw.replayed !== 'boolean')
    throw new Error('Invalid floor plan save');
  return { replayed: raw.replayed, versions: arrangementVersions(raw.versions) };
}

export function confirmedSeatingArrangements(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error('Missing floor plan saves');
  const saves = new Map<string, SeatingArrangementVersion[]>();
  for (const save of raw) {
    if (!isRecord(save) || typeof save.token !== 'string')
      throw new Error('Invalid floor plan save');
    saves.set(save.token, arrangementVersions(save.versions));
  }
  return saves;
}

/** A chosen item as a step names it: which one, and the version it was chosen at (sc-4717). */
export interface SeatingItemRef {
  kind: 'table' | 'row' | 'seat';
  id: string;
  version: number;
}

/** A deleted item put back by Undo, as the plan served it: a row's label as `name` (sc-4717). */
export interface SeatingRestoredItem {
  kind: 'table' | 'row' | 'seat';
  name: string;
  sectionId: string | null;
  xCm: number;
  yCm: number;
  shape?: TableShape;
  seats?: number;
  widthCm?: number;
  lengthCm?: number;
  endSeats?: number;
  rotation?: number;
  spacingCm?: number;
  unusableSeats?: number[];
  wheelchairSpaces?: number[];
  unusable?: boolean;
  /** Who the Delete freed from it, back in the chairs they had (sc-57680). */
  guests?: { guestId: string; seat: number }[];
}

/** The plan after a step that made items, and their ids to choose. */
export interface SeatingWithChosen {
  seating: Seating;
  chosen: string[];
}

/** A straight line of numbered seats: seat 1 on the left of a guest sitting in it and facing the front, its number staying with it as the row turns. */
export interface SeatingRow {
  id: string;
  label: string;
  sectionId: string | null;
  seats: number;
  /** Centre to centre. */
  spacingCm: number;
  rotation: number;
  /** The row's centre from the room's top left corner. */
  xCm: number;
  yCm: number;
  unusableSeats: number[];
  version: number;
  changedBy: string | null;
  seated: SeatedGuest[];
}

export interface SeatingRowChanges {
  label?: string;
  sectionId?: string | null;
  seats?: number;
  spacingCm?: number;
  rotation?: number;
  unusableSeats?: number[];
}

/** A seat that belongs to no table: a name as typed, and no number. */
export interface SingleSeat {
  id: string;
  name: string;
  sectionId: string | null;
  xCm: number;
  yCm: number;
  unusable: boolean;
  version: number;
  changedBy: string | null;
  seated: SeatedGuest[];
}

export interface SingleSeatChanges {
  name?: string;
  sectionId?: string | null;
  unusable?: boolean;
}

/** `seats` counts every chair at the tables, in the rows and the single seats. */
export interface SectionContents {
  tables: number;
  rows: number;
  singleSeats: number;
  seats: number;
}

export interface SeatingSection extends SectionContents {
  id: string;
  name: string;
  colour: SectionColour;
  version: number;
}

/** Whether guests see their table on their page, and the day to share by (sc-4022). */
export interface TableSharing {
  /** With the event zone's offset; null while guests see nothing about seating. */
  sharedAt: string | null;
  /** A day in the event's zone. */
  shareBy: string | null;
}

/** Why Auto-seat could not place a party (sc-4019). */
export type LeftOverReason = 'together' | 'apart' | 'exit' | 'wheelchair';

/** Auto-seat's proposal (sc-4019): chairs apart from `seated`, so a proposed chair is free in every count until accepted. */
export interface SeatProposal {
  by: string;
  at: string;
  tables: { tableId: string; changed: boolean; seats: SeatedGuest[] }[];
  leftOver: { guestId: string; size: number; reason: LeftOverReason }[];
}

/** Accept's answer: `refused` names the tables changed since Propose. */
export interface ProposalAccepted extends SeatingMoved {
  accepted: string[];
  refused: string[];
}

export interface SeatingPlan {
  id: string;
  roomName: string | null;
  widthCm: number;
  lengthCm: number;
  version: number;
  changedBy: string | null;
  sharing: TableSharing;
  sections: SeatingSection[];
  tables: SeatingTable[];
  rows: SeatingRow[];
  singleSeats: SingleSeat[];
  features: RoomFeature[];
  withoutSection: SectionContents;
  guests: SeatingGuest[];
  proposal: SeatProposal | null;
  counts: {
    sections: number;
    tables: number;
    rows: number;
    singleSeats: number;
    seatedGuests: number;
  };
}

export interface Seating {
  measurementSystem: MeasurementSystem;
  plan: SeatingPlan | null;
}

export interface SeatingRoom {
  roomName?: string | null;
  widthCm?: number;
  lengthCm?: number;
}

const SECTION_NAME_MAXIMUM = 40;
const SECTIONS_MAXIMUM = 30;
const ROOM_NAME_MAXIMUM = 60;

/** The API's SeatingPlan, SeatingSection, SeatingTable, SeatingRow and SeatingSeat limits, which the forms check before sending */
export const SEATING_LIMITS = {
  roomNameMaximum: ROOM_NAME_MAXIMUM,
  sectionNameMaximum: SECTION_NAME_MAXIMUM,
  sectionsMaximum: SECTIONS_MAXIMUM,
  tableNameMaximum: 30,
  tableSeatsMinimum: 1,
  tableSeatsMaximum: 30,
  tableSizeMinimumCm: 40,
  tableSizeMaximumCm: 1000,
  rotationStep: 15,
  featureSizeMinimumCm: 30,
  featureNameMaximum: 40,
  rowLabelMaximum: 10,
  rowSeatsMinimum: 1,
  rowSeatsMaximum: 60,
  rowSpacingMinimumCm: 40,
  rowSpacingMaximumCm: 100,
  seatNameMaximum: 30,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function asContents(raw: unknown): SectionContents | null {
  if (!isRecord(raw)) return null;
  const { tables, rows, singleSeats, seats } = raw;

  if (!isCount(tables) || !isCount(rows) || !isCount(singleSeats) || !isCount(seats)) return null;

  return { tables, rows, singleSeats, seats };
}

function asSection(raw: unknown): SeatingSection | null {
  if (!isRecord(raw)) return null;
  const { id, name, colour, version } = raw;
  const contents = asContents(raw);

  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    !(SECTION_COLOURS as readonly unknown[]).includes(colour) ||
    !isCount(version) ||
    contents == null
  )
    return null;

  return { id, name, colour: colour as SectionColour, version, ...contents };
}

function asTable(raw: unknown): SeatingTable | null {
  if (!isRecord(raw)) return null;
  const { id, name, sectionId, shape, seats, widthCm, lengthCm, endSeats, rotation, xCm, yCm } =
    raw;
  const { unusableSeats, version, changedBy } = raw;
  const wheelchairSpaces = Array.isArray(raw.wheelchairSpaces) ? raw.wheelchairSpaces : [];

  if (
    !wheelchairSpaces.every(isCount) ||
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    !(sectionId === null || typeof sectionId === 'string') ||
    !(TABLE_SHAPES as readonly unknown[]).includes(shape) ||
    !isCount(seats) ||
    !isCount(widthCm) ||
    !isCount(lengthCm) ||
    !isCount(endSeats) ||
    !isCount(rotation) ||
    !Number.isInteger(xCm) ||
    !Number.isInteger(yCm) ||
    !Array.isArray(unusableSeats) ||
    !unusableSeats.every(isCount) ||
    !isCount(version) ||
    !(changedBy === null || typeof changedBy === 'string')
  )
    return null;

  return {
    id,
    name,
    sectionId,
    shape: shape as TableShape,
    seats,
    widthCm,
    lengthCm,
    endSeats,
    rotation,
    xCm: xCm as number,
    yCm: yCm as number,
    unusableSeats: unusableSeats as number[],
    wheelchairSpaces: wheelchairSpaces as number[],
    version,
    changedBy,
    seated: asSeated(raw.seated),
  };
}

function asFeature(raw: unknown): RoomFeature | null {
  if (!isRecord(raw)) return null;
  const { id, kind, name, shape, widthCm, lengthCm, rotation, xCm, yCm, version, changedBy } = raw;

  if (
    typeof id !== 'string' ||
    !(ROOM_FEATURE_KINDS as readonly unknown[]).includes(kind) ||
    !(name === null || typeof name === 'string') ||
    (shape !== 'rectangle' && shape !== 'oval') ||
    !isCount(widthCm) ||
    !isCount(lengthCm) ||
    !isCount(rotation) ||
    !Number.isInteger(xCm) ||
    !Number.isInteger(yCm) ||
    !isCount(version) ||
    !(changedBy === null || typeof changedBy === 'string')
  )
    return null;

  return {
    id,
    kind: kind as RoomFeatureKind,
    name,
    shape,
    widthCm,
    lengthCm,
    rotation,
    xCm: xCm as number,
    yCm: yCm as number,
    version,
    changedBy,
  };
}

function asRow(raw: unknown): SeatingRow | null {
  if (!isRecord(raw)) return null;
  const { id, label, sectionId, seats, spacingCm, rotation, xCm, yCm } = raw;
  const { unusableSeats, version, changedBy } = raw;

  if (
    typeof id !== 'string' ||
    typeof label !== 'string' ||
    !(sectionId === null || typeof sectionId === 'string') ||
    !isCount(seats) ||
    !isCount(spacingCm) ||
    !isCount(rotation) ||
    !Number.isInteger(xCm) ||
    !Number.isInteger(yCm) ||
    !Array.isArray(unusableSeats) ||
    !unusableSeats.every(isCount) ||
    !isCount(version) ||
    !(changedBy === null || typeof changedBy === 'string')
  )
    return null;

  return {
    id,
    label,
    sectionId,
    seats,
    spacingCm,
    rotation,
    xCm: xCm as number,
    yCm: yCm as number,
    unusableSeats: unusableSeats as number[],
    version,
    changedBy,
    seated: asSeated(raw.seated),
  };
}

function asSingleSeat(raw: unknown): SingleSeat | null {
  if (!isRecord(raw)) return null;
  const { id, name, sectionId, xCm, yCm, unusable, version, changedBy } = raw;

  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    !(sectionId === null || typeof sectionId === 'string') ||
    !Number.isInteger(xCm) ||
    !Number.isInteger(yCm) ||
    typeof unusable !== 'boolean' ||
    !isCount(version) ||
    !(changedBy === null || typeof changedBy === 'string')
  )
    return null;

  return {
    id,
    name,
    sectionId,
    xCm: xCm as number,
    yCm: yCm as number,
    unusable,
    version,
    changedBy,
    seated: asSeated(raw.seated),
  };
}

/** Who sits in a place's chairs; none when a plan predates seating. */
function asSeated(raw: unknown): SeatedGuest[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (one): one is SeatedGuest =>
      isRecord(one) && isCount(one.seat) && typeof one.guestId === 'string',
  );
}

function asChair(raw: unknown): SeatingChair | null {
  if (!isRecord(raw)) return null;
  const { kind, id, seat } = raw;
  if (
    (kind !== 'table' && kind !== 'row' && kind !== 'seat') ||
    typeof id !== 'string' ||
    !isCount(seat)
  )
    return null;
  return { kind, id, seat };
}

function asGuest(raw: unknown): SeatingGuest | null {
  if (!isRecord(raw)) return null;
  const {
    id,
    accessRequest,
    fullName,
    leadId,
    household,
    position,
    reply,
    groupId,
    groupName,
    seat,
  } = raw;
  if (
    typeof id !== 'string' ||
    !(fullName === null || typeof fullName === 'string') ||
    !(leadId === null || typeof leadId === 'string') ||
    !isCount(position) ||
    (reply !== 'noReply' && reply !== 'coming' && reply !== 'maybe') ||
    !(groupId === null || typeof groupId === 'string') ||
    !(groupName === null || typeof groupName === 'string')
  )
    return null;
  return {
    id,
    fullName,
    leadId,
    ...(typeof accessRequest === 'string' && accessRequest !== '' ? { accessRequest } : {}),
    household: typeof household === 'string' ? household : null,
    position,
    reply,
    groupId,
    groupName,
    seat: asChair(seat),
  };
}

function asGuests(raw: unknown): SeatingGuest[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(asGuest).filter((one): one is SeatingGuest => one != null);
}

/** Null for anything but a seating action's answer. */
export function asSeatingMoved(raw: unknown): SeatingMoved | null {
  if (!isRecord(raw) || !Array.isArray(raw.moves)) return null;
  const seating = asSeating(raw.seating);
  const moves: SeatingMove[] = [];
  for (const one of raw.moves) {
    if (!isRecord(one) || typeof one.guestId !== 'string') return null;
    moves.push({ guestId: one.guestId, from: asChair(one.from), to: asChair(one.to) });
  }
  if (seating == null) return null;
  return { seating, moves, apart: raw.apart === true };
}

/** A party Assign table left out: its guest, and the people the party is named by (sc-4025). */
export interface LeftOut {
  guestId: string;
  size: number;
}

export interface TableAssigned extends SeatingMoved {
  noRoom: LeftOut[];
  notComing: LeftOut[];
  /** The table had more free seats when it was chosen than when pressed, and someone was left out. */
  filledUp: boolean;
}

/** Assign table's Undo, and Seat from a list's: `stayed` are the guests whose old chair was taken or removed since, `changed` those whose own seat changed since. */
export interface AssignUndone extends SeatingMoved {
  stayed: string[];
  changed: string[];
}

/** A table of a pasted list as its check showed it (sc-214481): the name it had, and the place each person sat `at`, null for no seat. */
export interface ListedTable {
  tableId: string;
  name: string;
  people: { guestId: string; at: string | null }[];
}

/** What a 409 `seating_list_changed` names; `over` is how many people too many the table now has. */
export type SeatListChange =
  | { kind: 'gone'; tableId: string }
  | { kind: 'renamed'; tableId: string; to: string }
  | { kind: 'filled'; tableId: string; over: number }
  | { kind: 'removed' | 'notComing' | 'unseated'; guestId: string }
  | { kind: 'moved'; guestId: string; to: string };

function asSeatListChange(raw: unknown): SeatListChange | null {
  if (!isRecord(raw)) return null;
  const { kind, tableId, guestId, to, over } = raw;

  if (typeof tableId === 'string') {
    if (kind === 'gone') return { kind, tableId };
    if (kind === 'renamed' && typeof to === 'string') return { kind, tableId, to };
    if (kind === 'filled' && isCount(over)) return { kind, tableId, over };
  }
  if (typeof guestId === 'string') {
    if (kind === 'removed' || kind === 'notComing' || kind === 'unseated') return { kind, guestId };
    if (kind === 'moved' && typeof to === 'string') return { kind, guestId, to };
  }
  return null;
}

/** The changes a refused list names, from the refusal's problem. */
export function seatListChangesOf(problem: unknown): SeatListChange[] {
  if (!isRecord(problem) || !Array.isArray(problem.changes)) return [];
  return problem.changes.map(asSeatListChange).filter((one) => one != null);
}

function asLeftOut(raw: unknown): LeftOut[] | null {
  if (!Array.isArray(raw)) return null;
  const left: LeftOut[] = [];
  for (const one of raw) {
    if (!isRecord(one) || typeof one.guestId !== 'string' || !isCount(one.size)) return null;
    left.push({ guestId: one.guestId, size: one.size });
  }
  return left;
}

export function asTableAssigned(raw: unknown): TableAssigned | null {
  const moved = asSeatingMoved(raw);
  if (moved == null || !isRecord(raw)) return null;
  const noRoom = asLeftOut(raw.noRoom);
  const notComing = asLeftOut(raw.notComing);
  if (noRoom == null || notComing == null) return null;
  return { ...moved, noRoom, notComing, filledUp: raw.filledUp === true };
}

export function asAssignUndone(raw: unknown): AssignUndone | null {
  const moved = asSeatingMoved(raw);
  if (moved == null || !isRecord(raw) || !Array.isArray(raw.stayed)) return null;
  const ids = (list: unknown) =>
    Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];

  return { ...moved, stayed: ids(raw.stayed), changed: ids(raw.changed) };
}

const LEFT_OVER_REASONS: readonly LeftOverReason[] = ['together', 'apart', 'exit', 'wheelchair'];

function asProposal(raw: unknown): SeatProposal | null {
  if (!isRecord(raw) || typeof raw.by !== 'string' || typeof raw.at !== 'string') return null;
  const tables = Array.isArray(raw.tables) ? raw.tables.filter(isRecord) : [];
  const leftOver = Array.isArray(raw.leftOver) ? raw.leftOver.filter(isRecord) : [];

  return {
    by: raw.by,
    at: raw.at,
    tables: tables.flatMap((one) =>
      typeof one.tableId === 'string'
        ? [{ tableId: one.tableId, changed: one.changed === true, seats: asSeated(one.seats) }]
        : [],
    ),
    leftOver: leftOver.flatMap((one) => {
      const reason = LEFT_OVER_REASONS.find((known) => known === one.reason);

      return typeof one.guestId === 'string' && isCount(one.size) && reason != null
        ? [{ guestId: one.guestId, size: one.size, reason }]
        : [];
    }),
  };
}

export function asProposalAccepted(raw: unknown): ProposalAccepted | null {
  const moved = asSeatingMoved(raw);
  if (
    moved == null ||
    !isRecord(raw) ||
    !Array.isArray(raw.accepted) ||
    !Array.isArray(raw.refused)
  )
    return null;
  const ids = (list: unknown[]) => list.filter((id): id is string => typeof id === 'string');

  return { ...moved, accepted: ids(raw.accepted), refused: ids(raw.refused) };
}

function asSharing(raw: unknown): TableSharing {
  if (!isRecord(raw)) return { sharedAt: null, shareBy: null };

  return {
    sharedAt: typeof raw.sharedAt === 'string' ? raw.sharedAt : null,
    shareBy: typeof raw.shareBy === 'string' ? raw.shareBy : null,
  };
}

function asPlan(raw: unknown): SeatingPlan | null {
  if (!isRecord(raw)) return null;
  const { id, roomName, widthCm, lengthCm, version, changedBy, sections, counts } = raw;
  const withoutSection = asContents(raw.withoutSection);
  const read = Array.isArray(sections) ? sections.map(asSection) : null;
  const tables = Array.isArray(raw.tables) ? raw.tables.map(asTable) : null;
  const rows = Array.isArray(raw.rows) ? raw.rows.map(asRow) : null;
  const singleSeats = Array.isArray(raw.singleSeats) ? raw.singleSeats.map(asSingleSeat) : null;
  const features = Array.isArray(raw.features) ? raw.features.map(asFeature) : [];

  if (
    typeof id !== 'string' ||
    !(roomName === null || typeof roomName === 'string') ||
    !isCount(widthCm) ||
    !isCount(lengthCm) ||
    !isCount(version) ||
    !(changedBy === null || typeof changedBy === 'string') ||
    read == null ||
    !read.every((section) => section != null) ||
    tables == null ||
    !tables.every((table) => table != null) ||
    rows == null ||
    !rows.every((row) => row != null) ||
    singleSeats == null ||
    !singleSeats.every((seat) => seat != null) ||
    !features.every((feature) => feature != null) ||
    withoutSection == null ||
    !isRecord(counts) ||
    !isCount(counts.sections) ||
    !isCount(counts.tables) ||
    !isCount(counts.rows) ||
    !isCount(counts.singleSeats) ||
    !isCount(counts.seatedGuests)
  )
    return null;

  return {
    id,
    roomName,
    widthCm,
    lengthCm,
    version,
    changedBy,
    sharing: asSharing(raw.sharing),
    sections: read as SeatingSection[],
    tables: tables as SeatingTable[],
    rows: rows as SeatingRow[],
    singleSeats: singleSeats as SingleSeat[],
    features: features as RoomFeature[],
    withoutSection,
    guests: asGuests(raw.guests),
    proposal: asProposal(raw.proposal),
    counts: {
      sections: counts.sections,
      tables: counts.tables,
      rows: counts.rows,
      singleSeats: counts.singleSeats,
      seatedGuests: counts.seatedGuests,
    },
  };
}

/** Null for anything else, a published update included, so a stray message is dropped rather than drawn. */
export function asSeating(raw: unknown): Seating | null {
  if (!isRecord(raw)) return null;
  const { measurementSystem, plan } = raw;

  if (measurementSystem !== 'metric' && measurementSystem !== 'us') return null;
  if (plan === null) return { measurementSystem, plan: null };

  const read = asPlan(plan);

  return read == null ? null : { measurementSystem, plan: read };
}

/** The ETag the API gave the room's, a section's, a table's, a row's or a seat's version (`EntityTag::of`). */
export function versionTag(version: number): string {
  return `"${version}"`;
}

export type SeatingNoteKind = 'together' | 'apart';

/** Two guests the host wants at one table or not (sc-1364): one note for the pair, shown on both. */
export interface SeatingNote {
  id: string;
  kind: SeatingNoteKind;
  guestId: string;
  otherGuestId: string;
}

/** The two access needs (sc-3777) the room can check (sc-4010). */
export type RoomNeed = 'near_exit' | 'wheelchair_space';

/** The notes, and every guest or named companion who can hold one, whatever their reply, with the room's needs among theirs; read and written with seating.manage alone. */
export interface SeatingNotes {
  notes: SeatingNote[];
  /** `leadId` names whose companion they are. */
  guests: { id: string; fullName: string; leadId?: string | null; access: RoomNeed[] }[];
}

export function asSeatingNotes(raw: unknown): SeatingNotes | null {
  if (!isRecord(raw) || !Array.isArray(raw.notes) || !Array.isArray(raw.guests)) return null;
  const notes: SeatingNote[] = [];
  for (const one of raw.notes) {
    if (
      !isRecord(one) ||
      typeof one.id !== 'string' ||
      (one.kind !== 'together' && one.kind !== 'apart') ||
      typeof one.guestId !== 'string' ||
      typeof one.otherGuestId !== 'string'
    )
      return null;
    notes.push({
      id: one.id,
      kind: one.kind,
      guestId: one.guestId,
      otherGuestId: one.otherGuestId,
    });
  }
  const guests: SeatingNotes['guests'] = [];
  for (const one of raw.guests) {
    if (!isRecord(one) || typeof one.id !== 'string' || typeof one.fullName !== 'string')
      return null;
    const access = Array.isArray(one.access)
      ? one.access.filter(
          (need): need is RoomNeed => need === 'near_exit' || need === 'wheelchair_space',
        )
      : [];
    const leadId = typeof one.leadId === 'string' ? one.leadId : null;
    guests.push({ id: one.id, fullName: one.fullName, leadId, access });
  }
  return { notes, guests };
}

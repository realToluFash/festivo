import type { AssistantToolCall } from './assistantChat.ts';
import {
  type FeatureShape,
  type RoomFeatureKind,
  type Seating,
  type TableShape,
  ROOM_FEATURE_KINDS,
  asSeating,
} from './seating.ts';

/** The assistant's context for a venue's floor plan (sc-3996), which offers the model `propose_room` alone. */
export const FLOOR_PLAN_CONTEXT = 'floor_plan';

export const ROOM_TOOL = 'propose_room';

export interface FloorPlanUpload {
  id: string;
  url: string;
  contentType: string;
}

interface RoomPartLaid {
  key: string;
  name: string;
  widthCm: number;
  lengthCm: number;
  rotation: number;
  /** Its centre from the room's top left corner. */
  xCm: number;
  yCm: number;
}

export interface RoomTablePart extends RoomPartLaid {
  item: 'table';
  kind: TableShape;
  seats: number;
  /** What the plan calls it, where that name was replaced; empty where it was not. */
  planLabel: string;
}

export interface RoomFeaturePart extends RoomPartLaid {
  item: 'feature';
  kind: RoomFeatureKind;
  shape: FeatureShape;
}

export type RoomPart = RoomTablePart | RoomFeaturePart;

/** A thing the plan shows that is not proposed: `kind` is null for a shape the room editor has no table of. */
export interface RoomLeftOut {
  item: 'table' | 'feature';
  kind: TableShape | RoomFeatureKind | null;
  label: string;
  seats: number;
  /** Both 0 where its size was not worked out. */
  widthCm: number;
  lengthCm: number;
  reason: string;
}

/** What a proposal used, from its own record: an included draft, or credits, or neither, and the credits after it. */
export interface RoomCharge {
  credits: number;
  creditsLeft: number;
  includedDraft: boolean;
}

export interface ProposedRoom {
  parts: RoomPart[];
  leftOut: RoomLeftOut[];
  charged: RoomCharge;
}

export interface RoomAdded {
  kind: 'table' | 'feature';
  id: string;
  version: number;
}

export interface RoomAccepted {
  seating: Seating;
  added: (RoomAdded & { key: string })[];
  refused: { key: string; reason: string }[];
}

type Raw = Record<string, unknown>;

const TABLE_SHAPES: readonly string[] = ['round', 'rectangular', 'head', 'cocktail'];

const isRaw = (raw: unknown): raw is Raw => typeof raw === 'object' && raw != null;
const isTableShape = (raw: unknown): raw is TableShape =>
  typeof raw === 'string' && TABLE_SHAPES.includes(raw);
const isFeatureKind = (raw: unknown): raw is RoomFeatureKind =>
  (ROOM_FEATURE_KINDS as readonly unknown[]).includes(raw);
const textOf = (raw: unknown): string => (typeof raw === 'string' ? raw : '');
const countOf = (raw: unknown): number => (typeof raw === 'number' ? raw : 0);

export function asFloorPlanUpload(raw: unknown): FloorPlanUpload | null {
  if (!isRaw(raw) || !isRaw(raw.upload) || typeof raw.id !== 'string') return null;
  const { url, content_type: contentType } = raw.upload;

  return typeof url === 'string' && typeof contentType === 'string'
    ? { id: raw.id, url, contentType }
    : null;
}

function asPart(raw: unknown): RoomPart | null {
  if (!isRaw(raw) || typeof raw.key !== 'string' || typeof raw.name !== 'string') return null;
  const { key, name, widthCm, lengthCm, rotation, xCm, yCm } = raw;
  if (
    typeof widthCm !== 'number' ||
    typeof lengthCm !== 'number' ||
    typeof rotation !== 'number' ||
    typeof xCm !== 'number' ||
    typeof yCm !== 'number'
  )
    return null;
  const laid = { key, name, widthCm, lengthCm, rotation, xCm, yCm };

  if (raw.item === 'table' && isTableShape(raw.kind) && typeof raw.seats === 'number')
    return {
      ...laid,
      item: 'table',
      kind: raw.kind,
      seats: raw.seats,
      planLabel: textOf(raw.planLabel),
    };
  if (raw.item === 'feature' && isFeatureKind(raw.kind))
    return {
      ...laid,
      item: 'feature',
      kind: raw.kind,
      shape: raw.shape === 'oval' ? 'oval' : 'rectangle',
    };
  return null;
}

function asLeftOut(raw: unknown): RoomLeftOut | null {
  if (!isRaw(raw) || typeof raw.reason !== 'string') return null;
  const part = isRaw(raw.part) ? raw.part : {};

  return {
    item: part.item === 'feature' ? 'feature' : 'table',
    kind: isTableShape(part.kind) || isFeatureKind(part.kind) ? part.kind : null,
    label: textOf(part.label),
    seats: countOf(part.seats),
    widthCm: countOf(part.widthCm),
    lengthCm: countOf(part.lengthCm),
    reason: raw.reason,
  };
}

/** Null when any part is in a shape this client does not know: a proposal is never shown short of what it was charged for. */
export function asProposedRoom(raw: unknown): ProposedRoom | null {
  const data = isRaw(raw) ? raw.data : null;
  if (!isRaw(data) || !isRaw(data.result) || !isRaw(data.charged)) return null;
  const { parts, leftOut } = data.result;
  const { credits, creditsLeft, includedDraft } = data.charged;
  if (
    !Array.isArray(parts) ||
    !Array.isArray(leftOut) ||
    typeof credits !== 'number' ||
    typeof creditsLeft !== 'number' ||
    typeof includedDraft !== 'boolean'
  )
    return null;
  const read = parts.map(asPart);
  const out = leftOut.map(asLeftOut);
  if (read.includes(null) || out.includes(null)) return null;

  return {
    parts: read as RoomPart[],
    leftOut: out as RoomLeftOut[],
    charged: { credits, creditsLeft, includedDraft },
  };
}

export function asRoomAccepted(raw: unknown): RoomAccepted | null {
  if (!isRaw(raw) || !Array.isArray(raw.added) || !Array.isArray(raw.refused)) return null;
  const seating = asSeating(raw.seating);
  if (seating == null) return null;

  return {
    seating,
    added: raw.added.flatMap((one: unknown) =>
      isRaw(one) &&
      typeof one.key === 'string' &&
      typeof one.id === 'string' &&
      typeof one.version === 'number'
        ? [
            {
              key: one.key,
              kind: one.kind === 'feature' ? ('feature' as const) : ('table' as const),
              id: one.id,
              version: one.version,
            },
          ]
        : [],
    ),
    refused: raw.refused.flatMap((one: unknown) =>
      isRaw(one) && typeof one.key === 'string'
        ? [{ key: one.key, reason: textOf(one.reason) }]
        : [],
    ),
  };
}

export function roomCallOf(sessionId: string, call: AssistantToolCall) {
  return { sessionId, callId: call.callId, name: call.name, args: call.args };
}

/** One item as Accept sends it: a table's shape is its kind, and a feature has no seats. */
export function acceptedPart(part: RoomPart) {
  const { key, item, kind, name, widthCm, lengthCm, rotation, xCm, yCm } = part;

  return {
    key,
    item,
    kind,
    shape: part.item === 'feature' ? part.shape : part.kind,
    name,
    seats: part.item === 'table' ? part.seats : 0,
    widthCm,
    lengthCm,
    rotation,
    xCm,
    yCm,
  };
}

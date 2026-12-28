import {
  type MeasurementSystem,
  SEATING_LIMITS,
  type SeatingTableChanges,
  TABLE_DEFAULTS,
  type TableShape,
} from '@soirely/api-client';
import { type FloorItem, isRoundShape, sidesOf } from '@soirely/domain';

import { fieldText, metricUnit, readField, readWhole } from '../../kit/seatingArrange.ts';
import type { Change } from './seatingRoomLayout.ts';
import { type Speech, story } from './seatingRoomWords.ts';

export const ROTATIONS: readonly number[] = Array.from(
  { length: 360 / SEATING_LIMITS.rotationStep },
  (_, index) => index * SEATING_LIMITS.rotationStep,
);

type Field = 'seats' | 'ends' | 'width' | 'length' | 'spacing';

/** As typed. No shape is a row, which has seats and the space between them. */
export type ShapeDraft = Record<Field, string> & { shape: TableShape | null };

/** Another shape starts at its own size, as the server gives it, and keeps the seats that were typed. */
export function shapeDraftOf(
  { t, language }: Speech,
  item: FloorItem,
  system: MeasurementSystem,
  shape?: TableShape,
  typed?: ShapeDraft,
): ShapeDraft {
  const size = (cm: number) => fieldText(t, language, 'size', cm, system);
  if (item.kind !== 'table')
    return {
      shape: null,
      seats: String(item.kind === 'row' ? item.one.seats : 1),
      ends: '0',
      width: '',
      length: '',
      spacing: item.kind === 'row' ? size(item.one.spacingCm) : '',
    };
  const { one } = item;
  const now = shape ?? one.shape;
  const { widthCm, lengthCm, endSeats } =
    now === one.shape ? one : { ...TABLE_DEFAULTS[now], endSeats: 0 };

  return {
    shape: now,
    seats: typed?.seats ?? String(one.seats),
    ends: String(endSeats),
    width: size(widthCm),
    length: size(lengthCm),
    spacing: '',
  };
}

export interface ShapeField {
  key: Field;
  label: string;
  unit: string | null;
  error: string | null;
}

export interface ShapeRead {
  fields: readonly ShapeField[];
  /** Null while a field cannot be read. */
  change: Extract<Change, { kind: 'table' | 'row' }> | null;
  sides: ReturnType<typeof sidesOf> | null;
}

interface Read {
  value: number | null;
  error: string | null;
}

export function shapeRead(
  { t, language }: Speech,
  item: FloorItem,
  draft: ShapeDraft,
  system: MeasurementSystem,
): ShapeRead {
  const { shape } = draft;
  const text = (cm: number) => fieldText(t, language, 'size', cm, system);
  const count = (key: 'seats' | 'ends', min: number, max: number, words: string): Read => {
    const read = readWhole(draft[key]);
    const good = read != null && read >= min && read <= max;

    return { value: good ? read : null, error: good ? null : words };
  };
  const size = (key: 'width' | 'length' | 'spacing', min: number, max: number): Read => {
    const read = readField('size', draft[key], system, language);
    if (read.kind === 'cm' && read.cm >= min && read.cm <= max)
      return { value: read.cm, error: null };
    const range = { min: text(min), max: text(max) };
    if (read.kind === 'cm' || read.kind === 'outOfRange')
      return {
        value: null,
        error: t(key === 'spacing' ? 'seating.spacingRange' : 'seating.tableSizeRange', range),
      };

    return {
      value: null,
      error: system === 'us' ? story(t, 'feetHint') : t('seating.lengthLikeMetric'),
    };
  };
  const unit = system === 'us' ? null : metricUnit(language, 'centimeter');
  const field = (key: Field, label: string, { error }: Read, of: string | null): ShapeField => ({
    key,
    label,
    unit: of,
    error,
  });

  if (shape == null || item.kind !== 'table') {
    const { rowSeatsMinimum: min, rowSeatsMaximum: max } = SEATING_LIMITS;
    const seats = count('seats', min, max, t('seating.seatsRange', { min, max }));
    const spacing = size(
      'spacing',
      SEATING_LIMITS.rowSpacingMinimumCm,
      SEATING_LIMITS.rowSpacingMaximumCm,
    );

    return {
      fields: [
        field('seats', t('seating.seats'), seats, null),
        field('spacing', t('seating.spacing'), spacing, unit),
      ],
      change:
        seats.value == null || spacing.value == null
          ? null
          : {
              kind: 'row',
              id: item.one.id,
              changes: { seats: seats.value, spacingCm: spacing.value },
            },
      sides: null,
    };
  }
  const {
    tableSeatsMinimum: min,
    tableSeatsMaximum: max,
    tableSizeMinimumCm: least,
    tableSizeMaximumCm: most,
  } = SEATING_LIMITS;
  const { one } = item;
  const long = !isRoundShape(shape);
  const standing = shape === 'cocktail';
  const seats = count(
    'seats',
    min,
    max,
    t(standing ? 'seating.placesRange' : 'seating.seatsRange', { min, max }),
  );
  const chairs = seats.value ?? one.seats;
  const ends = count('ends', 0, chairs, t('seating.endsRange', { max: chairs }));
  const width = size('width', least, most);
  const length = long ? size('length', least, most) : width;
  const seatsField = field('seats', t(standing ? 'seating.places' : 'seating.seats'), seats, null);
  const fields = long
    ? [
        seatsField,
        field('ends', t('seating.ends'), ends, null),
        field('width', t('seating.width'), width, unit),
        field('length', t('seating.length'), length, unit),
      ]
    : [seatsField, field('width', t('seating.diameter'), width, unit)];
  if (
    seats.value == null ||
    width.value == null ||
    length.value == null ||
    (long && ends.value == null)
  )
    return { fields, change: null, sides: null };
  const endSeats = long ? (ends.value ?? 0) : 0;
  const changes: SeatingTableChanges = {
    ...(shape !== one.shape && { shape }),
    seats: seats.value,
    widthCm: width.value,
    lengthCm: length.value,
    ...(long && { endSeats }),
  };

  return {
    fields,
    change: { kind: 'table', id: one.id, changes },
    sides: long ? sidesOf({ ...one, shape, seats: seats.value, endSeats }) : null,
  };
}

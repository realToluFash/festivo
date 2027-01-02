import {
  type MeasurementSystem,
  type RoomCharge,
  type RoomLeftOut,
  type RoomPart,
  SEATING_LIMITS,
} from '@soirely/api-client';
import { type FloorRow, floorCounts, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import {
  type FileRefusal,
  type PickedFile,
  FLOOR_FILE_BYTES,
  FLOOR_FILE_EDGE,
} from './floorPlanFile.ts';
import { FEATURE_KIND_WORDS } from './roomFeatures.ts';
import { lengthWords } from './seatingUnits.ts';

/** A plan's label past this is never a table's name (SeatingRules in services/api). */
const TABLE_NAME_MOST = 30;

const SHAPE_WORDS: Readonly<Record<string, string>> = {
  round: 'seating.shapeRoundShort',
  rectangular: 'seating.shapeRectangularShort',
  head: 'seating.shapeHeadShort',
  cocktail: 'seating.shapeCocktailShort',
};

export const floorCredits = (t: TFunction, count: number) => t('assistant.credits', { count });

export function floorChargedWords(t: TFunction, charged: RoomCharge): string {
  if (charged.includedDraft) return t('floorAssist.usedDraft');

  return t('floorAssist.charged', {
    credits: floorCredits(t, charged.credits),
    balance: t('assistant.creditsLeft', { count: charged.creditsLeft }),
  });
}

export function partName(t: TFunction, part: RoomPart): string {
  return part.name.trim() === '' && part.item === 'feature'
    ? t(FEATURE_KIND_WORDS[part.kind])
    : part.name;
}

function sizeWords(
  t: TFunction,
  locale: string,
  system: MeasurementSystem,
  widthCm: number,
  lengthCm: number,
): string {
  return t('seating.featureSize', {
    width: lengthWords(t, locale, widthCm, system, { hundredths: true }),
    featureLength: lengthWords(t, locale, lengthCm, system, { hundredths: true }),
  });
}

export function partLine(
  t: TFunction,
  locale: string,
  system: MeasurementSystem,
  part: RoomPart,
): string {
  if (part.item === 'table')
    return t('floorAssist.tableOf', {
      shape: t(SHAPE_WORDS[part.kind] ?? 'floorAssist.anotherShape'),
      seats: t('seating.countSeats', { count: part.seats }),
    });
  if (part.kind === 'exit') return t('floorAssist.fromDoor');
  const size = sizeWords(t, locale, system, part.widthCm, part.lengthCm);

  return part.kind === 'area'
    ? t('floorAssist.areaOf', { area: t(FEATURE_KIND_WORDS.area), size })
    : size;
}

/** Why the row's name is not the plan's, or null where it is. */
export function planCallsWords(t: TFunction, part: RoomPart): string | null {
  if (part.item !== 'table' || part.planLabel === '') return null;

  return t(
    Array.from(part.planLabel).length > TABLE_NAME_MOST
      ? 'floorAssist.planCallsLong'
      : 'floorAssist.planCalls',
    { label: part.planLabel },
  );
}

const isTableSide = (cm: number) =>
  cm >= SEATING_LIMITS.tableSizeMinimumCm && cm <= SEATING_LIMITS.tableSizeMaximumCm;

/** What the plan shows, for a thing left out: its name, or its kind where it wrote none, then its shape and seats, or the size of a feature or of a table no table can have. */
export function leftOutWords(
  t: TFunction,
  locale: string,
  system: MeasurementSystem,
  one: RoomLeftOut,
): { name: string; what: string | null } {
  const size =
    one.widthCm > 0 && one.lengthCm > 0
      ? sizeWords(t, locale, system, one.widthCm, one.lengthCm)
      : null;

  if (one.item === 'feature') {
    const kind = t(FEATURE_KIND_WORDS[(one.kind ?? 'area') as keyof typeof FEATURE_KIND_WORDS]);
    if (one.label === '') return { name: kind, what: size };

    return {
      name: one.label,
      what: size == null ? kind : t('floorAssist.areaOf', { area: kind, size }),
    };
  }
  const shape = t(SHAPE_WORDS[one.kind ?? ''] ?? 'floorAssist.anotherShape');
  const fits = isTableSide(one.widthCm) && isTableSide(one.lengthCm);
  const seats = one.seats > 0 ? t('seating.countSeats', { count: one.seats }) : null;
  const what = size == null || fits ? seats : size;

  if (one.label === '') return { name: shape, what };
  return {
    name: one.label,
    what: what == null ? shape : t('floorAssist.tableOf', { shape, seats: what }),
  };
}

export function floorSummary(t: TFunction, rows: readonly FloorRow[]): string {
  const { tables, seats, features } = floorCounts(rows);

  return t('floorAssist.summary', {
    tables: t('seatAssist.tables', { count: tables }),
    seats: t('seating.countSeats', { count: seats }),
    features: t('floorAssist.features', { count: features }),
  });
}

export function addedWords(t: TFunction, rows: readonly FloorRow[]): string {
  const [only] = rows;
  if (only != null && rows.length === 1)
    return t('floorAssist.addedOne', { name: partName(t, only.part) });
  const { tables, features } = floorCounts(rows);

  if (features === 0) return t('floorAssist.addedTables', { count: tables });
  if (tables === 0) return t('floorAssist.addedFeatures', { count: features });
  return t('floorAssist.addedBoth', {
    tables: t('seatAssist.tables', { count: tables }),
    features: t('floorAssist.features', { count: features }),
  });
}

/** Rounded up, so a file just over the limit never reads as at it. */
function megabytes(locale: string, bytes: number): string {
  return numberFormat(locale, {
    style: 'unit',
    unit: 'megabyte',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.ceil((bytes / (FLOOR_FILE_BYTES / 10)) * 10) / 10);
}

export function fileLine(t: TFunction, locale: string, picked: PickedFile): string {
  const named = /\.([^.]+)$/u.exec(picked.file.name)?.[1];
  const type = picked.kind ?? named?.toLocaleUpperCase(locale) ?? '';
  const size = megabytes(locale, picked.file.size);
  const what =
    picked.size != null
      ? t('floorAssist.filePixels', picked.size)
      : picked.pages != null && picked.pages > 0
        ? t('floorAssist.filePages', { count: picked.pages })
        : null;

  if (type === '') return size;
  return what == null
    ? t('floorAssist.fileShort', { type, size })
    : t('floorAssist.fileOf', { type, size, what });
}

export function refusalWords(
  t: TFunction,
  locale: string,
  picked: PickedFile,
  why: FileRefusal,
): { title: string; line: string } {
  const line = {
    type: () => t('floorAssist.typeLine'),
    heavy: () => t('floorAssist.heavyLine', { size: megabytes(locale, picked.file.size) }),
    small: () =>
      t('floorAssist.smallLine', {
        edge: Math.max(picked.size?.width ?? 0, picked.size?.height ?? 0),
        least: FLOOR_FILE_EDGE,
      }),
    pages: () =>
      t('floorAssist.pagesLine', {
        pages: t('floorAssist.filePages', { count: picked.pages ?? 0 }),
      }),
  }[why]();

  return { title: t(`floorAssist.${why}`), line: `${line} ${t('floorAssist.nothingSent')}` };
}

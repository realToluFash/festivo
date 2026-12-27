import {
  type MeasurementSystem,
  type SeatingArrangement,
  type SeatingPlan,
  type SeatingTable,
  TABLE_DEFAULTS,
  type TableShape,
} from '@soirely/api-client';
import {
  type FloorItem,
  type RoomSideReading,
  feetAndInchesOf,
  footprintOf,
  insideRoom,
  isRoundShape,
  numberFormat,
  placementOf,
  readFloorPosition,
  readRoomSide,
  readTableSide,
  shiftWithin,
  snapToGrid,
  tableExtent,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export type FieldKind = 'room' | 'size' | 'position';
export type SaveLine = 'saved' | 'saving' | 'retrying' | 'notSaved';

function unitText(
  locale: string,
  unit: 'meter' | 'centimeter' | 'foot' | 'inch',
  value: number,
): string {
  return numberFormat(locale, {
    style: 'unit',
    unit,
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(value);
}

/** The unit a metric field writes after its number, in the reader's language: "cm" for a size, "m" for a room side. */
export function metricUnit(locale: string, unit: 'centimeter' | 'meter'): string {
  return (
    numberFormat(locale, { style: 'unit', unit })
      .formatToParts(1)
      .find((part) => part.type === 'unit')?.value ?? (unit === 'meter' ? 'm' : 'cm')
  );
}

/** What a field holds for a length: in metric a size's bare centimetres (the field writes "cm" after it), a position as "6.20 m", a room side's bare metres (the field writes "m" after it); feet and inches in US units. */
export function fieldText(
  t: TFunction,
  locale: string,
  kind: FieldKind,
  cm: number,
  system: MeasurementSystem,
): string {
  if (system === 'us') {
    const { feet, inches } = feetAndInchesOf(cm, 'nearest');
    const shownFeet = unitText(locale, 'foot', feet);

    return inches === 0
      ? shownFeet
      : t('seating.feetInches', { feet: shownFeet, inches: unitText(locale, 'inch', inches) });
  }
  if (kind === 'size') return String(Math.round(cm));
  if (kind === 'position') {
    const metres = Math.round(cm) / 100;

    return numberFormat(locale, {
      style: 'unit',
      unit: 'meter',
      minimumFractionDigits: Number.isInteger(metres) ? 0 : 2,
      maximumFractionDigits: 2,
      useGrouping: false,
    }).format(metres);
  }

  return numberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(cm / 100);
}

export function readField(
  kind: FieldKind,
  text: string,
  system: MeasurementSystem,
  locale: string,
): RoomSideReading {
  if (kind === 'room') return readRoomSide(text, system, locale);
  if (kind === 'size') return readTableSide(text, system, locale);

  return readFloorPosition(text, system, locale);
}

export function readWhole(text: string): number | null {
  const typed = text.trim();

  return /^\d+$/u.test(typed) ? Number(typed) : null;
}

export function withOne(item: FloorItem, change: Partial<SeatingTable>): FloorItem {
  return { ...item, one: { ...item.one, ...change } } as FloorItem;
}

/** A step for one item, refused locally when it would leave the room, as the API refuses it. */
export function arranged(
  plan: SeatingPlan,
  item: FloorItem,
  change: { xCm?: number; yCm?: number; rotation?: number; widthCm?: number; lengthCm?: number },
): SeatingArrangement | null {
  const next = withOne(item, change);

  if (!insideRoom(footprintOf(next), plan)) return null;

  return {
    ...placementOf(next),
    ...(change.rotation == null ? {} : { rotation: change.rotation }),
    ...(change.widthCm == null ? {} : { widthCm: change.widthCm }),
    ...(change.lengthCm == null ? {} : { lengthCm: change.lengthCm }),
  };
}

export function floorItemName(t: TFunction, item: FloorItem): string {
  return item.kind === 'row' ? t('seating.rowName', { label: item.one.label }) : item.one.name;
}

/** A step a colleague's change refused (412) names who moved what, as the demo's stepRefused does. */
export function refusedStepWords(
  t: TFunction,
  changedBy: string | null | undefined,
  item: FloorItem | null,
): string {
  if (changedBy == null || item == null) return t('seating.notSaved');
  return t('seating.stepRefused', { name: changedBy, item: floorItemName(t, item) });
}

/** A change that saves takes an earlier refusal off the bar: that refusal changed nothing (ux, 10 Dec 2026). */
export function barOnSave<Bar extends { tone: string }>(bar: Bar | null): Bar | null {
  return bar?.tone === 'amber' ? null : bar;
}

/** The writer's save line, and a write starting takes an earlier refusal off the bar (ux #147271). */
export function savingListener(
  setSave: (line: SaveLine) => void,
  onSaving: () => void,
): (line: SaveLine) => void {
  return (line) => {
    if (line === 'saving') onSaving();
    setSave(line);
  };
}

export interface ArrangeChoice {
  chosen: string | null;
  chair: number | null;
}

export function itemChosen(id: string | null): ArrangeChoice {
  return { chosen: id, chair: null };
}

/** The chair panel opens on a chair, and a second tap on the same chair goes back to its item's fields. */
export function chairChosen(now: ArrangeChoice, id: string, seat: number): ArrangeChoice {
  return { chosen: id, chair: now.chosen === id && now.chair === seat ? null : seat };
}

export function snapper(system: MeasurementSystem, on: boolean): (cm: number) => number {
  return (cm) => snapToGrid(cm, system, on);
}

/** Where a tap puts a new table: its grid point, or at the wall where that is past it. A tap where the table does not fit is left to the server. */
export function tappedAt(
  plan: Pick<SeatingPlan, 'widthCm' | 'lengthCm'>,
  shape: TableShape,
  [x, y]: readonly [number, number],
  snap: (cm: number) => number,
): { xCm: number; yCm: number } {
  const table = {
    xCm: Math.round(x),
    yCm: Math.round(y),
    rotation: 0,
    round: isRoundShape(shape),
    half: tableExtent({ ...TABLE_DEFAULTS[shape], shape, endSeats: 0 }),
  };
  const put = { xCm: snap(x), yCm: snap(y) };
  if (!insideRoom(table, plan)) return put;
  const [dx, dy] = shiftWithin([table], plan, [put.xCm - table.xCm, put.yCm - table.yCm]);

  return { xCm: table.xCm + dx, yCm: table.yCm + dy };
}

/** A table side as the room writes it: "180 cm", or feet and inches in US units. */
export function sizeText(t: TFunction, locale: string, cm: number, system: MeasurementSystem) {
  return system === 'us'
    ? fieldText(t, locale, 'size', cm, system)
    : unitText(locale, 'centimeter', cm);
}

/** "180 cm" round, "180 × 76 cm" long: in metric the unit is said once, after the length. */
export function tableSizeText(
  t: TFunction,
  locale: string,
  table: { shape: string; widthCm: number; lengthCm: number },
  system: MeasurementSystem,
): string {
  const side = (cm: number) => sizeText(t, locale, cm, system);

  if (table.shape === 'round' || table.shape === 'cocktail') return side(table.widthCm);
  return t('seating.tableSize', {
    width: system === 'us' ? side(table.widthCm) : String(table.widthCm),
    tableLength: side(table.lengthCm),
  });
}

import type { SeatingPlan, SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import { type TFunction, createInstance } from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  arranged,
  barOnSave,
  chairChosen,
  fieldText,
  itemChosen,
  savingListener,
  metricUnit,
  readField,
  readWhole,
  refusedStepWords,
  snapper,
  tableSizeText,
  tappedAt,
} from './seatingArrange.ts';
import { viewOf } from './seatingViewKept.ts';

const t = ((key: string, values: Record<string, unknown> = {}) =>
  key === 'seating.feetInches'
    ? `${String(values.feet)} ${String(values.inches)}`
    : key === 'seating.tableSize'
      ? `${String(values.width)} × ${String(values.tableLength)}`
      : key) as unknown as TFunction;

const table = (one: Partial<SeatingTable>): FloorItem => ({
  kind: 'table',
  one: {
    id: 't1',
    name: '1',
    sectionId: null,
    shape: 'rectangular',
    seats: 6,
    widthCm: 180,
    lengthCm: 76,
    endSeats: 0,
    rotation: 0,
    xCm: 500,
    yCm: 400,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 4,
    changedBy: null,
    seated: [],
    ...one,
  },
});

const plan = { widthCm: 1200, lengthCm: 900 } as SeatingPlan;

describe("Arrange's fields", () => {
  it('shows a metric position in metres with its unit and a size in whole centimetres', () => {
    expect(fieldText(t, 'en', 'position', 620, 'metric')).toBe('6.20 m');
    expect(fieldText(t, 'en', 'position', 1400, 'metric')).toBe('14 m');
    expect(fieldText(t, 'fr', 'position', 620, 'metric')).toMatch(/^6,20\s?m$/u);
    expect(fieldText(t, 'en', 'size', 180, 'metric')).toBe('180');
  });

  it('writes "cm" after a metric size and "m" after a room side in every locale', () => {
    for (const locale of ['en', 'es', 'fr', 'pt']) {
      expect(metricUnit(locale, 'centimeter')).toBe('cm');
      expect(metricUnit(locale, 'meter')).toBe('m');
    }
  });

  it('reads a room side back with or without its "m"', () => {
    for (const locale of ['en', 'es', 'fr', 'pt']) {
      expect(
        readField('room', fieldText(t, locale, 'room', 2450, 'metric'), 'metric', locale),
      ).toEqual({ kind: 'cm', cm: 2450 });
      expect(
        readField('room', `${fieldText(t, locale, 'room', 2450, 'metric')} m`, 'metric', locale),
      ).toEqual({ kind: 'cm', cm: 2450 });
    }
  });

  it('reads a position back as it is shown, in each locale', () => {
    for (const locale of ['en', 'es', 'fr', 'pt'])
      expect(
        readField('position', fieldText(t, locale, 'position', 620, 'metric'), 'metric', locale),
      ).toEqual({
        kind: 'cm',
        cm: 620,
      });
  });

  it('shows feet and inches on a US plan, which reads back as typed', () => {
    const shown = fieldText(t, 'en', 'size', 188, 'us');

    expect(shown).toBe('6 ft 2 in');
    expect(readField('size', shown, 'us', 'en')).toEqual({ kind: 'cm', cm: 188 });
  });

  it('reads Across and Down in metres or centimetres, and refuses what it cannot read', () => {
    expect(readField('position', '3.5', 'metric', 'en')).toEqual({ kind: 'cm', cm: 350 });
    expect(readField('position', '350 cm', 'metric', 'en')).toEqual({ kind: 'cm', cm: 350 });
    expect(readField('position', 'here', 'metric', 'en').kind).toBe('unreadable');
  });

  it('refuses a table size outside 40 cm to 10 m', () => {
    expect(readField('size', '20', 'metric', 'en').kind).toBe('outOfRange');
  });

  it('reads whole numbers only for seats', () => {
    expect(readWhole(' 8 ')).toBe(8);
    expect(readWhole('8.5')).toBeNull();
  });

  it('names a table by its shape, size and seats as the add menu does', () => {
    expect(
      tableSizeText(t, 'en', { shape: 'rectangular', widthCm: 180, lengthCm: 76 }, 'metric'),
    ).toBe('180 × 76 cm');
    expect(tableSizeText(t, 'en', { shape: 'round', widthCm: 180, lengthCm: 180 }, 'metric')).toBe(
      '180 cm',
    );
  });
});

describe('a step by finger or by field', () => {
  it('sends the item at its version with only what changed', () => {
    expect(arranged(plan, table({}), { rotation: 90 })).toEqual({
      kind: 'table',
      id: 't1',
      version: 4,
      xCm: 500,
      yCm: 400,
      rotation: 90,
    });
  });

  it('is refused before it is sent when the item would leave the room', () => {
    expect(arranged(plan, table({}), { xCm: 1180 })).toBeNull();
    expect(arranged(plan, table({}), { widthCm: 1100 })).toBeNull();
  });

  it('snaps to the grid only while Snap to grid is on', () => {
    expect(snapper('metric', true)(347)).toBe(350);
    expect(snapper('metric', false)(347)).toBe(347);
  });
});

describe('where a tap puts a new table (sc-190526)', () => {
  const feet = snapper('us', true);

  it.each([
    ['round', [142, 400], [140, 396]],
    ['round', [1060, 758], [1060, 760]],
    ['rectangular', [1109, 400], [1110, 396]],
    ['head', [1079, 811], [1080, 808]],
    ['cocktail', [1124, 400], [1124, 396]],
  ] as const)('holds a %s table tapped at %j by the wall, at %j', (shape, at, [xCm, yCm]) => {
    expect(tappedAt(plan, shape, at, feet)).toEqual({ xCm, yCm });
  });

  it('is the grid point away from the walls, and the point itself with no grid', () => {
    expect(tappedAt(plan, 'round', [437.3, 391.2], snapper('metric', true))).toEqual({
      xCm: 440,
      yCm: 390,
    });
    expect(tappedAt(plan, 'round', [437.3, 391.2], snapper('metric', false))).toEqual({
      xCm: 437,
      yCm: 391,
    });
  });

  it('does not move in a tap where the table does not fit', () => {
    expect(tappedAt(plan, 'round', [60, 400], feet)).toEqual({ xCm: 61, yCm: 396 });
  });
});

describe('the view kept on the device', () => {
  it('opens what was used last, and the Floor plan the first time', () => {
    expect(viewOf('tables')).toBe('tables');
    expect(viewOf(null)).toBe('plan');
    expect(viewOf('nonsense')).toBe('plan');
  });
});

describe('choosing a chair while building', () => {
  it('opens the chair panel on a chair of the chosen table', () => {
    expect(chairChosen(itemChosen('t1'), 't1', 3)).toEqual({ chosen: 't1', chair: 3 });
  });

  it('goes back to the table fields when the same chair is tapped again', () => {
    expect(chairChosen({ chosen: 't1', chair: 3 }, 't1', 3)).toEqual({ chosen: 't1', chair: null });
  });

  it('moves to another chair, or to a chair of another table', () => {
    expect(chairChosen({ chosen: 't1', chair: 3 }, 't1', 4)).toEqual({ chosen: 't1', chair: 4 });
    expect(chairChosen({ chosen: 't1', chair: 3 }, 't2', 3)).toEqual({ chosen: 't2', chair: 3 });
  });

  it('lets go of the chair when an item is chosen', () => {
    expect(itemChosen('t1')).toEqual({ chosen: 't1', chair: null });
  });
});

describe('barOnSave', () => {
  it('takes an earlier refusal off the bar once a change saves', () => {
    expect(barOnSave({ tone: 'amber', words: 'Table 1 would sit outside the room' })).toBeNull();
  });

  it('keeps a bar that is not a refusal', () => {
    const done = { tone: 'done', words: 'Added Table 2' };
    expect(barOnSave(done)).toBe(done);
    expect(barOnSave({ tone: 'pick', words: 'Pick a place' })).toEqual({
      tone: 'pick',
      words: 'Pick a place',
    });
    expect(barOnSave(null)).toBeNull();
  });
});

describe('savingListener', () => {
  it('clears the bar when a write starts, and only then', () => {
    const setSave = vi.fn();
    const onSaving = vi.fn();
    const listen = savingListener(setSave, onSaving);

    listen('saving');
    expect(onSaving).toHaveBeenCalledTimes(1);
    expect(setSave).toHaveBeenLastCalledWith('saving');

    for (const line of ['saved', 'retrying', 'notSaved'] as const) listen(line);
    expect(onSaving).toHaveBeenCalledTimes(1);
    expect(setSave).toHaveBeenLastCalledWith('notSaved');
  });
});

describe('refusedStepWords', () => {
  const english = createInstance();
  void english.init({ lng: 'en', resources: { en: { translation: en } } });
  const say = english.t.bind(english) as TFunction;
  const row = { kind: 'row', one: { label: 'A' } } as unknown as FloorItem;

  it("names who moved which item, as the demo's stepRefused reads", () => {
    expect(refusedStepWords(say, 'Priya Shah', table({ name: 'Table 8' }))).toBe(
      'Priya Shah just moved Table 8. Your change was not saved.',
    );
    expect(refusedStepWords(say, 'Priya Shah', row)).toBe(
      'Priya Shah just moved Row A. Your change was not saved.',
    );
  });

  it('says only that the change was not saved when nobody or nothing is named', () => {
    expect(refusedStepWords(say, null, table({ name: 'Table 8' }))).toBe(say('seating.notSaved'));
    expect(refusedStepWords(say, 'Priya Shah', null)).toBe(say('seating.notSaved'));
  });
});

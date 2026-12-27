import { describe, expect, it } from 'vitest';

import { shapeDraftOf, shapeRead } from './seatingPadShape.ts';
import { padStartOf } from './seatingPadStates.ts';
import { rowsOf } from './seatingRoomRows.ts';
import { speechIn } from './seatingRoomWords.ts';

const speech = speechIn('en');
const plan = padStartOf('rows', 'en').pad.floor.plan!;
const { item: head } = rowsOf(plan).find(
  ({ item }) => item.kind === 'table' && item.one.shape === 'head',
)!;
const { item: row } = rowsOf(plan).find(({ item }) => item.kind === 'row')!;

describe('a place’s shape and seats, as typed', () => {
  it('opens on what the table is, and saves the same', () => {
    const { change, fields, sides } = shapeRead(
      speech,
      head,
      shapeDraftOf(speech, head, 'metric'),
      'metric',
    );

    expect(fields.map(({ key }) => key)).toEqual(['seats', 'ends', 'width', 'length']);
    expect(fields.every(({ error }) => error == null)).toBe(true);
    expect(change).toMatchObject({ kind: 'table', id: head.one.id, changes: { seats: 8 } });
    expect(change).not.toHaveProperty('changes.shape');
    expect(sides).toMatchObject({ top: 0, bottom: 8 });
  });

  it('gives another shape its own size and keeps the seats that were typed', () => {
    const typed = { ...shapeDraftOf(speech, head, 'metric'), seats: '9' };
    const draft = shapeDraftOf(speech, head, 'metric', 'round', typed);

    expect(draft).toMatchObject({ shape: 'round', seats: '9', width: '180', ends: '0' });
    expect(shapeRead(speech, head, draft, 'metric').change).toMatchObject({
      changes: { shape: 'round', seats: 9, widthCm: 180, lengthCm: 180 },
    });
  });

  it('says what each wrong field takes, and sends nothing', () => {
    const draft = {
      ...shapeDraftOf(speech, head, 'metric'),
      seats: '31',
      width: '12',
      length: 'x',
    };
    const { change, fields } = shapeRead(speech, head, draft, 'metric');

    expect(change).toBeNull();
    expect(Object.fromEntries(fields.map(({ key, error }) => [key, error]))).toEqual({
      seats: 'Enter a number of seats from 1 to 30.',
      ends: null,
      width: 'Enter a size from 40 to 1000.',
      length: speech.t('seating.lengthLikeMetric'),
    });
  });

  it('gives a row its seats and the space between them', () => {
    const draft = { ...shapeDraftOf(speech, row, 'metric'), spacing: '20' };

    expect(shapeRead(speech, row, draft, 'metric').fields.map(({ error }) => error)).toEqual([
      null,
      speech.t('seating.spacingRange', { min: '40', max: '100' }),
    ]);
    expect(shapeRead(speech, row, { ...draft, spacing: '60' }, 'metric').change).toMatchObject({
      kind: 'row',
      changes: { spacingCm: 60 },
    });
  });
});

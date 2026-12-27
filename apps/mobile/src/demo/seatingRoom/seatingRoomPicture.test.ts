import { describe, expect, it } from 'vitest';

import { pictureOf } from './seatingRoomPicture.ts';
import { ROW, SINGLE, WEDDING, WITH_ROW_AND_SEAT } from './seatingRoomSample.ts';

describe('the picture of the room', () => {
  it('is to scale in the width there is', () => {
    const wide = { ...WEDDING, widthCm: 3000, lengthCm: 1200 };
    const { scale, width, height } = pictureOf(wide, 300);
    expect([scale, width, height]).toEqual([0.1, 300, 120]);
  });

  it('is at most 200 high, and then narrower', () => {
    const long = { ...WEDDING, widthCm: 1000, lengthCm: 4000 };
    expect(pictureOf(long, 300)).toMatchObject({ width: 50, height: 200 });
  });

  it('has the rows and the single seats of a plan made elsewhere, as well as its tables', () => {
    const { places } = pictureOf(WITH_ROW_AND_SEAT, 300);
    const at = (id: string) => places.find(({ item }) => item.one.id === id)?.mark;
    expect(places).toHaveLength(13);
    expect(at(ROW)).toMatchObject({ round: false, long: 5 });
    expect(at(SINGLE)).toMatchObject({ round: true, radius: 3 });
  });

  it('keeps what stands in the room inside it', () => {
    const { width, features } = pictureOf(WEDDING, 300);
    expect(features).toHaveLength(WEDDING.features.length);
    for (const { box } of features) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 0.01);
    }
  });
});

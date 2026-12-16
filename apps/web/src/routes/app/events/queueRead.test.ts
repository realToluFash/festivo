import type { QueuePlaceRead } from '@soirely/domain';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { placeLine } from './queueRead.ts';

function place(
  course: Partial<QueuePlaceRead['course']>,
  more: Partial<QueuePlaceRead> = {},
): QueuePlaceRead {
  return {
    key: 'table:5',
    kind: 'table',
    name: 'Table 5',
    seats: [],
    seated: 4,
    offered: (more.toServe ?? 0) > 0,
    toServe: 0,
    owed: 0,
    owedSince: null,
    served: false,
    trays: [],
    course: { due: 4, served: 0, choice: 0, onTray: 0, kitchen: 0, ...course },
    flags: [],
    ...more,
  };
}

const read = (one: QueuePlaceRead): string => placeLine(i18next.t, one).replaceAll(' ', ' ');

describe('a table’s line counts the guests waiting for a choice (sc-148469)', () => {
  it('comes straight after served and before to serve, for one guest and for two', () => {
    expect(read(place({ choice: 1 }, { toServe: 3 }))).toBe(
      '0 of 4 served · 1 waiting for a choice · 3 to serve',
    );
    expect(read(place({ due: 10, served: 2, choice: 2 }, { toServe: 6, owed: 1 }))).toBe(
      '2 of 10 served · 2 waiting for a choice · 6 to serve · 1 owed',
    );
  });

  it('is never shown at 0, and a table with nobody waiting reads as before', () => {
    expect(read(place({ due: 8, served: 3, onTray: 2, kitchen: 2 }, { toServe: 1 }))).toBe(
      '3 of 8 served · 1 to serve · 2 on a tray · 2 waiting on the kitchen',
    );
  });

  it('keeps each count’s words together, so a narrow line wraps only between counts, after the dot', () => {
    const line = placeLine(i18next.t, place({ choice: 1 }, { toServe: 3 }));

    expect(line.split(' ')).toEqual(['0 of 4 served ·', '1 waiting for a choice ·', '3 to serve']);
  });
});

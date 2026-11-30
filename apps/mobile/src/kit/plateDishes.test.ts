import type { SeatPlateOptions } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { afterReadAgain, dishesOnOpen, dishesUnread } from './plateDishes.ts';

const seats: SeatPlateOptions[] = [];

describe('dishesOnOpen', () => {
  it('reads again when the form opens on a plate draft, as after a turn remounts it', () => {
    expect(dishesOnOpen('plate')).toBe('reading');
  });

  it('asks nothing until Change a plate is chosen', () => {
    expect(dishesOnOpen('table')).toBe('notAsked');
    expect(dishesOnOpen(null)).toBe('notAsked');
  });
});

describe('dishesUnread', () => {
  it('holds the unread line only once a read has failed or found no connection', () => {
    expect(dishesUnread('unread')).toBe(true);
    expect(dishesUnread('offline')).toBe(true);
    expect(dishesUnread('notAsked')).toBe(false);
    expect(dishesUnread('reading')).toBe(false);
    expect(dishesUnread(seats)).toBe(false);
  });
});

describe('afterReadAgain', () => {
  it('reads nothing offline: the dishes stay unread and the connection line is said', () => {
    expect(afterReadAgain('unread', 'offline')).toEqual({
      dishes: 'unread',
      offline: true,
      say: 'offline',
    });
  });

  it('keeps the unread line, saying nothing new, when the read fails again', () => {
    expect(afterReadAgain('offline', 'unread')).toEqual({
      dishes: 'unread',
      offline: false,
      say: null,
    });
  });

  it('puts the dishes in the line’s place and says they are read', () => {
    expect(afterReadAgain('unread', seats)).toEqual({ dishes: seats, offline: false, say: 'read' });
  });
});

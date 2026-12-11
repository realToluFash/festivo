import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { undoSaid } from './floorUndoSaid.ts';

const t = ((key: string, options?: Record<string, string>) =>
  `${key}(${Object.entries(options ?? {})
    .map(([name, value]) => `${name}=${value}`)
    .join(',')})`) as unknown as TFunction;

describe('what is read out when Undo appears (sc-102799)', () => {
  it('says the step, then how long Undo lasts', () => {
    expect(undoSaid(t, 'Kemi Oke: Wait for all', '21:40', false)).toBe(
      'service.floor.undoSaid(line=Kemi Oke: Wait for all,until=service.floor.undoUntil(time=21:40))',
    );
  });

  it('adds that the tap is waiting to send when it is kept', () => {
    expect(undoSaid(t, 'Kemi Oke: Wait for all', '21:40', true)).toBe(
      'service.floor.undoSaidKept(line=Kemi Oke: Wait for all,until=service.floor.undoUntil(time=21:40),waiting=service.waitingToSend())',
    );
  });
});

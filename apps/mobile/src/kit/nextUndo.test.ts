import {
  ApiError,
  type KeptServiceTap,
  keptServiceTap,
  memoryServiceTapStore,
  sendServiceTaps,
} from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { keptSubjects, undoLasts } from './nextUndo.ts';

const AT = new Date('2027-03-06T19:00:00Z');

const mark = keptServiceTap(
  'e1',
  { kind: 'mark', trayId: 't1', plateId: 'ada', item: 'rice', mark: 'on' },
  { plates: { ada: 'dishing' } },
  'mark',
  AT,
);
const check = keptServiceTap(
  'e1',
  { kind: 'check', trayId: 't1' },
  { plates: { ada: 'dishing', bola: 'dishing' } },
  'check',
  AT,
);

function tookOff(): ApiError {
  return new ApiError(
    {
      type: 'https://soirely.com/errors/service_changed',
      title: 'Changed',
      status: 409,
      changed: [{ plateId: 'ada', guestId: 'g-ada', table: 'T1', onTray: false, by: 'Tomi' }],
    } as never,
    new Response(null, { status: 409 }),
  );
}

describe("Next's plate example of a chain on the tray (sc-97571, sc-1361)", () => {
  it('ends with one Not sent line, no Undo and nothing waiting', async () => {
    const store = memoryServiceTapStore([mark, check]);
    let undo = undoLasts(
      { subject: 't1', kept: true },
      keptSubjects((await store.load()) as KeptServiceTap[]),
    );
    expect(undo).toEqual({ subject: 't1', kept: true, seen: true });

    const sent = await sendServiceTaps(store, async (one) => {
      if (one.key === 'mark') throw tookOff();
    });

    expect(sent.refused).toHaveLength(1);
    expect(sent.refused[0]?.lines).toEqual([
      { kind: 'offTray', plateId: 'ada', guestId: 'g-ada', table: 'T1', by: 'Tomi' },
    ]);
    expect(sent.dropped.map((one) => one.key)).toEqual(['check']);
    expect(sent.left).toEqual([]);

    undo = undoLasts(undo, keptSubjects(sent.left));
    expect(undo).toBeNull();
  });

  it('keeps the Undo of a step sent live, and of a kept step not yet seen waiting', () => {
    const live = { subject: 't1', kept: false };
    expect(undoLasts(live, new Set())).toBe(live);

    const kept = { subject: 't1', kept: true };
    expect(undoLasts(kept, new Set())).toBe(kept);
  });
});

describe('a kept mark waits beside its own item (sc-1361)', () => {
  it('names the item it marks and not the plate’s other items', () => {
    const waiting = keptSubjects([mark]);

    expect(waiting.has('ada.rice')).toBe(true);
    expect(waiting.has('ada.stew')).toBe(false);
  });
});

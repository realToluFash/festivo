import { draftChips } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { lastCount } from './lastCount.ts';

describe('the not-replied count the assistant’s reminder chip reads (sc-147479)', () => {
  it('keeps the last count read when going offline hides it', () => {
    const read = lastCount(null, 'e1', 3);

    expect(lastCount(read, 'e1', null)).toEqual({ eventId: 'e1', count: 3 });
  });

  it('keeps the reminder chip offline once a count of 1 or more was read', () => {
    const said = {
      manage: true,
      draftingOn: true,
      closed: false,
      today: '2026-12-01',
      firstDay: '2026-12-20',
      lastDay: '2026-12-20',
    };
    const offline = lastCount(lastCount(null, 'e1', 2), 'e1', null);

    expect(draftChips({ ...said, notReplied: offline?.count ?? 0 })).toEqual(['reminder']);
  });

  it('has no count when none was ever read', () => {
    expect(lastCount(null, 'e1', null)).toBeNull();
  });

  it('never carries one event’s count to another', () => {
    expect(lastCount({ eventId: 'e1', count: 3 }, 'e2', null)).toBeNull();
  });

  it('takes a newer count, and keeps the same one unchanged', () => {
    const held = { eventId: 'e1', count: 3 };

    expect(lastCount(held, 'e1', 0)).toEqual({ eventId: 'e1', count: 0 });
    expect(lastCount(held, 'e1', 3)).toBe(held);
  });
});

import { describe, expect, it } from 'vitest';

import { asServiceRead } from './serviceRead.ts';

const readWith = (table: Record<string, unknown>) => ({
  course: { id: 'c1', name: 'Starter' },
  items: [],
  trays: [],
  tables: [{ kind: 'block', guests: [], ...table }],
});

describe('asServiceRead', () => {
  it('parses a block of single seats with no name and keeps its seats in order', () => {
    const read = asServiceRead(
      readWith({ key: 'block:none:1', name: null, seats: ['1', '2', '10'] }),
    );

    expect(read?.tables[0]).toMatchObject({ name: null, seats: ['1', '2', '10'] });
  });

  it('reads a table without seats as having none', () => {
    const read = asServiceRead(readWith({ key: 't1', name: 'Table 1' }));

    expect(read?.tables[0]).toMatchObject({ name: 'Table 1', seats: [] });
  });
});

describe('a tray in the read', () => {
  const tray = {
    id: 'tr1',
    courseId: 'c1',
    table: 't1',
    waiter: { id: 'w1', name: 'Bisi Adebayo' },
    plates: [],
    stops: [],
    steps: [],
  };
  const parsed = (extra: Record<string, unknown>) =>
    asServiceRead({ ...readWith({ key: 't1', name: 'Table 2' }), trays: [{ ...tray, ...extra }] })
      ?.trays[0];

  it('keeps who paused it and when, so a station marks it Paused', () => {
    expect(
      parsed({ paused: { at: '2026-12-10T13:11:00Z', by: { id: 'u1', name: 'QA Tester' } } })
        ?.paused,
    ).toEqual({ at: '2026-12-10T13:11:00Z', by: { id: 'u1', name: 'QA Tester' } });
  });

  it('keeps a tray whose people are erased, still paused (sc-207713)', () => {
    const read = parsed({
      waiter: null,
      paused: { at: '2026-12-10T13:11:00Z', by: null },
      steps: [{ step: 'started', at: '2026-12-10T13:00:00Z', by: null }],
    });

    expect(read?.waiter).toBeNull();
    expect(read?.paused).toEqual({ at: '2026-12-10T13:11:00Z', by: null });
    expect(read?.steps).toEqual([{ step: 'started', at: '2026-12-10T13:00:00Z', by: null }]);
  });

  it('refuses a tray whose waiter is there with no name', () => {
    expect(
      asServiceRead({
        ...readWith({ key: 't1', name: 'Table 2' }),
        trays: [{ ...tray, waiter: { id: 'w1' } }],
      }),
    ).toBeNull();
  });

  it('reads a tray that is not paused as null', () => {
    expect(parsed({ paused: null })?.paused).toBeNull();
  });
});

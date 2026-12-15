import { ApiError } from '@soirely/api-client';
import type { RunOutPanelRead } from '@soirely/domain';
import { expect, it, vi } from 'vitest';

import { runOutReads } from './runOutReads.ts';

const main = { courseId: 'main', item: 'chicken' };
const starter = { courseId: 'starter', item: 'chicken' };

function panel(target = main): RunOutPanelRead {
  return {
    item: {
      key: target.item,
      name: 'Chicken',
      course: { id: target.courseId, name: target.courseId },
      station: null,
    },
    runOut: { at: '2026-12-15T20:22:00Z', by: null },
    standing: null,
    choices: [{ key: 'beef', name: 'Beef', covers: 1 }],
    without: { covers: 1 },
    ask: { covers: 1 },
    asking: null,
    waiting: [],
    changed: [],
  };
}

it('opens the full warmed panel offline without making another request', async () => {
  const fetch = vi.fn().mockImplementation(async (target) => panel(target));
  const reads = runOutReads(fetch);
  reads.warm([main, starter], true);
  await Promise.all([reads.read(main), reads.read(starter)]);

  await expect(reads.open(starter, false)).resolves.toEqual(panel(starter));
  await expect(reads.open(main, false)).resolves.toEqual(panel(main));
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('keeps the last read after a connection failure and gets the current read when online', async () => {
  const first = panel();
  const next = { ...first, choices: [] };
  const fetch = vi.fn().mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('offline'));
  const reads = runOutReads(fetch);
  await reads.read(main);
  await expect(reads.read(main)).rejects.toThrow('offline');
  await expect(reads.open(main, false)).resolves.toBe(first);

  fetch.mockResolvedValueOnce(next);
  await expect(reads.open(main, true)).resolves.toBe(next);
  await expect(reads.open(main, false)).resolves.toBe(next);
});

it('drops cached details when a run-out leaves the read or the API refuses access', async () => {
  const denied = new ApiError({ status: 403, type: 'forbidden', title: 'Forbidden' });
  const fetch = vi.fn().mockResolvedValue(panel());
  const reads = runOutReads(fetch);
  await reads.read(main);
  fetch.mockRejectedValue(denied);
  await expect(reads.read(main)).rejects.toBe(denied);
  await expect(reads.open(main, false)).rejects.toBe(denied);

  fetch.mockResolvedValueOnce(panel());
  await reads.read(main);
  reads.warm([], true);
  await expect(reads.open(main, false)).rejects.toBe(denied);
});

it('uses the post-write read even when an older request finishes later', async () => {
  const old = Promise.withResolvers<RunOutPanelRead>();
  const next = { ...panel(), choices: [] };
  const fetch = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValueOnce(next);
  const reads = runOutReads(fetch);
  const first = reads.read(main);
  await expect(reads.read(main, true)).resolves.toBe(next);
  old.resolve(panel());
  await first;

  await expect(reads.open(main, false)).resolves.toBe(next);
});

import { expect, it, vi } from 'vitest';

import { measureOfflineBand } from './measureOfflineBand.ts';

it('notifies subscribers only when the band height changes and stops on unsubscribe', () => {
  const band = measureOfflineBand();
  const listener = vi.fn();
  const unsubscribe = band.subscribe(listener);

  band.resize(0);
  band.resize(52);
  band.resize(52);

  expect(band.height()).toBe(52);
  expect(listener.mock.calls).toEqual([[52]]);

  unsubscribe();
  band.resize(0);

  expect(band.height()).toBe(0);
  expect(listener.mock.calls).toEqual([[52]]);
});

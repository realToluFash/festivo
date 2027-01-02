import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { cssRule, stylesheet } from '../../test-styles.ts';
import { routes } from '../index.tsx';
import { OFFLINE_FACE } from './useOfflineFace.ts';

const AT = '2027-03-06T19:40:00+01:00';
const PAGES = [
  [
    'crew page',
    '/crew/tok',
    { kind: 'order', eventId: 'ev_1', locale: 'en', at: AT, opensAt: null, days: [] },
    'Event schedule',
  ],
  [
    'cue page with nothing on',
    '/c/tok',
    { kind: 'ended', name: 'Tunde', locale: 'en', at: AT },
    'No more cues today.',
  ],
] as const;

describe('The offline line’s face (sc-216032)', () => {
  const fonts = document.fonts as unknown as { load?: (font: string) => Promise<unknown> };

  beforeEach(() => {
    vi.stubGlobal(
      'EventSource',
      class {
        close(): void {}
      },
    );
  });

  afterEach(() => {
    delete fonts.load;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function open(path: string, answer: unknown) {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } }),
    );
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  }

  it('is the weight the line is drawn in', () => {
    const weight = OFFLINE_FACE.split(' ')[0];

    expect(cssRule('.cue-asof', stylesheet(import.meta.dirname, 'cuePage.css'))).toContain(
      `font-weight: ${weight};`,
    );
  });

  it.each(PAGES)('is asked for on the %s while online', async (_, path, answer, heading) => {
    fonts.load = vi.fn(() => Promise.resolve([]));
    open(path, answer);

    await screen.findByRole('heading', { name: heading });
    expect(fonts.load).toHaveBeenCalledWith(OFFLINE_FACE);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each(PAGES)('never holds up the %s', async (_, path, answer, heading) => {
    fonts.load = vi.fn(() => new Promise(() => {}));
    open(path, answer);

    expect(await screen.findByRole('heading', { name: heading })).toBeDefined();
  });

  it.each(PAGES)(
    'leaves the %s as it is when its file is blocked',
    async (_, path, answer, heading) => {
      fonts.load = vi.fn(() => Promise.reject(new DOMException('blocked', 'NetworkError')));
      open(path, answer);

      expect(await screen.findByRole('heading', { name: heading })).toBeDefined();
    },
  );
});

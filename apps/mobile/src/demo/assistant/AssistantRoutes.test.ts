import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (name: string) =>
  readFileSync(join('src', 'demo', 'assistant', name), 'utf8').match(/<EventScreen[^>]*\/>/u)?.[0];

describe('each assistant demo opens on its own area, since EventScreen opens Guests whenever guests is set (sc-147449)', () => {
  it('opens /demo/assistant-seating on Seating', () => {
    const screen = source('SeatRoute.tsx');

    expect(screen).toMatch(/area="seating"/u);
    expect(screen).not.toMatch(/guests=/u);
  });

  it('opens /demo/assistant-running-order on Schedule', () => {
    const screen = source('RunRoute.tsx');

    expect(screen).toMatch(/area="schedule"/u);
    expect(screen).not.toMatch(/guests=/u);
  });

  it('gives /demo/assistant a guests state only when its state opens on Guests', () => {
    const route = readFileSync(join('src', 'demo', 'assistant', 'Route.tsx'), 'utf8');

    expect(route).toMatch(/start\.area !== 'guests' \? null :/u);
    expect(source('Route.tsx')).toMatch(/area=\{start\.area\}\s+guests=\{guests\}/u);
  });
});

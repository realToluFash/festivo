import { readFileSync } from 'node:fs';

import type { ListedEvent } from '@soirely/api-client';
import { NotReached } from '@soirely/domain';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  discardEventsLoadOnFailure,
  eventsRead,
  forgetEventsRead,
  initialEventsLoad,
  keepEventsLoad,
  type HomeLoad,
} from './eventsRead.ts';

const drafts = {
  unfinished: [{ id: 'draft-1', name: 'A wedding' } as ListedEvent],
  past: [],
  pastTotal: 0,
  pastPages: 1,
  at: new Date('2026-12-20T09:32:00Z'),
} satisfies HomeLoad;

describe('Events reopened in the same organisation during an outage (sc-188919)', () => {
  beforeEach(forgetEventsRead);

  it('starts cold without a result and reopens with the last successful drafts and timestamp', () => {
    const read = eventsRead();
    expect(initialEventsLoad(read)).toEqual({ kind: 'loading' });
    keepEventsLoad(read, drafts);

    const expected = { ...drafts, kind: 'loaded', refreshing: false };
    expect(initialEventsLoad(eventsRead())).toEqual(expected);

    discardEventsLoadOnFailure(read, drafts, new NotReached());
    expect(initialEventsLoad(eventsRead())).toEqual(expected);
  });

  it('discards a reached failure unless a newer load has landed', () => {
    const read = eventsRead();
    const newer = { ...drafts, unfinished: [], at: new Date('2026-12-20T09:40:00Z') };
    const error = new Error('Soirely answered with an error');
    keepEventsLoad(read, drafts);
    keepEventsLoad(read, newer);

    discardEventsLoadOnFailure(read, drafts, error);
    expect(initialEventsLoad(eventsRead())).toEqual({
      ...newer,
      kind: 'loaded',
      refreshing: false,
    });

    discardEventsLoadOnFailure(read, newer, error);
    expect(initialEventsLoad(eventsRead())).toEqual({ kind: 'loading' });
  });

  it('wires the retained read to Events mount and reload outcomes', () => {
    const screen = readFileSync(new URL('./components/EventsScreen.tsx', import.meta.url), 'utf8');

    expect(screen).toContain('const [load, setLoad] = useState(() => initialEventsLoad(read));');
    expect(screen).toContain('setLoad(keepEventsLoad(read, loaded));');
    expect(screen).toContain('discardEventsLoadOnFailure(read, previous, error);');
  });
});

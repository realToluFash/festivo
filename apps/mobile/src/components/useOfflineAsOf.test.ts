import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface EffectSlot {
  deps: readonly unknown[] | undefined;
  cleanup?: (() => void) | undefined;
}

const held = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  queued: [] as (() => void)[],
  dirty: false,
}));

function same(was: readonly unknown[] | undefined, now: readonly unknown[] | undefined): boolean {
  return (
    was != null && now != null && was.length === now.length && was.every((one, i) => one === now[i])
  );
}

vi.mock('react', async (actual) => ({
  ...(await actual<typeof import('react')>()),
  useState: <T>(initial: T | (() => T)) => {
    const slot = held.at++;
    if (!(slot in held.slots))
      held.slots[slot] = typeof initial === 'function' ? (initial as () => T)() : initial;

    return [
      held.slots[slot],
      (next: T) => {
        if (next === held.slots[slot]) return;
        held.slots[slot] = next;
        held.dirty = true;
      },
    ];
  },
  useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
    const slot = held.at++;
    const was = held.slots[slot] as EffectSlot | undefined;
    if (was != null && same(was.deps, deps)) return;
    const now: EffectSlot = { deps };
    held.slots[slot] = now;
    held.queued.push(() => {
      was?.cleanup?.();
      now.cleanup = effect() ?? undefined;
    });
  },
}));
const t = (key: string, words?: { day?: string; time?: string }) =>
  `${key} ${words?.day ?? ''} ${words?.time ?? ''}`.replace(/ +/g, ' ').trim();
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en-GB' }));

const { useOfflineAsOf: offlineAsOf } = await import('./useOfflineAsOf.ts');

let shown: string | null = null;

function render(at: Date | null): void {
  for (let pass = 0; pass < 20; pass += 1) {
    held.at = 0;
    held.dirty = false;
    shown = offlineAsOf(at);
    const queued = held.queued.splice(0);
    queued.forEach((run) => run());
    if (!held.dirty && held.queued.length === 0) return;
  }
  throw new Error('the hook never settled');
}

describe('Offline · as of, on the seating plan and the band (sc-5034)', () => {
  const read = new Date(2026, 11, 10, 23, 50);

  beforeEach(() => {
    held.slots = [];
    vi.useFakeTimers({ now: read });
  });

  afterEach(() => {
    for (const slot of held.slots) (slot as Partial<EffectSlot> | undefined)?.cleanup?.();
    vi.useRealTimers();
  });

  it('gives the time the plan was last read', () => {
    render(read);

    expect(shown).toBe('offline.asOf 23:50');
  });

  it('turns to the day’s wording at midnight on a plan left open across it', () => {
    render(read);

    vi.advanceTimersByTime(20 * 60_000);
    render(read);

    expect(shown).toMatch(/^offline\.asOfDay .+ 23:50$/);
  });

  it('is gone once the plan is read again', () => {
    render(read);

    render(null);

    expect(shown).toBeNull();
  });
});

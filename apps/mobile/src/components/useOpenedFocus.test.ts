import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WindowArrival } from './openedFocus.ts';

const device = vi.hoisted(() => ({
  arrival: 'arrived' as WindowArrival,
  raised: 0,
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('./keyboardWatch.ts', () => ({ raiseKeysOn: () => (device.raised += 1) }));
vi.mock('./screenReaderFocus.ts', () => ({ useScreenReader: () => false }));

// Just enough of React for one hook: state and refs keep their slot, and an effect whose deps changed is cleaned up and run after the render.
const hook = vi.hoisted(() => ({
  slots: [] as unknown[],
  at: 0,
  due: [] as (() => void)[],
  changed: false,
}));
vi.mock('react', () => {
  const slot = <T>(first: () => T): T => (hook.slots[hook.at++] ??= first()) as T;
  return {
    createContext: () => ({}),
    useContext: () => device.arrival,
    useRef: (value: unknown) => slot(() => ({ current: value })),
    useState: (first: unknown) => {
      const state = slot(() => ({ value: typeof first === 'function' ? first() : first }));
      const set = (next: (was: unknown) => unknown) => {
        state.value = next(state.value);
        hook.changed = true;
      };
      return [state.value, set];
    },
    useEffect: (effect: () => (() => void) | undefined, deps: unknown[]) => {
      const last = slot(() => ({
        deps: undefined as unknown[] | undefined,
        clean: undefined as (() => void) | undefined,
      }));
      if (last.deps != null && deps.every((dep, i) => Object.is(dep, last.deps?.[i]))) return;
      last.deps = deps;
      hook.due.push(() => {
        last.clean?.();
        last.clean = effect();
      });
    },
  };
});

const { useOpenedFocus: hooked } = await import('./useOpenedFocus.ts');
const { pickerOpened } = await import('./focusedField.ts');
vi.useFakeTimers();

let focused = false;
function render(): void {
  hook.changed = false;
  hook.at = 0;
  const { input } = hooked(true, focused);
  input.current ??= {} as NonNullable<typeof input.current>;
  hook.due.splice(0).forEach((run) => run());
}

function focusIs(now: boolean): void {
  focused = now;
  render();
}

function pass(ms: number): void {
  for (let at = 0; at < ms; at += 10) {
    vi.advanceTimersByTime(10);
    if (hook.changed) render();
  }
}

describe('a picker opened soon after its form ends the focus the form opened with (sc-104924)', () => {
  beforeEach(() => {
    vi.clearAllTimers();
    Object.assign(hook, { slots: [], due: [], changed: false });
    Object.assign(device, { arrival: 'arrived', raised: 0 });
    focused = false;
  });

  it('sends focus again to a field that lost it with no picker opened', () => {
    render();
    focusIs(true);
    pass(600);
    expect(device.raised).toBe(1);

    focusIs(false);
    expect(device.raised).toBe(2);
  });

  it('brings no keys back on the field the menu let go of as it closed', () => {
    render();
    focusIs(true);
    pass(600);

    pickerOpened();
    pass(200);
    focusIs(false);
    pass(5000);

    expect(device.raised).toBe(1);
  });

  it('raises no keys over a picker opened on a tablet before the field’s one raise', () => {
    device.arrival = 'still';
    render();
    pass(200);
    pickerOpened();
    pass(5000);

    expect(device.raised).toBe(0);
  });

  it('makes that raise on a tablet with no picker opened', () => {
    device.arrival = 'still';
    render();
    pass(5000);

    expect(device.raised).toBe(1);
  });
});

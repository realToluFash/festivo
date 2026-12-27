import { beforeEach, describe, expect, it, vi } from 'vitest';

const focus = vi.hoisted(() => ({ count: 0 }));
vi.mock('../../components/Field.tsx', () => ({ focusChecked: () => (focus.count += 1) }));

// Just enough of React for one hook: refs keep their slot, and an effect whose deps changed runs after the render.
const hook = vi.hoisted(() => ({ slots: [] as unknown[], at: 0, due: [] as (() => void)[] }));
vi.mock('react', () => {
  const slot = <T>(first: () => T): T => (hook.slots[hook.at++] ??= first()) as T;
  return {
    useRef: (value: unknown) => slot(() => ({ current: value })),
    useEffect: (effect: () => void, deps: unknown[]) => {
      const last = slot(() => ({ deps: undefined as unknown[] | undefined }));
      if (last.deps != null && deps.every((dep, i) => Object.is(dep, last.deps?.[i]))) return;
      last.deps = deps;
      hook.due.push(effect);
    },
  };
});

const { useOtherCursor: hooked } = await import('./useOtherCursor.ts');

const field = { current: null };
let ticked: string[] = [];

function render(): (code: string) => void {
  hook.at = 0;
  const tick = hooked<string>(ticked.includes('other'), field, (code) => {
    ticked = ticked.includes(code) ? ticked.filter((each) => each !== code) : [...ticked, code];
  });
  hook.due.splice(0).forEach((run) => run());
  return tick;
}

function tap(code: string): void {
  render()(code);
  render();
}

describe('ticking Other puts the cursor in its box (sc-190502)', () => {
  beforeEach(() => {
    Object.assign(hook, { slots: [], due: [] });
    focus.count = 0;
    ticked = [];
  });

  it('sends the cursor to the box once, on the host’s tick of Other', () => {
    tap('other');
    expect(focus.count).toBe(1);

    render();
    expect(focus.count).toBe(1);
  });

  it('leaves the keys down on a form opening with Other already ticked, and on an ordinary option', () => {
    ticked = ['other'];
    render();
    tap('peanuts');
    expect(focus.count).toBe(0);
  });

  it('owes nothing on the untick, and the cursor again on the retick', () => {
    tap('other');
    tap('other');
    expect(focus.count).toBe(1);

    tap('other');
    expect(focus.count).toBe(2);
  });
});

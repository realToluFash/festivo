import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewInstance } from 'react-native';

const focus = vi.hoisted(() => ({ count: 0, cancelled: 0 }));
vi.mock('../../components/Field.tsx', () => ({
  focusNewField: () => {
    focus.count += 1;
    return () => (focus.cancelled += 1);
  },
}));

const keysBack = vi.hoisted(() => ({ count: 0, cancelled: 0 }));
vi.mock('./useHiddenKeysBack.ts', () => ({
  useHiddenKeysBack: () => () => {
    keysBack.count += 1;
    return () => (keysBack.cancelled += 1);
  },
}));

const brought = vi.hoisted(() => vi.fn());
const answers = vi.hoisted(() => ({ on: 0 }));
vi.mock('../../components/Screen.tsx', () => ({ ScreenScroll: {} }));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 500, bringIntoView: brought }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  keyboardTopNow: () => 600,
  settledLift: () => ({ lift: () => {}, cancel: () => {} }),
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Keyboard: { addListener: () => ({ remove: () => {} }) },
}));

// Just enough of React for one hook: refs keep their slot, and an effect whose deps changed runs after the render.
const hook = vi.hoisted(() => ({ slots: [] as unknown[], at: 0, due: [] as (() => void)[] }));
vi.mock('react', () => {
  const slot = <T>(first: () => T): T => (hook.slots[hook.at++] ??= first()) as T;
  return {
    useContext: () => ({ answering: (on: boolean) => (answers.on += on ? 1 : -1) }),
    useCallback: <T>(callback: T) => callback,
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
const { fieldFocused, fieldReshaped } = await import('../../components/focusedField.ts');
const { useFocusedFieldInSight } = await import('../../components/focusedFieldInSight.ts');

const field = { current: null };
let ticked: string[] = [];
let leaving: ((() => void) | void)[] = [];

function render(): (code: string) => void {
  hook.at = 0;
  const tick = hooked<string>(ticked.includes('other'), field, (code) => {
    ticked = ticked.includes(code) ? ticked.filter((each) => each !== code) : [...ticked, code];
  });
  leaving.push(...hook.due.splice(0).map((run) => run()));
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

  it('calls off Android’s late raise of the keys as the box goes', () => {
    leaving = [];
    focus.cancelled = 0;
    tap('other');
    leaving.forEach((leave) => leave?.());
    expect(focus.cancelled).toBe(1);
  });

  it('owes nothing on the untick, and the cursor again on the retick', () => {
    tap('other');
    tap('other');
    expect(focus.count).toBe(1);

    tap('other');
    expect(focus.count).toBe(2);
  });
});

describe('the keys an iPad’s hide key put away (D190502-02)', () => {
  it('are looked for on each tick of Other, and no longer once the box goes', () => {
    Object.assign(hook, { slots: [], due: [] });
    Object.assign(keysBack, { count: 0, cancelled: 0 });
    ticked = [];
    leaving = [];
    tap('other');
    expect(keysBack).toEqual({ count: 1, cancelled: 0 });

    leaving.forEach((leave) => leave?.());
    expect(keysBack.cancelled).toBe(1);
  });
});

describe('the form’s scroll as Other is ticked with another field focused (D190502-01)', () => {
  const diet = { name: 'Which diet?' } as unknown as ViewInstance;
  const allergy = { name: 'Which allergy?' } as unknown as ViewInstance;
  let unmount: ((() => void) | void)[] = [];
  const broughtFields = () => brought.mock.calls.map((call) => call[1]);

  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(hook, { slots: [], at: 0, due: [] });
    useFocusedFieldInSight({ current: null }, { current: 0 }, undefined, () => answers.on > 0);
    unmount = hook.due.splice(0).map((run) => run());
    Object.assign(hook, { slots: [], at: 0 });
    ticked = [];
    leaving = [];
    fieldFocused(diet);
    answers.on = 0;
    brought.mockClear();
  });

  afterEach(() => {
    unmount.forEach((end) => end?.());
    fieldFocused(null);
    vi.useRealTimers();
  });

  it('goes to the new box, never after the old field its opening pushed down', () => {
    tap('other');
    fieldReshaped(diet);
    expect(brought).not.toHaveBeenCalled();

    fieldFocused(allergy);
    expect(broughtFields()).toEqual([allergy]);
  });

  it('follows the focused field again once focus has landed', () => {
    tap('other');
    fieldFocused(allergy);
    brought.mockClear();

    fieldReshaped(allergy);
    expect(broughtFields()).toEqual([allergy]);
    expect(answers.on).toBe(0);
  });

  it('is let go when focus never lands, and by an untick', () => {
    tap('other');
    vi.advanceTimersByTime(500);
    expect(answers.on).toBe(0);

    tap('other');
    tap('other');
    tap('other');
    expect(answers.on).toBe(0);
  });

  it('is let go at once as the form is left', () => {
    tap('other');
    expect(answers.on).toBe(1);

    leaving.forEach((leave) => leave?.());
    expect(answers.on).toBe(0);
  });

  it('is not held by an ordinary option', () => {
    tap('peanuts');
    fieldReshaped(diet);
    expect(broughtFields()).toEqual([diet]);
  });
});

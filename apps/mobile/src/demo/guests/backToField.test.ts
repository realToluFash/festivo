import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { TextInputInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ cursor: null as unknown, keysUp: false, reader: null as unknown }));
vi.mock('../../components/Field.tsx', () => ({
  focusChecked: (field: { current: unknown }) =>
    Object.assign(at, { cursor: field.current, keysUp: true }),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: unknown) => Object.assign(at, { reader: view }),
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 500 }));

vi.mock('../../components/keyboardWatch.ts', () => ({
  raiseWatched: (field: TextInputInstance, first: () => void) =>
    raiseAndWatch(androidKeys, field, first),
}));

const { endRaiseWatch, holdKeysForAsk, raiseAndWatch } = await import('../../kit/keyboard.ts');
const { BACK_TO_FIELD_MS, leaveQuestion } = await import('../../components/backToField.ts');

const email = { name: 'email' } as unknown as TextInputInstance;
const companion = { name: 'companion' } as unknown as TextInputInstance;

const FOCUS_LANDS_MS = 100;

const release = vi.fn();
const raise = vi.fn((to: TextInputInstance) => Object.assign(at, { cursor: to, keysUp: true }));
const focusKeysDown = vi.fn((to: TextInputInstance) => {
  setTimeout(() => Object.assign(at, { cursor: to, keysUp: false }), FOCUS_LANDS_MS);
});
const androidKeys = {
  focused: () => at.cursor as TextInputInstance | null,
  up: () => at.keysUp,
  raise,
  retry: {
    everyMs: 350,
    times: 6,
    later: (run: () => void, afterMs: number) => {
      const timer = setTimeout(run, afterMs);

      return () => clearTimeout(timer);
    },
    onShown: () => () => {},
    mounted: () => true,
  },
};

/** Android's own steps: a kept question hands its field focus back only once that field can take it. */
function questionOver(field: TextInputInstance, keysUp: boolean) {
  Object.assign(at, { cursor: field, keysUp, reader: null });

  return holdKeysForAsk<TextInputInstance>({
    ...androidKeys,
    putDown: () => Object.assign(at, { cursor: null, keysUp: false }),
    inert: () => release,
    focusKeysDown,
  });
}

describe('leaving a question for the first matching field (sc-202200)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });
  afterEach(() => {
    endRaiseWatch();
    vi.useRealTimers();
  });

  it.each([
    ['another field, keys down', companion, false],
    ['another field, keys up', companion, true],
    ['the matching field, keys down', email, false],
    ['the matching field, keys up', email, true],
  ])('puts the cursor, the keys and the screen reader on it from %s', (_from, held, keysUp) => {
    const goesTo = { current: { current: email } };

    expect(leaveQuestion(questionOver(held, keysUp), true, goesTo)).toBeNull();
    vi.runAllTimers();

    expect(at).toEqual({ cursor: email, keysUp: true, reader: email });
    expect(release).toHaveBeenCalledTimes(1);
    expect(raise).not.toHaveBeenCalled();
    expect(focusKeysDown).not.toHaveBeenCalled();
  });

  it('raises the keys on it again when Android drops its focus after the move (sc-108268)', () => {
    leaveQuestion(questionOver(email, true), true, { current: { current: email } });
    vi.advanceTimersByTime(BACK_TO_FIELD_MS);
    Object.assign(at, { cursor: null, keysUp: false });
    vi.runAllTimers();

    expect(raise).toHaveBeenCalledExactlyOnceWith(email);
    expect(at).toEqual({ cursor: email, keysUp: true, reader: email });
  });

  it('gives the keys back to the field it opened over when it names none', () => {
    expect(leaveQuestion(questionOver(companion, true), true, { current: null })).toBe(companion);
    vi.runAllTimers();

    expect(at).toMatchObject({ cursor: companion, keysUp: true });
  });

  it('goes there on Android’s Back, which closes the question without its own button', () => {
    leaveQuestion(questionOver(companion, false), false, { current: { current: email } });
    vi.runAllTimers();

    expect(at).toEqual({ cursor: email, keysUp: true, reader: email });
  });

  it('moves nothing when it closes with no way back used', () => {
    expect(leaveQuestion(questionOver(companion, true), false, { current: null })).toBeNull();
    vi.runAllTimers();

    expect(at).toEqual({ cursor: null, keysUp: false, reader: null });
  });

  it('forgets the field once it has gone there, so the next question does not', () => {
    const goesTo = { current: { current: email } };
    leaveQuestion(questionOver(companion, false), true, goesTo);

    expect(goesTo.current).toBeNull();
  });
});

describe('the questions that go back to a named field', () => {
  it.each([
    'components/GuestForm.tsx',
    'demo/guests/GuestAdd.tsx',
    'demo/addGuest/AddGuestForm.tsx',
  ])('%s names it and leaves the move to the question', (file) => {
    const source = readFileSync(join('src', file), 'utf8');

    expect(source).toMatch(
      /goesTo\.current = [^;]+;\s*(?:setAsk\(null\)|setMatched\(\[\]\)|stopAsking\(\));\s*\},\s*goesTo,/u,
    );
  });
});

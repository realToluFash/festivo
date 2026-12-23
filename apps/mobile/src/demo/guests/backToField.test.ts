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

const { holdKeysForAsk } = await import('../../kit/keyboard.ts');
const { leaveQuestion } = await import('../../components/backToField.ts');

const email = { name: 'email' } as unknown as TextInputInstance;
const companion = { name: 'companion' } as unknown as TextInputInstance;

const FOCUS_LANDS_MS = 100;

/** Android's own steps: a kept question hands its field focus back only once that field can take it. */
function questionOver(field: TextInputInstance, keysUp: boolean) {
  Object.assign(at, { cursor: field, keysUp, reader: null });

  return holdKeysForAsk<TextInputInstance>({
    focused: () => at.cursor as TextInputInstance | null,
    up: () => at.keysUp,
    putDown: () => Object.assign(at, { cursor: null, keysUp: false }),
    raise: (to) => Object.assign(at, { cursor: to, keysUp: true }),
    inert: () => () => {},
    focusKeysDown: (to) =>
      setTimeout(() => Object.assign(at, { cursor: to, keysUp: false }), FOCUS_LANDS_MS),
  });
}

describe('leaving a question for the first matching field (sc-202200)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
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

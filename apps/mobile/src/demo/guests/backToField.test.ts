import type { TextInputInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const moves = vi.hoisted(() => ({ cursor: [] as unknown[], reader: [] as unknown[] }));
vi.mock('../../components/Field.tsx', () => ({
  focusChecked: (field: { current: unknown }) => moves.cursor.push(field.current),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: unknown) => moves.reader.push(view),
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 500 }));

const { moveScreenReaderFocus } = await import('../../components/screenReaderFocus.ts');
const { SETTLED_MS } = await import('../../components/intoView.ts');
const { backToField } = await import('../../components/backToField.ts');

const email = { name: 'email' } as unknown as TextInputInstance;
const mobile = { name: 'mobile' } as unknown as TextInputInstance;

describe('back to the first matching field (sc-202200)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(moves, { cursor: [], reader: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('leaves the cursor and the screen reader on it, after the question’s own move to the field it opened over', () => {
    backToField({ current: email });
    setTimeout(() => moveScreenReaderFocus(mobile), SETTLED_MS);
    vi.runAllTimers();

    expect(moves.cursor).toEqual([email]);
    expect(moves.reader).toEqual([mobile, email]);
  });
});

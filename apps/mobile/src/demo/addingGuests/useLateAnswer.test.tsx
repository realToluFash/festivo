// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Batch } from './addingGuestsRules.ts';
import { useLateAnswer } from './useLateAnswer.ts';

const BATCH: Batch = { key: 'save.0', rows: [] };

function Late({ unanswered, onAnswer }: { unanswered: Batch | null; onAnswer: () => void }) {
  useLateAnswer(1000, unanswered, onAnswer);

  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('comes once, counted from the first time nobody could confirm the save, and not to a page that has gone', () => {
  const root = createRoot(document.createElement('div'));
  const [before, onAnswer] = [vi.fn(), vi.fn()];
  const draw = (unanswered: Batch | null, to = onAnswer) =>
    act(() => root.render(<Late unanswered={unanswered} onAnswer={to} />));
  draw(BATCH, before);
  act(() => vi.advanceTimersByTime(600));
  draw(null);
  draw(BATCH);
  act(() => vi.advanceTimersByTime(400));
  expect([before, onAnswer].map(({ mock }) => mock.calls)).toEqual([[], [[BATCH]]]);
  act(() => vi.advanceTimersByTime(5000));
  expect(onAnswer).toHaveBeenCalledTimes(1);
  act(() => root.unmount());

  const next = createRoot(document.createElement('div'));
  act(() => next.render(<Late unanswered={BATCH} onAnswer={before} />));
  act(() => next.unmount());
  act(() => vi.advanceTimersByTime(5000));
  expect(before).not.toHaveBeenCalled();
});

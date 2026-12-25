// @vitest-environment jsdom
import type { ConversationCounts } from '@soirely/api-client';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

import { api } from '../../api.ts';

import { useConversationCounts } from './useConversationCounts.ts';

vi.mock('../../api.ts', () => ({
  api: { conversationCounts: vi.fn() },
}));
vi.mock('../../followTopic.ts', () => ({
  followReadingAgain: () => () => {},
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const countsRequest = vi.mocked(api.conversationCounts);
const counts = { waiting: 10, notMatched: 2 };
const pending = { counts: null, failed: false };
type Props = Parameters<typeof useConversationCounts>[0];

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  countsRequest.mockReset();
});

function mount(props: Partial<Props> = {}) {
  const mounted = createRoot(document.createElement('div'));
  root = mounted;
  let state: ReturnType<typeof useConversationCounts> | undefined;

  function Screen(input: Props) {
    state = useConversationCounts(input);
    return null;
  }

  function show(next: Partial<Props> = {}) {
    act(() =>
      mounted.render(
        createElement(Screen, {
          eventId: 'event-a',
          readerId: 'reader-a',
          manages: true,
          overview: true,
          refresh: 0,
          ...props,
          ...next,
        }),
      ),
    );
  }

  show();
  return {
    show,
    current: () => state ?? expect.fail('Counts hook did not render'),
  };
}

it('starts pending and loads the current event counts', async () => {
  countsRequest.mockResolvedValueOnce(counts);
  const screen = mount();

  expect(screen.current().result).toEqual(pending);
  expect(countsRequest).toHaveBeenCalledWith('event-a', { signal: expect.any(AbortSignal) });

  await act(() => Promise.resolve());
  expect(screen.current().result).toEqual({ counts, failed: false });
});

it('keeps the last counts during a refresh and after it fails', async () => {
  const refresh = Promise.withResolvers<ConversationCounts>();
  countsRequest.mockResolvedValueOnce(counts).mockReturnValueOnce(refresh.promise);
  const screen = mount();
  await act(() => Promise.resolve());

  screen.show({ refresh: 1 });
  expect(countsRequest).toHaveBeenCalledTimes(2);
  expect(screen.current().result).toEqual({ counts, failed: false });

  await act(async () => refresh.reject(new Error('offline')));
  expect(screen.current().result).toEqual({ counts, failed: true });
});

it('loads the updated counts when the reader returns to Overview', async () => {
  const updated = { waiting: 9, notMatched: 2 };
  countsRequest.mockResolvedValue(counts);
  const screen = mount();
  await act(() => Promise.resolve());

  screen.show({ overview: false });
  await act(() => Promise.resolve());
  const readsBeforeReturn = countsRequest.mock.calls.length;

  countsRequest.mockResolvedValue(updated);
  screen.show({ overview: true });
  await act(() => Promise.resolve());

  expect(countsRequest).toHaveBeenCalledTimes(readsBeforeReturn + 1);
  expect(screen.current().result).toEqual({ counts: updated, failed: false });
});

it.each([
  ['event', { eventId: 'event-b' }, 'event-b'],
  ['reader', { readerId: 'reader-b' }, 'event-a'],
  ['permission', { manages: false }, 'event-a'],
] as const)('resets to pending when the %s changes', async (_scope, props, eventId) => {
  const next = { waiting: 1, notMatched: 0 };
  countsRequest.mockResolvedValueOnce(counts).mockResolvedValueOnce(next);
  const screen = mount();
  await act(() => Promise.resolve());
  expect(screen.current().result).toEqual({ counts, failed: false });

  screen.show(props);
  expect(screen.current().result).toEqual(pending);
  expect(countsRequest).toHaveBeenLastCalledWith(eventId, { signal: expect.any(AbortSignal) });

  await act(() => Promise.resolve());
  expect(screen.current().result).toEqual({ counts: next, failed: false });
});

// @vitest-environment jsdom
import { act } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { TextHandle } from '../../components/Text.tsx';
import type { ScheduleAttempt } from './scheduleAttempt.ts';
import { type SendAttempt, closedUnread, slow } from './sendAttempt.ts';
import { useAttemptSaid } from './useAttemptSaid.ts';
import { SpeechProvider } from './WriteSpeech.tsx';
import { GOES_AT, STARTS } from './writeStates.ts';

const done = vi.hoisted(() => [] as string[]);

vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => void done.push(words),
  moveThenSay: (words: string, move: () => void) => {
    move();
    done.push(words);
  },
  sayThenMove: (words: string, move: () => void) => {
    done.push(words);
    move();
  },
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 700 }));

const time = { current: { at: 'time' } as unknown as TextHandle };
const status = { current: { at: 'status' } as unknown as ViewInstance };
const later = { current: { at: 'later' } as unknown as ViewInstance };
const attempt = (part: Partial<ScheduleAttempt>): ScheduleAttempt => ({
  state: 'unsure',
  goesAt: GOES_AT,
  tries: 0,
  finds: 'nothing',
  ...part,
});
type Now = Parameters<typeof useAttemptSaid>[0];

let root: Root;

function Says({ now }: { now: Now }) {
  useAttemptSaid(now, { time, status, later }, (view) => {
    done.push(`to ${(view as unknown as { at: string }).at}`);
  });

  return null;
}
const draw = (now: Partial<Now>) =>
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <Says now={{ attempt: null, missed: null, ...now }} />
      </SpeechProvider>,
    ),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  done.length = 0;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('goes to the time as it waits, then to Check status as no reply comes', () => {
  draw({ attempt: attempt({ state: 'waiting' }) });
  act(() => vi.advanceTimersByTime(700));
  expect(done).toEqual(['to time']);
  draw({ attempt: attempt({}) });

  expect(done.slice(1)).toEqual([
    'to status',
    'We could not confirm whether Soirely scheduled your message.',
  ]);
});

it('leaves the focus on Check status while it looks and cannot tell', () => {
  draw({ attempt: attempt({}) });
  done.length = 0;
  draw({ attempt: attempt({ state: 'looking' }) });
  draw({ attempt: attempt({ tries: 1 }) });

  expect(done).toEqual([
    'Checking message status…',
    'We still cannot confirm whether Soirely scheduled your message.',
  ]);
});

it('goes to Check status where the check opens again as it looks (D9)', () => {
  draw({ attempt: attempt({ state: 'looking' }) });

  expect(done).toEqual(['to status', 'Checking message status…']);
});

it('says it was not scheduled, then goes to Later', () => {
  draw({ missed: { why: 'offline', goesAt: GOES_AT } });

  expect(done).toEqual([
    'Not scheduled for Sat 31 Oct at 10:00. Check your connection and try again.',
    'to later',
  ]);
});

it('says once that a Send waits, then goes to Check status where it is too late to cancel (sc-224837)', () => {
  const pressed = STARTS['slow-check-unread']().flow.attempt as SendAttempt;
  const waiting: SendAttempt = { ...pressed, ...slow('unread'), state: 'waiting' };
  draw({});
  draw({ attempt: waiting });
  draw({ attempt: { ...waiting } });
  act(() => vi.advanceTimersByTime(5000));
  expect(done).toEqual(['Waiting for confirmation…']);
  draw({ attempt: closedUnread(waiting) });

  expect(done.slice(1)).toEqual([
    'to status',
    'Your message can no longer be cancelled. We could not load its status.',
  ]);
});

it.each(['waiting', 'looking'] as const)(
  'leaves what is heard to the heading where the check opens again on a Send still %s (sc-224837)',
  (state) => {
    const pressed = STARTS['slow-check-unread']().flow.attempt as SendAttempt;
    const owed: SendAttempt = { ...pressed, ...slow('unread'), state };
    draw({ attempt: owed });
    act(() => vi.advanceTimersByTime(5000));
    expect(done).toEqual([]);
    draw({ attempt: closedUnread(owed) });

    expect(done.at(-1)).toBe(
      'Your message can no longer be cancelled. We could not load its status.',
    );
  },
);

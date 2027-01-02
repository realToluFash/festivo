// @vitest-environment jsdom
import type { FloorRead, GuestRequestRead, NextView } from '@soirely/domain';
import { act, useCallback } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SETTLED_MS } from '../kit/keyboard.ts';
import { TALKBACK_SETTLE_MS, spokenMs } from '../kit/readOut.ts';
import type { RequestClosing, RequestTaken } from '../kit/useFloor.ts';
import { useAnnounce } from './ReadOut.tsx';
import { useNextRequests } from './useNextRequests.ts';

const reader = vi.hoisted(() => ({
  on: null as unknown,
  moved: [] as unknown[],
  heard: [] as { at: number; what: unknown }[],
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: () => {} }) },
  AccessibilityInfo: {
    announceForAccessibility: (words: string) =>
      void reader.heard.push({ at: Date.now(), what: words }),
  },
  View: () => null,
  codegenNativeCommands: () => ({}),
}));
vi.mock('./screenReaderFocus.ts', () => ({
  screenReaderHolds: async (view: unknown) => view != null && view === reader.on,
  moveScreenReaderFocus: (view: unknown) => {
    reader.moved.push(view);
    reader.heard.push({ at: Date.now(), what: view });
  },
}));

const request = (id: string, openedAt: string, closed: object | null = null) =>
  ({ id, openedAt, takenBy: null, closed }) as unknown as GuestRequestRead;
const water = (closed: object | null = null) => request('water', '2026-11-29T20:10:00', closed);
const spoon = request('spoon', '2026-11-29T20:21:00');
const byGrace = {
  outcome: 'declined',
  by: { name: 'Grace Udo', you: false },
  at: '2026-11-29T20:23:00',
  reason: 'The bar is out.',
};
const spoonByGrace = request('spoon', '2026-11-29T20:21:00', byGrace);
const byYou = { ...byGrace, by: { name: 'Bisi Lawal', you: true } };

let next: ReturnType<typeof useNextRequests>;
let root: Root;
let shown = { requests: [water(), spoon], here: true };
let answers: ((answer: string) => void)[] = [];
const said: string[] = [];
const send = () =>
  new Promise<never>((done) => answers.push(done as unknown as (answer: string) => void));
const floor = {
  takeRequest: send as () => Promise<RequestTaken>,
  finishRequest: send as () => Promise<RequestClosing>,
  declineRequest: send as () => Promise<RequestClosing>,
};

function Next({
  requests,
  here,
  out,
}: typeof shown & { out: (now: ReturnType<typeof useNextRequests>) => void }) {
  const say = useAnnounce();
  const announce = useCallback(
    (words: string) => {
      said.push(words);
      say(words);
    },
    [say],
  );
  out(
    useNextRequests({
      read: { requests } as unknown as FloorRead,
      view: {
        requests: requests.filter((one) => one.closed == null),
        asks: [],
      } as unknown as NextView,
      here,
      floor,
      refusalOf: (one, line) => `${one.id} refused ${line}`,
      announce,
    }),
  );

  return null;
}

const draw = (to: Partial<typeof shown> = {}) =>
  act(async () => {
    shown = { ...shown, ...to };
    root.render(
      <Next
        {...shown}
        out={(now) => {
          next = now;
        }}
      />,
    );
  });
const press = (kind: 'take' | 'done' | 'decline', on = water()) =>
  act(async () => void next[kind](on, 'No water left.'));
const answer = (at: number, words: string) => act(async () => answers[at]?.(words));
const settled = () => act(async () => void vi.advanceTimersByTime(SETTLED_MS));
const cards = () =>
  next.cards.map((one) =>
    one.kind === 'ask' ? 'ask' : `${one.request.id}${one.request.closed == null ? '' : ' closed'}`,
  );
const node = (name: string) => ({ name }) as never;

// Each test starts long after the last, so what TalkBack was saying then is said in full.
let clock = Date.now();

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  clock += 3_600_000;
  vi.setSystemTime(clock);
  Object.assign(reader, { on: null, moved: [], heard: [] });
  answers = [];
  said.length = 0;
  root = createRoot(document.createElement('div'));
  await draw({ requests: [water(), spoon], here: true });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a press on a request somebody else closed first (sc-217523)', () => {
  it.each([
    ['take', 'takeClosed'],
    ['done', 'notClosed'],
    ['decline', 'notClosed'],
  ] as const)('keeps the card after a refused %s once the read confirms it', async (kind, line) => {
    await press(kind);
    await answer(0, line);
    expect(cards()).toEqual(['water', 'spoon']);
    expect(said).toEqual([]);

    await draw({ requests: [water(byGrace), spoon] });
    expect(cards()).toEqual(['water closed', 'spoon']);
    expect(said).toEqual([`water refused ${line}`]);

    await draw({ requests: [water(byGrace), spoon] });
    expect(cards()).toEqual(['water closed', 'spoon']);
    expect(said).toHaveLength(1);
  });

  it('holds the card as it was when the live update comes before the answer', async () => {
    await press('take');
    await draw({ requests: [water(byGrace), spoon] });
    expect(cards()).toEqual(['water', 'spoon']);

    await answer(0, 'takeClosed');
    expect(cards()).toEqual(['water closed', 'spoon']);
  });

  it('moves focus to the notice, unannounced, when focus was on the card’s controls', async () => {
    const notice = node('notice');
    reader.on = node('actions');
    next.stop('actions', 'water')(reader.on as never);
    next.stop('notice', 'water')(notice);
    await press('done');
    await answer(0, 'notClosed');
    await draw({ requests: [water(byGrace), spoon] });
    await settled();
    expect(reader.moved).toEqual([notice]);
    expect(said).toEqual([]);

    await draw({ requests: [water(byGrace), spoon] });
    await settled();
    expect(reader.moved).toHaveLength(1);
  });

  it('reads two confirmed by the same read in one announcement', async () => {
    await press('take');
    await press('take', spoon);
    await answer(0, 'takeClosed');
    await answer(1, 'takeClosed');
    await draw({ requests: [water(byGrace), spoonByGrace] });
    expect(cards()).toEqual(['water closed', 'spoon closed']);
    expect(said).toEqual(['water refused takeClosed spoon refused takeClosed']);
  });

  it('moves to the notice of the one with focus and reads out only the other', async () => {
    const notice = node('spoon notice');
    reader.on = node('spoon actions');
    next.stop('actions', 'spoon')(reader.on as never);
    next.stop('notice', 'spoon')(notice);
    await press('take');
    await press('take', spoon);
    await answer(0, 'takeClosed');
    await answer(1, 'takeClosed');
    await draw({ requests: [water(byGrace), spoonByGrace] });
    await settled();
    expect(reader.moved).toEqual([notice]);
    expect(said).toEqual(['water refused takeClosed']);

    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(reader.heard.map((one) => one.what)).toEqual([notice, 'water refused takeClosed']);
    const [moved, other] = reader.heard.map((one) => one.at);
    expect((other ?? 0) - (moved ?? 0)).toBe(
      TALKBACK_SETTLE_MS + spokenMs('spoon refused takeClosed'),
    );
  });

  it('closes that card alone and moves to the next request, or the heading with none left', async () => {
    const words = node('spoon words');
    const heading = node('heading');
    next.stop('words', 'spoon')(words);
    next.heading(heading);
    await press('take');
    await draw({ requests: [water(byGrace), spoon] });
    await answer(0, 'takeClosed');
    await act(async () => next.close('water'));
    await settled();
    expect(cards()).toEqual(['spoon']);
    expect(reader.moved).toEqual([words]);

    await press('take');
    await draw({ requests: [water(byGrace)] });
    await answer(1, 'takeClosed');
    await act(async () => next.close('water'));
    await settled();
    expect(cards()).toEqual([]);
    expect(reader.moved).toEqual([words, heading]);
  });

  it('clears on leaving Next, and an answer that comes later brings nothing back', async () => {
    await press('take');
    await draw({ requests: [water(byGrace), spoon] });
    await answer(0, 'takeClosed');
    expect(cards()).toEqual(['water closed', 'spoon']);
    await draw({ here: false });
    await draw({ here: true });
    expect(cards()).toEqual(['spoon']);

    await press('take');
    await draw({ here: false });
    await draw({ here: true });
    await answer(1, 'takeClosed');
    expect(cards()).toEqual(['spoon']);
  });

  it('says nothing for one the same person closed on another device', async () => {
    await press('done');
    await answer(0, 'notClosed');
    await draw({ requests: [water(byYou), spoon] });
    expect(cards()).toEqual(['spoon']);
    expect(said).toEqual([]);
  });

  it.each([
    ['take', 'failed', 'failed'],
    ['take', 'notTaken', 'notTaken'],
    ['done', 'failed', 'closeFailed'],
    ['decline', 'failed', 'closeFailed'],
    ['done', 'stage', 'stage'],
    ['decline', 'offline', 'offline'],
  ] as const)('keeps the line a %s answered %s had before', async (kind, said, line) => {
    await press(kind);
    await answer(0, said);
    expect(next.lines).toEqual({ water: line });
    expect(cards()).toEqual(['water', 'spoon']);
  });

  it('lets a press that closed it go as before', async () => {
    await press('done');
    await answer(0, 'failed');
    await press('done');
    await answer(1, 'closed');
    await draw({ requests: [water(byYou), spoon] });
    expect(cards()).toEqual(['spoon']);
    expect(next.lines).toEqual({});
  });
});

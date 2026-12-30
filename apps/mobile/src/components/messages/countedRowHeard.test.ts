// @vitest-environment jsdom
import { forgetCountdowns } from '@soirely/domain';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const talkBack = { focused: false };

vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Platform: { OS: 'android' },
}));
vi.mock('../screenReaderNow.ts', () => ({ screenReaderNow: () => true }));
vi.mock('../screenReaderFocus.ts', () => ({
  screenReaderHolds: () => Promise.resolve(talkBack.focused),
}));

const { CountedRow } = await import('./CountedRow.tsx');

const NOW = new Date('2026-12-14T09:00:00Z');

/** A counting row under TalkBack, which reads it as focus reaches it and again each time its label changes while focused. */
function row({ beside = false } = {}) {
  const heard: number[] = [];
  let label: number | null = null;
  const message = {
    id: 'm_1',
    state: 'countdown' as const,
    sendsAt: '2026-12-14T09:00:10Z',
    countdownShownAt: null,
  };
  const root = createRoot(document.createElement('div'));
  const draw = () =>
    // eslint-disable-next-line react/no-children-prop -- children is a function, which createElement's types refuse as an argument
    createElement(CountedRow, {
      message,
      beside,
      children: (_counting, said) => {
        if (said !== label && talkBack.focused && said != null) heard.push(said);
        label = said;

        return null;
      },
    });
  act(() => root.render(draw()));

  return {
    heard,
    focus: () => {
      talkBack.focused = true;
      if (label != null) heard.push(label);
    },
    blur: () => {
      talkBack.focused = false;
    },
    left: () => 10 - Math.round((Date.now() - NOW.getTime()) / 1000),
    wait: async (ms: number) => {
      await act(async () => {
        vi.advanceTimersByTime(ms);
        await Promise.resolve();
      });
    },
    second: async () => {
      await act(async () => {
        vi.advanceTimersByTime(1000);
        await Promise.resolve();
      });
    },
    stop: () => act(() => root.unmount()),
  };
}

describe('a counting Messages row with TalkBack on (sc-172032)', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers({ now: NOW });
    talkBack.focused = false;
  });

  afterEach(() => {
    forgetCountdowns();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function to(one: ReturnType<typeof row>, second: number) {
    while (one.left() > second) await one.second();
  }

  it('is heard at the second focus reached it and at 5, and at no other second', async () => {
    const one = row();
    await to(one, 8);
    one.focus();
    await to(one, 1);

    expect(one.heard).toEqual([8, 5]);
    one.stop();
  });

  it('is heard once only when focus reaches it at 5 or below', async () => {
    const one = row();
    await to(one, 4);
    one.focus();
    await to(one, 1);

    expect(one.heard).toEqual([4]);
    one.stop();
  });

  it('is heard once more, at the second it shows, when focus moves off and back', async () => {
    const one = row();
    one.focus();
    await to(one, 7);
    one.blur();
    await to(one, 3);
    one.focus();
    await to(one, 1);

    expect(one.heard).toEqual([10, 3]);
    one.stop();
  });

  it('is heard at the second it shows when focus moves off and back within one second', async () => {
    const one = row();
    one.focus();
    await to(one, 7);
    one.blur();
    await one.wait(400);
    one.focus();
    await to(one, 1);

    expect(one.heard).toEqual([10, 7, 5]);
    one.stop();
  });

  it('is heard at 2, not 5, when focus moves off and back within one second at 2', async () => {
    const one = row();
    one.focus();
    await to(one, 2);
    one.blur();
    await one.wait(400);
    one.focus();
    await to(one, 1);

    expect(one.heard).toEqual([10, 5, 2]);
    one.stop();
  });

  it('is not heard at 5 while its conversation is open beside the list', async () => {
    const one = row({ beside: true });
    await to(one, 9);
    one.focus();
    await to(one, 1);

    expect(one.heard).toEqual([9]);
    one.stop();
  });
});

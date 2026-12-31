import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RetryFocus, useRetryFocus } from './RetryFocus.tsx';

const native = vi.hoisted(() => ({
  view: null as unknown,
  hold: undefined as ((tag: number) => Promise<void>) | undefined,
  props: null as Record<string, unknown> | null,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  findNodeHandle: () => 7,
}));
vi.mock('../../modules/screen-reader-focus/index.ts', () => ({
  get RetryFocusView() {
    return native.view;
  },
  get screenReaderFocusModule() {
    return { holdRetryFocus: native.hold };
  },
}));

function Drawn({ children, ...props }: { children?: ReactNode }) {
  native.props = props;
  return children;
}

function pressable(onRetry: () => void) {
  const given: ReturnType<typeof useRetryFocus>[] = [];
  const Card = ({ take }: { take: (from: ReturnType<typeof useRetryFocus>) => void }) => {
    take(useRetryFocus(onRetry));
    return null;
  };
  renderToStaticMarkup(<Card take={(from) => given.push(from)} />);
  const { retry, retryRef } = given[0]!;
  (retryRef as { current: unknown }).current = { isConnected: true };

  return retry;
}

const wrapped = (asked: number) =>
  renderToStaticMarkup(
    <RetryFocus asked={asked} pending={false} retryId="retry" cardId="card" rowPrefix="opens.">
      dates
    </RetryFocus>,
  );

beforeEach(() => {
  native.view = Drawn;
  native.hold = undefined;
  native.props = null;
});

describe("a retry keeps an Android keyboard's place (sc-223664)", () => {
  it.each(['resolves', 'rejects'])('asks again only once the hold %s', async (ends) => {
    let settle = () => undefined as void;
    const hold = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          settle = ends === 'resolves' ? resolve : () => reject(new Error('gone'));
        }),
    );
    native.hold = hold;
    const onRetry = vi.fn();

    pressable(onRetry)();
    await Promise.resolve();
    expect(hold).toHaveBeenCalledWith(7);
    expect(onRetry).not.toHaveBeenCalled();

    settle();
    await vi.waitFor(() => expect(onRetry).toHaveBeenCalledOnce());
  });

  it('asks again at once where there is nothing to hold with', () => {
    native.view = null;
    const onRetry = vi.fn();

    pressable(onRetry)();

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('draws the dates alone where there is no such view', () => {
    native.view = null;

    expect(wrapped(1)).toBe('dates');
    expect(native.props).toBeNull();
  });

  it('never shrinks to nothing once a retry was pressed', () => {
    wrapped(0);
    expect(native.props?.['style']).toBe(false);

    wrapped(1);
    expect(native.props).toMatchObject({ asked: 1, pending: false, style: { minHeight: 1 } });
  });
});

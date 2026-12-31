import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openSignup, replaceWithClosedSignup } from './signupClosed.ts';

const { moves, router, signupIsOpen, dropRegistration } = vi.hoisted(() => {
  const moves: unknown[] = [];

  return {
    moves,
    router: {
      push: vi.fn((to: string) => void moves.push(['push', to])),
      replace: vi.fn((to: string) => void moves.push(['replace', to])),
      dismissAll: vi.fn(() => void moves.push('dismissAll')),
      canDismiss: vi.fn(() => true),
    },
    signupIsOpen: vi.fn<() => Promise<boolean>>(),
    dropRegistration: vi.fn(async () => {}),
  };
});

vi.mock('expo-router', () => ({ router }));
vi.mock('./api.ts', () => ({ api: { signupIsOpen } }));
vi.mock('./pendingRegistration.ts', () => ({ dropRegistration }));

beforeEach(() => {
  vi.clearAllMocks();
  moves.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('Create an account', () => {
  it('opens the closed screen before any form while sign-up is closed', async () => {
    signupIsOpen.mockResolvedValue(false);
    await openSignup();

    expect(router.push.mock.calls).toEqual([['/sign-up-closed']]);
  });

  it('opens the form while sign-up is open', async () => {
    signupIsOpen.mockResolvedValue(true);
    await openSignup();

    expect(router.push.mock.calls).toEqual([['/register']]);
  });

  it('opens the form when the answer cannot be read, leaving the refusal to the API', async () => {
    signupIsOpen.mockRejectedValue(new Error('offline'));
    await openSignup();

    expect(router.push.mock.calls).toEqual([['/register']]);
  });

  it('opens the form after a second and a half without an answer', async () => {
    vi.useFakeTimers();
    signupIsOpen.mockReturnValue(new Promise(() => {}));
    const opened = openSignup();

    await vi.advanceTimersByTimeAsync(1499);
    expect(router.push).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await opened;

    expect(router.push.mock.calls).toEqual([['/register']]);
  });

  it('asks once and opens one screen however often it is tapped, then can be tapped again', async () => {
    signupIsOpen.mockResolvedValue(true);
    await Promise.all([openSignup(), openSignup(), openSignup()]);

    expect(signupIsOpen).toHaveBeenCalledOnce();
    expect(router.push).toHaveBeenCalledOnce();

    await openSignup();
    expect(router.push).toHaveBeenCalledTimes(2);
  });
});

describe('a sign-up refused part way', () => {
  it('forgets the held registration and opens over welcome from the code screen', async () => {
    await replaceWithClosedSignup(true);

    expect(dropRegistration).toHaveBeenCalledOnce();
    expect(moves).toEqual(['dismissAll', ['replace', '/welcome'], ['push', '/sign-up-closed']]);
  });

  it('opens over welcome when the code screen has nothing under it', async () => {
    router.canDismiss.mockReturnValueOnce(false);
    await replaceWithClosedSignup(true);

    expect(moves).toEqual([
      ['replace', '/welcome'],
      ['push', '/sign-up-closed'],
    ]);
  });

  it('takes the place of the form, which already has welcome under it', async () => {
    await replaceWithClosedSignup();

    expect(dropRegistration).toHaveBeenCalledOnce();
    expect(moves).toEqual([['replace', '/sign-up-closed']]);
  });
});

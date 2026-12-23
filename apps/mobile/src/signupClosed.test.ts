import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openSignup, replaceWithClosedSignup } from './signupClosed.ts';

const { router, signupIsOpen, dropRegistration } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), dismissAll: vi.fn(), canDismiss: vi.fn(() => true) },
  signupIsOpen: vi.fn<() => Promise<boolean>>(),
  dropRegistration: vi.fn(async () => {}),
}));

vi.mock('expo-router', () => ({ router }));
vi.mock('./api.ts', () => ({ api: { signupIsOpen } }));
vi.mock('./pendingRegistration.ts', () => ({ dropRegistration }));

beforeEach(() => vi.clearAllMocks());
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
  it('forgets the held registration and leaves no form to go back to', async () => {
    await replaceWithClosedSignup(true);

    expect(dropRegistration).toHaveBeenCalledOnce();
    expect(router.dismissAll).toHaveBeenCalledOnce();
    expect(router.replace.mock.calls).toEqual([['/sign-up-closed']]);
  });
});

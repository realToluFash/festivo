import { beforeEach, describe, expect, it, vi } from 'vitest';

import { backToNumber } from './backToNumber.ts';

const router = vi.hoisted(() => ({ canGoBack: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ router }));

const NUMBER_STEP = '/phone?from=onboarding&edits=1';

describe('Use a different number in sign-up (sc-201615)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    router.canGoBack.mockReturnValue(true);
  });

  it('goes back to the number step it came from', () => {
    backToNumber('number');

    expect(router.back).toHaveBeenCalledOnce();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('opens the number step when Welcome is under it, as signing in again leaves it', () => {
    backToNumber(undefined);

    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(NUMBER_STEP);
  });

  it('opens the number step when nothing is under it', () => {
    router.canGoBack.mockReturnValue(false);
    backToNumber('number');

    expect(router.replace).toHaveBeenCalledWith(NUMBER_STEP);
  });
});

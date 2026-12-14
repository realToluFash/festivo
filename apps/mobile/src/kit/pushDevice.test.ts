import { describe, expect, it } from 'vitest';

import { devicePush } from './pushDevice.ts';

const fresh = { granted: false, canAskAgain: true, refused: false, offers: true };

describe('push on this device (sc-113227)', () => {
  it('is not asked while the system’s alert can still appear', () => {
    expect(devicePush(fresh)).toBe('notAsked');
  });

  it('is allowed once granted, whatever was refused before', () => {
    expect(devicePush({ ...fresh, granted: true, refused: true })).toBe('allowed');
  });

  it('is blocked once the alert can no longer appear, or has been refused here', () => {
    expect(devicePush({ ...fresh, canAskAgain: false })).toBe('blocked');
    expect(devicePush({ ...fresh, refused: true })).toBe('blocked');
  });

  it('offers nothing in a build that does not ask for push', () => {
    expect(devicePush({ ...fresh, offers: false })).toBe('allowed');
  });
});

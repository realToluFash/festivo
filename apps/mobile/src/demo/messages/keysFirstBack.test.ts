import { describe, expect, it } from 'vitest';

import { DRAG_TOUCH_MS, backDropsKeys } from './keysFirstBack.ts';

describe('Back in Who is this? (sc-194920)', () => {
  it('drops only the keys on Android while they are up', () => {
    expect(backDropsKeys({ android: true, keysUp: true, sinceTouchEnded: 5000 })).toBe(true);
  });

  it('closes the sheet once the keys are down', () => {
    expect(backDropsKeys({ android: true, keysUp: false, sinceTouchEnded: 5000 })).toBe(false);
  });

  it('lets a drag that just ended close the sheet with the keys up', () => {
    expect(backDropsKeys({ android: true, keysUp: true, sinceTouchEnded: DRAG_TOUCH_MS - 1 })).toBe(
      false,
    );
  });

  it('leaves iOS as it was', () => {
    expect(backDropsKeys({ android: false, keysUp: true, sinceTouchEnded: 5000 })).toBe(false);
  });
});

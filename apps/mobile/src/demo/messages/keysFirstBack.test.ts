import { describe, expect, it } from 'vitest';

import { DRAG_TOUCH_MS, backDropsKeys } from './keysFirstBack.ts';

const expoGo = { android: true, nativeBack: false, keysUp: true, sinceTouchEnded: 5000 };

describe('Back in Who is this? (sc-194920)', () => {
  it('drops only the keys on Android in Expo Go while they are up', () => {
    expect(backDropsKeys(expoGo)).toBe(true);
  });

  it('closes the sheet once the keys are down', () => {
    expect(backDropsKeys({ ...expoGo, keysUp: false })).toBe(false);
  });

  it('lets a drag that just ended close the sheet with the keys up', () => {
    expect(backDropsKeys({ ...expoGo, sinceTouchEnded: DRAG_TOUCH_MS - 1 })).toBe(false);
  });

  it('leaves iOS as it was', () => {
    expect(backDropsKeys({ ...expoGo, android: false })).toBe(false);
  });
});

describe('A drag in Who is this? on a build with EscapeAsBack (sc-195433)', () => {
  it('closes the sheet and the keys however long ago a touch on the content ended', () => {
    expect(backDropsKeys({ ...expoGo, nativeBack: true })).toBe(false);
  });
});

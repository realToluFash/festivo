import { describe, expect, it } from 'vitest';

import { backDropsKeys } from './keysFirstBack.ts';

const expoGo = { android: true, nativeBack: false, keysUp: true };

describe('Back in Who is this? (sc-194920)', () => {
  it('drops only the keys on Android in Expo Go while they are up', () => {
    expect(backDropsKeys(expoGo)).toBe(true);
  });

  it('closes the sheet once the keys are down', () => {
    expect(backDropsKeys({ ...expoGo, keysUp: false })).toBe(false);
  });

  it('leaves iOS as it was', () => {
    expect(backDropsKeys({ ...expoGo, android: false })).toBe(false);
  });
  it('leaves keys-first Back to EscapeAsBack in a native build', () => {
    expect(backDropsKeys({ ...expoGo, nativeBack: true })).toBe(false);
  });
});

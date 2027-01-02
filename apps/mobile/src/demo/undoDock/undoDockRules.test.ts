import { describe, expect, it } from 'vitest';

import { tabLanguageOf, undoScale, undoSizeOf } from './undoDockRules.ts';

const AX5 = 3.571;

describe('the stand-ins', () => {
  it('read the size and language from the route, the device by default', () => {
    expect(undoSizeOf('ax5')).toBe('ax5');
    expect(undoSizeOf('nope')).toBe('device');
    expect(undoScale('ax5', 1)).toBe(AX5);
    expect(undoScale('device', 1.2)).toBe(1.2);
    expect(tabLanguageOf('fr')).toBe('fr');
    expect(tabLanguageOf(undefined)).toBe('en');
  });
});

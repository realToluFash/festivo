import { describe, expect, it } from 'vitest';

import { textRemountKey } from './textRemountKey.ts';

const portrait = { fontScale: 1, laidOut: 0, width: 800, height: 1280 };
const landscape = { ...portrait, width: 1280, height: 800 };

describe('Text is made again when the window turns, if Android draws a line through or under it (sc-150522)', () => {
  it('changes the key of an underlined text on Android when the window turns', () => {
    const underlined = { textDecorationLine: 'underline' } as const;

    expect(textRemountKey('android', underlined, portrait)).not.toBe(
      textRemountKey('android', underlined, landscape),
    );
  });

  it('changes it for a struck text too', () => {
    const struck = { textDecorationLine: 'line-through' } as const;

    expect(textRemountKey('android', struck, portrait)).not.toBe(
      textRemountKey('android', struck, landscape),
    );
  });

  it('keeps every other text across a turn, and every text on iOS', () => {
    expect(textRemountKey('android', undefined, portrait)).toBe(
      textRemountKey('android', undefined, landscape),
    );
    expect(textRemountKey('android', { textDecorationLine: 'none' }, portrait)).toBe(
      textRemountKey('android', { textDecorationLine: 'none' }, landscape),
    );
    expect(textRemountKey('ios', { textDecorationLine: 'underline' }, portrait)).toBe(
      textRemountKey('ios', { textDecorationLine: 'underline' }, landscape),
    );
  });

  it('still changes on a new font scale and a new layout at it', () => {
    expect(textRemountKey('ios', undefined, portrait)).not.toBe(
      textRemountKey('ios', undefined, { ...portrait, fontScale: 1.3 }),
    );
    expect(textRemountKey('ios', undefined, portrait)).not.toBe(
      textRemountKey('ios', undefined, { ...portrait, laidOut: 1 }),
    );
  });
});

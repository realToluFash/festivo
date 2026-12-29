import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { GOOGLE_MAPS_CREDIT } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { GOOGLE_MAPS_LOGO } from './googleMapsLogo.ts';

const screen = readFileSync(join('src', 'components', 'EventEdits.tsx'), 'utf8');
const credit = screen.slice(
  screen.indexOf('function AddressCredit('),
  screen.indexOf('export function ArrivalNoteField('),
);

describe("the app's address suggestions end with Google's logo (sc-141232)", () => {
  it('draws the logo as an image a screen reader reads as Google Maps', () => {
    expect(credit).toContain('accessibilityRole="image"');
    expect(credit).toContain('accessibilityLabel={GOOGLE_MAPS_CREDIT.name}');
    expect(credit).toContain('xml={GOOGLE_MAPS_LOGO}');
    expect(GOOGLE_MAPS_CREDIT.name).toBe('Google Maps');
  });

  it('is neither a link nor a button', () => {
    expect(credit).not.toMatch(/Pressable|Linking|onPress|accessibilityRole="link"/);
    expect(screen).not.toMatch(/stadia|openstreetmap/i);
  });

  it('draws Google’s logo 16 to 19 tall, in the asset’s own aspect ratio', () => {
    expect(GOOGLE_MAPS_CREDIT.height).toBeGreaterThanOrEqual(16);
    expect(GOOGLE_MAPS_CREDIT.height).toBeLessThanOrEqual(19);
    expect(GOOGLE_MAPS_LOGO).toContain(
      `viewBox="0 0 ${GOOGLE_MAPS_CREDIT.width} ${GOOGLE_MAPS_CREDIT.height}"`,
    );
  });
});

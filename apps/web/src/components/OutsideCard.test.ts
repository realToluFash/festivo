import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';

type Colour = readonly number[];

const TOKENS = stylesheet(import.meta.dirname, '../tokens.css');
const CARD = stylesheet(import.meta.dirname, 'OutsideCard.css');
const SCRIM = cssRule('.ev-scrim', stylesheet(import.meta.dirname, 'EventsList.css'));
const WHITE: Colour = [255, 255, 255];
/** How far down both covers their white glow is centred. */
const GLOW_AT = 0.2;

const channels = (hex: string): Colour =>
  [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const tokens = (name: string): Colour[] =>
  [...TOKENS.matchAll(new RegExp(`--${name}: #([0-9A-Fa-f]{6});`, 'gu'))].map(([, hex = '']) =>
    channels(hex),
  );

const mix = (over: Colour, under: Colour, share: number): Colour =>
  over.map((channel, at) => channel * share + (under[at] ?? 0) * (1 - share));

const luminance = (colour: Colour): number => {
  const [r = 0, g = 0, b = 0] = colour.map((channel) => {
    const part = channel / 255;

    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('the outside card’s white lines (sc-225256)', () => {
  it.each([
    { cover: 'wed', token: 'optionRose', glow: 0.34 },
    { cover: 'draft', token: 'optionAmber', glow: 0.4 },
  ])(
    'read at 4.5:1 on the $cover cover’s white glow in every palette',
    ({ cover, token, glow }) => {
      const rule = cssRule(`.ev-card.outside-card.is-${cover}`, CARD);
      const share = Number(new RegExp(`var\\(--${token}\\) (\\d+)%`, 'u').exec(rule)?.[1]) / 100;
      const [[top = 0] = [], [low = 0, lowAt = 1] = []] = [
        ...SCRIM.matchAll(/var\(--evScrim\) (\d+)%, transparent\) (\d+)%/gu),
      ].map((stop) => stop.slice(1).map((part) => Number(part) / 100));
      const scrim = top + ((low - top) * GLOW_AT) / lowAt;
      const [colour = WHITE] = tokens(token);
      const inks = tokens('colorInk');

      expect(inks.length).toBeGreaterThan(1);
      for (const ink of inks) {
        const behind = mix(mix(colour, ink, share), mix(WHITE, colour, glow), scrim);

        expect(1.05 / (luminance(behind) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

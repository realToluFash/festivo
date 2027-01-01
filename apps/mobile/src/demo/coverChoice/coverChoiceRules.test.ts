import { describe, expect, it } from 'vitest';

import { STATE_ORDER } from '../coverEditor/coverEditorRules.ts';
import { STATE_KEYS } from '../newEvent/newEventStates.ts';
import {
  COVER_STATES,
  SWATCHES,
  coverHref,
  coverStateOf,
  opensAs,
  swatchNamed,
  whiteContrast,
} from './coverChoiceRules.ts';
import { COLOUR_WORDS, withColour } from './coverChoiceWords.ts';

describe('the cover choice', () => {
  it('offers the six named swatches in the story’s order, with the story’s values', () => {
    expect(SWATCHES.map(({ label, hex }) => `${label} ${hex}`)).toEqual([
      'Violet #5A3DF0',
      'Cobalt #1F47D6',
      'Forest #1E6B4F',
      'Berry #B5175A',
      'Terracotta #A3401D',
      'Charcoal #34343F',
    ]);
  });

  it('holds white text at 4.5:1 or better on every swatch', () => {
    for (const swatch of SWATCHES) expect(whiteContrast(swatch.hex)).toBeGreaterThanOrEqual(4.5);
  });

  it('knows a swatch only by one of its six names', () => {
    expect(swatchNamed('forest')).toBe('forest');
    expect(swatchNamed('#1E6B4F')).toBeNull();
    expect(swatchNamed('teal')).toBeNull();
    expect(swatchNamed(null)).toBeNull();
  });

  it('opens every state on a screen that has it, and Default for anything else', () => {
    for (const { key } of COVER_STATES) {
      expect(coverStateOf(key)).toBe(key);
      expect(coverHref(key)).toBe(`/demo/cover-choice?state=${key}`);
      const opens = opensAs(key);
      if (opens.on === 'form') expect(STATE_KEYS).toContain(opens.state);
      if (opens.on === 'event') expect(STATE_ORDER).toContain(opens.state);
    }
    expect(coverStateOf('nope')).toBe('default');
  });

  it('says every word in each language, with the swatch’s own name in the whole message', () => {
    const english = Object.keys(COLOUR_WORDS.en);
    for (const words of Object.values(COLOUR_WORDS)) expect(Object.keys(words)).toEqual(english);

    expect(withColour(COLOUR_WORDS.en, 'savedColour', 'forest')).toBe(
      'Cover saved · Colour · Forest',
    );
    expect(withColour(COLOUR_WORDS.pt, 'savedColour', 'charcoal')).toBe(
      'Capa guardada · Cor · Cinzento-carvão',
    );
    expect(withColour(COLOUR_WORDS.fr, 'rowColour', 'berry')).toBe('Couleur · Fruits rouges');
  });
});

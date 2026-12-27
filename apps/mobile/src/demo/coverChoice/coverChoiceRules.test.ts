import { describe, expect, it } from 'vitest';

import {
  COVER_STATES,
  SWATCHES,
  canSave,
  coverHref,
  coverStateOf,
  coverWords,
  draftFor,
  missingLine,
  replacesLine,
  savedOf,
  startOf,
  swatchNamed,
  whiteContrast,
} from './coverChoiceRules.ts';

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

  it('opens on what is saved', () => {
    expect(draftFor({ kind: 'default' }).choice).toBe('default');
    expect(draftFor({ kind: 'colour', swatch: 'berry' })).toMatchObject({
      choice: 'colour',
      swatch: 'berry',
    });
    expect(draftFor({ kind: 'photo', description: '' })).toMatchObject({
      choice: 'photo',
      photo: 'saved',
    });
  });

  it('saves a colour only once a swatch is chosen, and only when it differs', () => {
    const fromDefault = draftFor({ kind: 'default' });
    expect(canSave({ kind: 'default' }, { ...fromDefault, choice: 'colour' })).toBe(false);
    expect(
      canSave({ kind: 'default' }, { ...fromDefault, choice: 'colour', swatch: 'forest' }),
    ).toBe(true);
    const berry = { kind: 'colour', swatch: 'berry' } as const;
    expect(canSave(berry, draftFor(berry))).toBe(false);
    expect(canSave(berry, { ...draftFor(berry), swatch: 'cobalt' })).toBe(true);
  });

  it('asks for a new photo before Photo can be saved over a colour', () => {
    const berry = { kind: 'colour', swatch: 'berry' } as const;
    const photo = { ...draftFor(berry), choice: 'photo' as const };
    expect(canSave(berry, photo)).toBe(false);
    expect(missingLine(photo)).toBe('Upload a photo to save it.');
    expect(canSave(berry, { ...photo, photo: 'new' })).toBe(true);
  });

  it('saves Default only when the cover is not already the default', () => {
    expect(canSave({ kind: 'default' }, draftFor({ kind: 'default' }))).toBe(false);
    const berry = { kind: 'colour', swatch: 'berry' } as const;
    expect(canSave(berry, { ...draftFor(berry), choice: 'default' })).toBe(true);
  });

  it('says what Save is waiting for, and what saving over a photo removes', () => {
    expect(missingLine({ ...draftFor({ kind: 'default' }), choice: 'colour' })).toBe(
      'Choose a colour to save it.',
    );
    expect(missingLine(draftFor({ kind: 'default' }))).toBeNull();
    const photo = { kind: 'photo', description: 'x' } as const;
    expect(replacesLine(photo, { ...draftFor(photo), choice: 'colour' })).toBe(
      'Saving a colour removes the photo and its description.',
    );
    expect(replacesLine(photo, draftFor(photo))).toBeNull();
    expect(replacesLine({ kind: 'default' }, { ...draftFor(photo), choice: 'colour' })).toBeNull();
  });

  it('stores the swatch’s name, not its value', () => {
    expect(
      savedOf({ ...draftFor({ kind: 'default' }), choice: 'colour', swatch: 'cobalt' }, ''),
    ).toEqual({ kind: 'colour', swatch: 'cobalt' });
    expect(coverWords({ kind: 'colour', swatch: 'cobalt' })).toBe('Colour · Cobalt');
  });

  it('opens every state from the route, and Default for anything else', () => {
    for (const { key } of COVER_STATES) {
      expect(coverStateOf(key)).toBe(key);
      expect(coverHref(key)).toBe(`/demo/cover-choice?state=${key}`);
    }
    expect(coverStateOf('nope')).toBe('default');
    expect(startOf('viewOnly').canManage).toBe(false);
    expect(startOf('colourSaved').draft.swatch).toBe('berry');
    expect(startOf('refused').refuses).toBe(true);
  });
});

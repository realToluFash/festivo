import { describe, expect, it } from 'vitest';

import { GROWING_FIELD_BOARDS } from './GrowingFieldBoards.ts';
import {
  START_HEIGHT,
  STATES,
  focusedIn,
  heightWord,
  stateOf,
  valuesOf,
} from './growingFieldRules.ts';

describe('growing field demo (sc-190498)', () => {
  it('opens each state its board links to, and Empty for anything else', () => {
    for (const { key } of STATES) expect(stateOf(key)).toBe(key);
    expect(stateOf('sideways')).toBe('empty');
    expect(stateOf(undefined)).toBe('empty');
    expect(GROWING_FIELD_BOARDS.map(({ href }) => href.split('state=')[1])).toEqual(
      STATES.map(({ key }) => key),
    );
  });

  it('starts Host 1 and Describe the image at one line, and Arrival note tall', () => {
    expect(START_HEIGHT).toEqual({
      name: 'single',
      host: 'oneLine',
      describe: 'oneLine',
      note: 'tall',
    });
  });

  it('opens Cleared as Empty, with the keys on Host 1', () => {
    expect(valuesOf('cleared')).toEqual(valuesOf('empty'));
    expect(focusedIn('cleared')).toBe('host');
    expect(focusedIn('empty')).toBeNull();
    expect(focusedIn('one')).toBeNull();
  });

  it('wraps only the values Wrapping and Tall at rest name', () => {
    expect(valuesOf('wrapping').host.length).toBeGreaterThan(valuesOf('one').host.length);
    expect(valuesOf('wrapping').note).toBe(valuesOf('one').note);
    expect(valuesOf('tall').note).toContain('\n');
    expect(valuesOf('tall').host).toBe(valuesOf('one').host);
  });

  it('says a box is back at its starting height within half a point', () => {
    expect(heightWord(44.4, 44)).toBe('44 tall, its starting height');
    expect(heightWord(68, 44)).toBe('68 tall, grown from 44');
    expect(heightWord(44, undefined)).toBe('not measured yet');
    expect(heightWord(0, 44)).toBe('not measured yet');
  });
});

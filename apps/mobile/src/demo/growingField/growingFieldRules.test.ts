import { describe, expect, it } from 'vitest';

import { BOX_FIELD, BOX_FIELD_LIT } from '../../components/boxField.ts';
import { FACE_LINE } from '../../components/grownField.ts';
import { CONTROL_TEXT_SIZE } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { GROWING_FIELD_BOARDS } from './GrowingFieldBoards.ts';
import {
  START_HEIGHT,
  STATES,
  focusedIn,
  heightWord,
  oneLineWord,
  padForOneLine,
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
    expect(heightWord(44.4, 44)).toBe('44.4 tall, its starting height');
    expect(heightWord(68, 44)).toBe('68 tall, grown from 44');
    expect(heightWord(44, undefined)).toBe('not measured yet');
    expect(heightWord(0, 44)).toBe('not measured yet');
    expect(oneLineWord(52)).toBe('52 tall, the one-line height');
    expect(oneLineWord(undefined)).toBe('not measured yet');
  });

  for (const pixels of [2, 3])
    for (const [edge, box] of [
      ['at rest', { ...BOX_FIELD, paddingVertical: tokens.spaceSm }],
      ['focused', { ...BOX_FIELD, ...BOX_FIELD_LIT, paddingVertical: tokens.spaceSm - 1 }],
    ] as const)
      it(`is exactly as tall as Event name at one line, ${edge}, at ${pixels} pixels to a point`, () => {
        const pad = padForOneLine({ ...box, fontSize: CONTROL_TEXT_SIZE }, 1, pixels);
        const line = Math.ceil(FACE_LINE * CONTROL_TEXT_SIZE * pixels) / pixels;
        const height = 2 * (box.borderWidth + pad) + line;

        expect(height).toBeLessThanOrEqual(box.minHeight + 1e-9);
        expect(height).toBeGreaterThan(box.minHeight - 1);
        expect(pad * pixels).toBeCloseTo(Math.round(pad * pixels));
      });

  it('pads no less than a single-line field once larger text fills the box', () => {
    const box = { ...BOX_FIELD, paddingVertical: tokens.spaceSm, fontSize: CONTROL_TEXT_SIZE };

    expect(padForOneLine(box, 3.1, 2)).toBe(tokens.spaceSm);
  });
});

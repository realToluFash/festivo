import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'messages.css');
const LEFT_OUT = SHEET.slice(SHEET.indexOf('.mgc-left-words {'));
const AT_320 = mediaBlock('(width <= 40rem)', LEFT_OUT);

describe('the left-out line in New message at 400% zoom, 320 CSS px (sc-159052)', () => {
  it('keeps the shape, the words and Change on one line from 641 px up', () => {
    expect(cssRule('.mg .mgc-left-line', SHEET)).toContain('display: flex;');
  });

  it('runs the words across the line beside the shape, and steps Change down under them', () => {
    expect(cssRule('.mg .mgc-left-line', AT_320)).toMatch(
      /display: grid;\s+grid-template-columns: auto minmax\(0, 1fr\);\s+align-items: start;/u,
    );
    expect(cssRule('.mgc-left-line > .desk-text', AT_320)).toMatch(
      /grid-column: 2;\s+justify-self: start;/u,
    );
  });
});

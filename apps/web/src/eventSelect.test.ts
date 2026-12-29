import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from './test-styles.ts';

const SELECT = cssRule(
  '.ev .ev-select select',
  stylesheet(import.meta.dirname, 'components/eventPage.css'),
);

describe('An event form’s dropdown (sc-215666)', () => {
  it('gives its letters a line tall enough for their tails and accents', () => {
    const lineHeight = /font: 500 16px\/([\d.]+) /u.exec(SELECT)?.[1];

    expect(Number(lineHeight)).toBeGreaterThanOrEqual(1.25);
  });

  it('keeps to its box and ends a longer choice in an ellipsis', () => {
    expect(SELECT).toContain('min-width: 0');
    expect(SELECT).toContain('overflow: hidden');
    expect(SELECT).toContain('text-overflow: ellipsis');
  });
});

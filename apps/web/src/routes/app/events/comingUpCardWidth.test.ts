import { describe, expect, it } from 'vitest';

import { STYLES, cssRule, mediaBlock } from '../../../test-styles.ts';

const PHONE = mediaBlock('(width <= 40rem)', STYLES.slice(STYLES.indexOf('.coming-up {')));
const NARROW_CARD = mediaBlock(
  '(width < 16rem)',
  STYLES.replace('@container coming-up (width < 16rem) {', '@media (width < 16rem) {'),
);

describe('Coming up beside the assistant panel (sc-169714)', () => {
  it('lets the card’s own width decide, not the window’s', () => {
    expect(cssRule('.coming-up')).toContain('container: coming-up / inline-size;');
    expect(NARROW_CARD).not.toBe('');
  });

  it('stacks every row of a card narrower than 16rem, tags left under the title', () => {
    expect(cssRule('.timeline-row', NARROW_CARD)).toMatch(
      /'when'\s+'title'\s+'marks'\s+'note'\s+'action';\s+grid-template-columns: minmax\(0, 1fr\);/u,
    );
    expect(cssRule('.timeline-marks', NARROW_CARD)).toContain('justify-content: flex-start;');
  });

  it('lets a word wider than the card break inside its column rather than leave it', () => {
    expect(cssRule('.timeline-row')).toContain(
      'grid-template-columns: minmax(0, 1fr) fit-content(50%);',
    );
    expect(cssRule('.timeline-row', PHONE)).toContain('grid-template-columns: minmax(0, 1fr);');
  });

  it('keeps the arrow beside a wrapping action, centred and spaced', () => {
    expect(cssRule('.timeline-row > .desk-text.is-wraps.timeline-action')).toContain(
      'display: inline-flex;',
    );
  });
});

import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../../test-styles.ts';

const SHEET = stylesheet(import.meta.dirname, 'messagesPreview.css');
const NARROW = SHEET.slice(SHEET.indexOf('@container mg-preview (width < 30rem) {'));

describe('the Preview at 320 CSS px (sc-166736)', () => {
  it('keeps the guest’s page beside what Soirely sends while the Preview is 30rem or wider', () => {
    expect(cssRule('.mg-preview', SHEET)).toContain('container: mg-preview / inline-size;');
    expect(cssRule('.mg-preview-cols', SHEET)).toContain('grid-template-columns: 52% 1fr;');
  });

  it('stacks them below 30rem, so the event’s name gets the card’s full width and breaks only between words', () => {
    expect(cssRule('.mg-preview-cols', NARROW)).toContain('grid-template-columns: minmax(0, 1fr);');
  });

  it('wraps the footer, each label moving down whole, and keeps send at the right edge', () => {
    expect(cssRule('.mg-preview-bar', SHEET)).toMatch(
      /flex-wrap: wrap;\s+align-items: center;\s+gap: var\(--spaceXs\) var\(--spaceXl\);/u,
    );
    expect(cssRule('.mg-preview-bar > .desk-text', SHEET)).toMatch(
      /max-width: 100%;\s+text-align: start;\s+white-space: normal;\s+overflow-wrap: normal;/u,
    );
    expect(cssRule('.mg-preview-bar > .mg-send', SHEET)).toContain('margin-left: auto;');
  });

  it('keeps a scheduled edit’s Save at the right edge the same way, wrapped or not (sc-171749)', () => {
    expect(cssRule('.mg-preview-bar > .mg-save', SHEET)).toContain('margin-left: auto;');
  });
});

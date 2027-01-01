import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../../test-styles.ts';

const SHEETS = {
  product: stylesheet(import.meta.dirname, 'messages.css'),
  demo: stylesheet(import.meta.dirname, '../../../demo/messages.css'),
};

describe.each(Object.entries(SHEETS))(
  'a Messages list that did not load, %s (sc-223494)',
  (_, sheet) => {
    it('centres Try again under its error', () => {
      expect(cssRule('.mg-empty .desk-text', sheet)).toContain('align-self: center;');
    });

    it('outlines the heading a keyboard retry lands on, around its words only', () => {
      const outline = cssRule('.mg :is(.mg-title, .am-heading):focus-visible', sheet);
      expect(outline).toContain('outline: 2px solid var(--colorAccent);');
      expect(outline).toContain('outline-offset: 4px;');
      expect(cssRule('.mg .mg-title', sheet)).toContain('flex: 0 1 auto;');
    });

    it('keeps New beside Assistant and the bell, at the end of the title row', () => {
      expect(cssRule('.mg .mg-title', sheet)).toContain('margin: 0 auto 0 0;');
      expect(cssRule('.mg .mg-title ~ .ap-top', sheet)).toContain('margin-left: 0;');
    });
  },
);

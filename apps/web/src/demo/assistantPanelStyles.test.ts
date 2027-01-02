import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';

const PANEL = stylesheet(import.meta.dirname, 'assistantPanel.css');

describe('the demo’s assistant panel', () => {
  it('holds its visually hidden words inside the list that scrolls, so they cannot lengthen the page (sc-3996)', () => {
    const body = cssRule('.ap-body', PANEL);

    expect(body).toContain('position: relative;');
    expect(body).toContain('overflow-y: auto;');
  });
});

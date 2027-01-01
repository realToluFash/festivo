import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createElement } from 'react';
import { describe, expect, it } from 'vitest';

import { overlaysSomething } from './FrameOverlay.tsx';

describe('a phone frame stays readable while no sheet is open (sc-31226)', () => {
  it('counts a page’s shut sheets as nothing over the frame', () => {
    expect(overlaysSomething([false, false, false, false, false, null])).toBe(false);
    expect(overlaysSomething(null)).toBe(false);
    expect(overlaysSomething(false)).toBe(false);
    expect(overlaysSomething(undefined)).toBe(false);
  });

  it('counts an open sheet as over the frame', () => {
    expect(overlaysSomething([false, createElement('view'), null])).toBe(true);
    expect(overlaysSomething(createElement('view'))).toBe(true);
  });

  it('hides the frame from a screen reader only while the overlay draws something', () => {
    const overlay = readFileSync(join('src', 'components', 'FrameOverlay.tsx'), 'utf8');

    expect(overlay).toMatch(/shown: \(\) => overlaysSomething\(held\),/u);
  });
});

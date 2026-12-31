import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';

describe('New event’s When spacing (sc-223282)', () => {
  const form = stylesheet(import.meta.dirname, 'eventForm.css');

  it('cancels the column’s gap for an empty clock-change line', () => {
    expect(cssRule('.ev-new-when', form)).toMatch(/[^-]gap: 7px;/u);
    expect(cssRule('.ev-new-gap:empty', form)).toContain('margin-top: -7px;');
  });

  it('keeps 12 px between Starts and Ends', () => {
    expect(cssRule('.ev-new-fields', form)).toContain('gap: var(--spaceLg);');
  });
});

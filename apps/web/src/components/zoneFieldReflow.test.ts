import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

describe('New event’s Time zone when the form reflows (sc-220501)', () => {
  const picker = stylesheet(import.meta.dirname, 'ZonePicker.css');
  const form = stylesheet(import.meta.dirname, 'eventForm.css');

  it('grows the field with a zone that wraps, from the height every field has', () => {
    const box = cssRule('.desk-box.zone-field', picker);

    expect(box).toMatch(/[^-]height: auto;/u);
    expect(box).toContain('min-height: 52px;');
    expect(cssRule('.desk-box.zone-field .zone-open', picker)).toMatch(/[^-]height: auto;/u);
  });

  it('puts Time zone above Currency at 640 px and under, and beside it when wider', () => {
    expect(cssRule('.ev-new-pair', mediaBlock('(width <= 40rem)', form))).toContain(
      'grid-template-columns: minmax(0, 1fr);',
    );
    expect(cssRule('.ev-new-pair', form)).toContain(
      'grid-template-columns: repeat(2, minmax(0, 1fr));',
    );
  });
});

import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

describe('New event’s When spacing (sc-223282)', () => {
  const form = stylesheet(import.meta.dirname, 'eventForm.css');

  it('cancels the column’s gap for an empty clock-change line', () => {
    expect(cssRule('.ev-new-when', form)).toMatch(/[^-]gap: 7px;/u);
    expect(cssRule('.ev-new-gap:empty', form)).toContain('margin-top: -7px;');
  });

  it('keeps 12 px between Starts and Ends', () => {
    expect(cssRule('.ev-new-fields', form)).toContain('gap: var(--spaceLg);');
  });

  it('puts each date above its time at 640 px and under, both the form’s width', () => {
    const narrow = mediaBlock('(width <= 40rem)', form);

    expect(cssRule('.ev-new-form .ev-when-pair', narrow)).toContain('flex-direction: column;');
    expect(narrow).toMatch(
      /\.ev-new-form \.ev-when-pair \.ev-input,\s+\.ev-new-form \.ev-when-pair \.ev-input\.is-time \{\s+flex: none;\s+width: auto;/u,
    );
  });
});

describe('Duplicate’s Starts (sc-224172)', () => {
  it('puts the date above its time at 640 px and under, both the dialog’s width', () => {
    const narrow = mediaBlock(
      '(width <= 40rem)',
      stylesheet(import.meta.dirname, 'DuplicateBody.css'),
    );

    expect(cssRule('.ev-copy-when .ev-when-pair', narrow)).toContain('flex-direction: column;');
    expect(narrow).toMatch(
      /\.ev-copy-when \.ev-when-pair \.ev-input,\s+\.ev-copy-when \.ev-when-pair \.ev-input\.is-time \{\s+flex: none;\s+width: auto;/u,
    );
  });

  it('keeps 8 px between the date and its time', () => {
    const page = stylesheet(import.meta.dirname, 'eventPage.css');

    expect(cssRule('.ev-when-pair', page)).toContain('gap: var(--spaceSm);');
  });
});

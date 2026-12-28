import { afterEach, describe, expect, it } from 'vitest';

import { STYLES } from './test-styles.ts';

const ERROR = '<div class="field-error"><span class="mark mark-broken">✕</span><p>No.</p></div>';

function drawn(inside: string): { mark: string; font: string } {
  document.head.innerHTML = `<style>${STYLES}</style>`;
  document.body.innerHTML = `<main class="auth-column">${inside}</main>`;

  return {
    mark: getComputedStyle(document.querySelector('.mark')!).display,
    font: getComputedStyle(document.querySelector('.field-error')!).font,
  };
}

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('an error on a sign-in page (sc-201615)', () => {
  it('keeps its mark and full size where it says what became of a code', () => {
    expect(drawn(`<div role="status">${ERROR}</div>`)).toEqual({
      mark: 'flex',
      font: 'var(--typeBody)',
    });
  });

  it('is small and has no mark under a field', () => {
    expect(drawn(`<div class="field field-wrong">${ERROR}</div>`)).toEqual({
      mark: 'none',
      font: 'var(--typeSmall)',
    });
  });
});

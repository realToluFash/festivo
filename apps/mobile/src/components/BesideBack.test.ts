import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { EventBackSlot } from './BesideBack.tsx';

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: ({ style, children }: { style: object; children: ReactNode }) =>
    createElement('div', { style }, children),
}));

const back = createElement('button', null, 'Back');
const status = createElement('span', null, 'Refreshing…');

describe('event Back beside Assistant', () => {
  it.each([
    { kind: 'no companion', beside: undefined },
    { kind: 'empty companion slot', beside: null },
    { kind: 'fixed companion', beside: status },
    { kind: 'status that gives way', beside: { status, onPlaced: vi.fn() } },
  ])('protects Back but lets its slot shrink with $kind', ({ beside }) => {
    const row = renderToStaticMarkup(
      createElement(EventBackSlot, { assistantVisible: true, beside }, back),
    );

    expect(row).toMatch(/^<div style="flex-grow:1;flex-shrink:1;min-width:48px">/u);
    expect(row).toContain('<button>Back</button>');
  });

  it('uses the regular spacer when Assistant is off or Back is hidden', () => {
    for (const { assistantVisible, children } of [
      { assistantVisible: false, children: back },
      { assistantVisible: true, children: null },
    ]) {
      const row = renderToStaticMarkup(
        createElement(EventBackSlot, { assistantVisible, beside: undefined }, children),
      );
      expect(row).toMatch(/^<div style="flex:1">/u);
    }
  });
});

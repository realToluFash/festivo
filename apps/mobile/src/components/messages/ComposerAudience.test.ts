import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { MiniTo, ToChip } from './ComposerAudience.tsx';

type RenderedProps = { children?: ReactNode; style?: { flexShrink?: number } };

vi.mock('react-native', () => ({
  Pressable: () => null,
  StyleSheet: { create: <T>(styles: T) => styles },
  View: ({ children, style }: RenderedProps) =>
    createElement('div', { style: { flexShrink: style?.flexShrink } }, children),
}));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../Text.tsx', () => ({
  Text: ({ children, style }: RenderedProps) =>
    createElement('span', { style: { flexShrink: style?.flexShrink } }, children),
}));

it('keeps Para whole and lets the gone guest follow-up chip wrap (sc-179346)', () => {
  const toWord = 'Para';
  const text = 'Uma pessoa que já não está na lista de convidados';
  const audience = { toWord, children: createElement(ToChip, { toWord, text }) };
  const markup = renderToStaticMarkup(createElement(MiniTo, audience));

  expect(markup).toContain('<div style="flex-shrink:0"><span>Para</span></div>');
  expect(markup).toContain(`<span style="flex-shrink:1">${text}</span>`);
});

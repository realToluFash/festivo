import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { Pill, type PillKind } from './SettingsParts.tsx';

const { fit } = vi.hoisted(() => ({ fit: vi.fn() }));
vi.mock('../layout/textSize.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../layout/textSize.ts')>();
  return { ...actual, besideGlyphInPill: fit.mockImplementation(actual.besideGlyphInPill) };
});
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [
    initial === null
      ? 250
      : { key: '30|Assistant', widths: { Assistant: 161, '\nAssistant': 161 } },
    () => undefined,
  ],
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: <T>(styles: T) => styles },
  useWindowDimensions: () => ({ fontScale: 2 }),
  Pressable: ({
    style,
    children,
  }: {
    style: (state: { pressed: boolean }) => unknown[];
    children: ReactNode;
  }) => {
    const drawn = Object.assign({}, ...style({ pressed: false }).flat().filter(Boolean)) as {
      paddingHorizontal: number;
      borderWidth: number;
    };
    return createElement(
      'button',
      { 'data-sides': drawn.paddingHorizontal + drawn.borderWidth },
      children,
    );
  },
}));
vi.mock('../layout/useLayout.ts', () => ({}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Initials.tsx', () => ({}));
vi.mock('./ReadOut.tsx', () => ({ useTurningWords: () => undefined }));
vi.mock('./SummaryRows.tsx', () => ({}));
vi.mock('./Text.tsx', async () => {
  const { createContext } = await import('react');
  return { TitleCap: createContext(null), Text: () => null };
});
vi.mock('./Title.tsx', () => ({ MeasuredWords: () => null }));

it.each<[PillKind, boolean, number?]>([
  ['secondary', false],
  ['secondary', true],
  ['off', false],
  ['quiet', false],
  ['primary', false, tokens.spaceXl],
  ['quiet', false, tokens.spaceXl],
])(
  'fits the grown %s label using its rendered sides (full: %s, given: %s)',
  (kind, full, given) => {
    fit.mockClear();
    const pill = renderToStaticMarkup(
      createElement(Pill, {
        label: 'Assistant',
        glyph: 'sparkle',
        height: tokens.sizeHit,
        kind,
        full,
        grows: true,
        ...(given != null && { sides: given }),
      }),
    );

    expect(fit).toHaveBeenCalledOnce();
    const sides = Number(/data-sides="([\d.]+)"/u.exec(pill)?.[1]);
    expect(fit).toHaveBeenCalledWith(expect.objectContaining({ sides }));
    if (given != null) expect(sides).toBe(given);
    if (kind === 'secondary' && !full) expect(fit).toHaveReturnedWith(29);
  },
);

it('fits to the room supplied by the row instead of its own measured width', () => {
  fit.mockClear();
  renderToStaticMarkup(
    createElement(Pill, {
      label: 'Assistant',
      glyph: 'sparkle',
      height: tokens.sizeHit,
      grows: true,
      fitWidth: 362,
    }),
  );

  expect(fit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ width: 362 }));
});

it('draws the natural measurement without fitting to its own width', () => {
  fit.mockClear();
  renderToStaticMarkup(
    createElement(Pill, {
      label: 'Assistant',
      glyph: 'sparkle',
      height: tokens.sizeHit,
      grows: true,
      fitWidth: null,
    }),
  );

  expect(fit).not.toHaveBeenCalled();
});

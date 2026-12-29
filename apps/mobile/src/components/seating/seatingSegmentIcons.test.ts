import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';

const drawn = vi.hoisted(() => ({
  icons: [] as { name: string; size: number; ink: string }[],
  labels: [] as { children: string; style: { color: string } }[],
  boxes: [] as { accessibilityRole?: string; importantForAccessibility?: string }[],
}));

vi.mock('react-native', () => {
  const box = ({ children }: { children?: ReactNode }) => children ?? null;

  const view = (props: (typeof drawn.boxes)[number] & { children?: ReactNode }) => {
    drawn.boxes.push(props);
    return box(props);
  };

  return { Pressable: box, View: view, StyleSheet: { create: (styles: unknown) => styles } };
});
vi.mock('../Text.tsx', () => ({
  Text: (props: (typeof drawn.labels)[number]) => {
    drawn.labels.push(props);
    return null;
  },
}));
vi.mock('./SeatingMarks.tsx', () => ({
  SeatIcon: (props: (typeof drawn.icons)[number]) => {
    drawn.icons.push(props);
    return null;
  },
}));

const { SeatingSegments } = await import('./SeatingSegments.tsx');

const items = [
  { key: 'plan', label: 'Floor plan', icon: 'map' },
  { key: 'tables', label: 'Tables', icon: 'cards' },
  { key: 'list', label: 'List', icon: 'list' },
] as const;

describe('The icons of the Seating view switch (sc-205644)', () => {
  beforeEach(() => {
    drawn.icons = [];
    drawn.labels = [];
    drawn.boxes = [];
  });

  it.each(items.map(({ key }) => key))('draws each in its label’s ink with %s selected', (on) => {
    renderToStaticMarkup(
      createElement(SeatingSegments, { items, on, onPick: () => {}, testID: 'seating.view' }),
    );

    const inks = items.map(({ key }) => (key === on ? tokens.colorInk : tokens.colorInkSecondary));
    expect(drawn.labels.map(({ style }) => style.color)).toEqual(inks);
    expect(drawn.icons).toEqual(
      items.map(({ icon }, i) => ({ name: icon, size: 16, ink: inks[i] })),
    );
  });

  it('draws none beside a segment that names none', () => {
    renderToStaticMarkup(
      createElement(SeatingSegments, {
        items: [{ key: 'arrange', label: 'Arrange' }],
        on: 'arrange',
        onPick: () => {},
        testID: 'seating.tab',
      }),
    );

    expect(drawn.labels).toHaveLength(1);
    expect(drawn.icons).toEqual([]);
  });

  it('keeps the wordless box of the tabs from TalkBack (sc-219185)', () => {
    renderToStaticMarkup(
      createElement(SeatingSegments, {
        items,
        on: 'plan',
        onPick: () => {},
        testID: 'seating.view',
      }),
    );

    expect(drawn.boxes).toEqual([
      expect.objectContaining({ accessibilityRole: 'tablist', importantForAccessibility: 'no' }),
    ]);
  });
});

// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, createContext, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuestsHeading } from './GuestsHeading.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityElementsHidden?: boolean;
  pointerEvents?: string;
  onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
}

const layouts = new WeakMap<Element, NonNullable<Drawn['onLayout']>>();

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: ({ children, testID, accessibilityElementsHidden, pointerEvents, onLayout }: Drawn) =>
    createElement(
      'div',
      {
        'data-testid': testID,
        'aria-hidden': accessibilityElementsHidden,
        'data-pointer': pointerEvents,
        ref: (node: Element | null) => {
          if (node != null && onLayout != null) layouts.set(node, onLayout);
        },
      },
      children,
    ),
  useWindowDimensions: () => ({ width: 1376, height: 1032, fontScale: 1 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./BellButton.tsx', () => ({
  BellInPane: createContext(true),
  PaneBell: () => null,
  usePaneAssistant: () => ({
    assistant: createElement('button', { 'data-testid': 'assistant.button' }),
    bell: createElement('i'),
  }),
}));
vi.mock('./Text.tsx', () => ({ TitleCap: createContext(null) }));
vi.mock('./Title.tsx', () => ({
  BodyTitle: () => createElement('h1'),
  PageTitleDrawn: createContext(null),
  usePageTitleDrawn: () => null,
  MeasuredWords: ({ onWidth }: { onWidth: (word: string, width: number) => void }) =>
    createElement('span', {
      'data-testid': 'measure.title',
      ref: (node: Element | null) => {
        if (node != null)
          layouts.set(node, ({ nativeEvent }) => onWidth('', nativeEvent.layout.width));
      },
    }),
}));
vi.mock('./TopPrimary.tsx', () => ({
  TopPrimary: () => createElement('button', { 'data-testid': 'guests.add' }),
  usePrimaryLabel: () => ({ wide: false, onSlot: () => {}, measure: null }),
}));
vi.mock('./topTitle.ts', () => ({
  COLUMN_TITLE: 26,
  PAGE_TITLE: 30,
  columnTitle: {},
  pageTitle: {},
}));

let container: HTMLElement;
let root: Root;

const at = (testID: string) => {
  const found = container.querySelector(`[data-testid="${testID}"]`);
  if (found == null) throw new Error(`Expected ${testID}`);
  return found;
};
const measure = (element: Element | null, width: number) => {
  const onLayout = element == null ? undefined : layouts.get(element);
  if (onLayout == null) throw new Error('Expected a measured element');
  act(() => onLayout({ nativeEvent: { layout: { width } } }));
};
const draw = (coming: boolean) =>
  act(() =>
    root.render(
      createElement(GuestsHeading, {
        kind: 'tabletLandscape',
        titleRef: { current: null },
        refreshing: null,
        exports: createElement('button', { 'data-testid': 'guests.export' }),
        exportsWidest: null,
        onAdd: () => {},
        coming,
        addRef: null,
      }),
    ),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('Assistant in Guests’ column while the list loads (sc-200735)', () => {
  it('is the same button in the same row once the list arrives, so a press on it is kept', () => {
    draw(true);
    measure(at('measure.title'), 80);
    measure(at('guests.titleRow'), 352);
    measure(at('guests.export').parentElement, 92);
    measure(at('assistant.button').parentElement, 136);

    const button = at('assistant.button');
    const row = at('guests.actionsRow');
    expect(row.contains(button)).toBe(true);
    for (const held of ['guests.export', 'guests.add']) {
      const room = at(held).parentElement;
      expect(row.contains(room)).toBe(true);
      expect(room?.getAttribute('aria-hidden')).toBe('true');
      expect(room?.getAttribute('data-pointer')).toBe('none');
    }

    draw(false);

    expect(at('assistant.button')).toBe(button);
    expect(at('guests.actionsRow')).toBe(row);
    expect(at('guests.export').parentElement?.hasAttribute('aria-hidden')).toBe(false);
    expect(at('guests.add').parentElement?.hasAttribute('data-pointer')).toBe(false);
  });

  it('stands in the list’s column from the start, as /demo/guests?state=loading draws it', () => {
    const guests = readFileSync(join('src', 'components', 'EventGuests.tsx'), 'utf8');

    expect(guests).toMatch(/pageless=\{load\.kind === 'failed' \|\| empty\}/u);
    expect(guests).toMatch(
      /const coming = load\.kind === 'loading' && kind === 'tabletLandscape';/u,
    );
  });
});

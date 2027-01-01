import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ExportButton } from './GuestExport.tsx';
import { TopPrimary, usePrimaryLabel } from './TopPrimary.tsx';

interface Drawn {
  children?: ReactNode;
  accessible?: boolean;
  focusable?: boolean;
  accessibilityLabel?: string;
}

vi.mock('react-native', () => {
  const View = ({ children }: Drawn) => createElement('div', null, children);

  return {
    Platform: { OS: 'android' },
    StyleSheet: { create: <T>(styles: T) => styles },
    useWindowDimensions: () => ({ fontScale: 1 }),
    View,
    // React Native's Android view takes focus unless both are false (ReactViewManager.setFocusable).
    Pressable: ({ children, accessible = true, focusable = true, accessibilityLabel }: Drawn) =>
      createElement(
        'button',
        { 'aria-label': accessibilityLabel, tabIndex: accessible || focusable ? 0 : -1 },
        children,
      ),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../api.ts', () => ({}));
vi.mock('../kit/sharedFile.ts', () => ({}));
vi.mock('../layout/useLayout.ts', () => ({}));
vi.mock('./AlertLine.tsx', () => ({}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Initials.tsx', () => ({}));
vi.mock('./RadioMark.tsx', () => ({}));
vi.mock('./ReadOut.tsx', () => ({ useTurningWords: () => undefined }));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./Sheet.tsx', () => ({}));
vi.mock('./SummaryRows.tsx', () => ({}));
vi.mock('./Text.tsx', async () => {
  const { createContext } = await import('react');
  return { TitleCap: createContext(null), Text: () => null };
});
vi.mock('./Title.tsx', () => ({ MeasuredWords: () => null }));

const press = () => undefined;
const stops = (node: ReactNode) =>
  [...renderToStaticMarkup(node).matchAll(/<button aria-label="([^"]*)" tabindex="(-?\d)"/gu)].map(
    ([, name, tab]) => ({ name, stop: tab === '0' }),
  );

function Header({ wide }: { wide: boolean }) {
  const { measure } = usePrimaryLabel({
    title: 'Events',
    size: 34,
    label: 'New event',
    gap: 10,
    labelled: true,
  });

  return createElement(
    Fragment,
    null,
    measure,
    createElement(TopPrimary, { label: 'New event', onPress: press, wide, testID: 'events.new' }),
  );
}

describe('a tablet header’s keyboard focus (sc-213938)', () => {
  it.each([
    ['labelled', true],
    ['round', false],
  ])('stops once on the %s primary, never on the copy it is measured from', (_, wide) => {
    expect(stops(createElement(Header, { wide }))).toEqual([
      { name: 'New event', stop: false },
      { name: 'New event', stop: true },
    ]);
  });

  it.each([
    ['labelled', true],
    ['round', false],
  ])('passes by the %s primary while it is held unseen', (_, wide) => {
    const held = createElement(TopPrimary, {
      label: 'Add guest',
      onPress: press,
      wide,
      focusable: false,
      testID: 'guests.add',
    });

    expect(stops(held)).toEqual([{ name: 'Add guest', stop: false }]);
  });

  it('stops on Export, never on the copy it is measured from', () => {
    const button = (measured: boolean) =>
      createElement(ExportButton, {
        kind: 'tabletLandscape',
        offline: false,
        onPress: press,
        measured,
      });

    expect(stops(button(true))).toEqual([{ name: 'guestExport.export', stop: false }]);
    expect(stops(button(false))).toEqual([{ name: 'guestExport.export', stop: true }]);
  });

  it('draws a page’s top, Back first, in the row Shift-Tab leaves, as Enquiries has it', () => {
    const frame = readFileSync(join('src', 'components', 'AppFrame.tsx'), 'utf8');
    const tops = frame.slice(
      frame.indexOf('const TopControlsRow ='),
      frame.indexOf('function FrameHeader('),
    );

    expect(tops.match(/return \(\s*<HeaderRow style=\{\[staysStyle, style\]\}>/gu)).toHaveLength(2);
    expect(tops).toMatch(
      /<HeaderRow [^>]*>(?:(?!<\/HeaderRow>).)*\{backView\}(?:(?!<\/HeaderRow>).)*\{!untitled && titleRow\}/su,
    );
  });
});

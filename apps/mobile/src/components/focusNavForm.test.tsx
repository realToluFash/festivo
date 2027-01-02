// @vitest-environment jsdom
import { act, createRef, type ReactNode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TITLE_ROW_SIDE } from '../layout/focusedHeader.ts';
import { FocusNav } from './FocusNav.tsx';

const WIDTH = 375;
const OWN_ROW = 'Invitations';

const phone = vi.hoisted(() => ({ OS: 'android' }));
const WIDTHS: Record<string, number> = {
  'frame.cancel': 108,
  Save: 79.333,
  Record: 115.667,
  a: 17,
  reply: 80,
  'Record a reply': 228.667,
  [OWN_ROW]: WIDTH - 2 * TITLE_ROW_SIDE,
};

vi.mock('react-native', () => {
  const Box = ({
    children,
    onLayout,
    testID,
  }: {
    children?: ReactNode;
    onLayout?: (event: unknown) => void;
    testID?: string;
  }) => {
    useEffect(() => onLayout?.({ nativeEvent: { layout: { width: 375 } } }), [onLayout]);

    return <div data-testid={testID}>{children}</div>;
  };

  return {
    PixelRatio: { get: () => 3 },
    Platform: phone,
    Pressable: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    View: Box,
    useWindowDimensions: () => ({ width: 375, height: 667, fontScale: 2 }),
  };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useSendingWords: vi.fn(), useTurningWords: vi.fn() }));
vi.mock('./SummaryRows.tsx', () => ({ TurningMark: () => null }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children, size }: { children: string; size: number }) => (
    <span data-size={size}>{children}</span>
  ),
}));
vi.mock('./Title.tsx', () => ({
  MeasuredWords: ({
    words,
    onWidth,
  }: {
    words: readonly string[];
    onWidth: (word: string, width: number) => void;
  }) => {
    useEffect(() => words.forEach((word) => onWidth(word, WIDTHS[word]!)));

    return null;
  },
}));

async function header(title: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  await act(async () =>
    createRoot(host).render(
      <FocusNav
        title={title}
        titleRef={createRef()}
        verb={{ label: 'Save', on: true, onPress: vi.fn() }}
        back={undefined}
        cancels
        waits={false}
        onCancel={vi.fn()}
      />,
    ),
  );
  const drawn = Array.from(host.querySelectorAll('span')).find(
    (each) => each.textContent === title,
  )!;

  return {
    form: host.querySelector('[data-testid^="focus.header."]')?.getAttribute('data-testid'),
    size: Number(drawn.dataset.size),
  };
}

describe('Record a reply at 200% on a phone 375 wide, its widest word as wide as its room', () => {
  beforeEach(() => {
    phone.OS = 'android';
  });

  it('takes a row of its own on Android', async () => {
    expect((await header('Record a reply')).form).toBe('focus.header.under');
  });

  it('stays between the buttons on iOS', async () => {
    phone.OS = 'ios';

    expect((await header('Record a reply')).form).toBe('focus.header.row');
  });

  it('steps down on Android a word as wide as the title’s own row, and keeps it on iOS', async () => {
    expect((await header(OWN_ROW)).size).toBe(33);

    phone.OS = 'ios';

    expect((await header(OWN_ROW)).size).toBe(34);
  });
});

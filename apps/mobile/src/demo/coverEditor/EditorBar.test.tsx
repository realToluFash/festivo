// @vitest-environment jsdom
import { act, type ReactNode, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EditorBar } from './EditorBar.tsx';

const across = vi.hoisted(() => ({ screen: 375, letter: 30 }));

vi.mock('react-native', async () => {
  const { useLayoutEffect } = await import('react');

  return {
    Platform: { OS: 'ios' },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    Pressable: ({ children, testID }: { children: ReactNode; testID?: string }) => (
      <button data-testid={testID}>{children}</button>
    ),
    View: ({
      children,
      testID,
      onLayout,
    }: {
      children?: ReactNode;
      testID?: string;
      onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
    }) => {
      useLayoutEffect(() => onLayout?.({ nativeEvent: { layout: { width: across.screen } } }));

      return <div data-testid={testID}>{children}</div>;
    },
    useWindowDimensions: () => ({ fontScale: 3 }),
  };
});
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/Title.tsx', () => ({
  MeasuredWords: ({
    words,
    onWidth,
  }: {
    words: readonly string[];
    onWidth: (word: string, width: number) => void;
  }) => {
    useLayoutEffect(() => words.forEach((word) => onWidth(word, word.length * across.letter)));

    return null;
  },
}));
vi.mock('../../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useTextScale: () => 3,
}));
vi.mock('./CoverEditorKit.tsx', () => ({ LOOK: {}, jewelled: () => ({}) }));

describe('the bar over Cover photo', () => {
  let page: HTMLElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    page = document.createElement('div');
    root = createRoot(page);
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  function draw(onTitleGoes?: (size: number | null) => void) {
    act(() =>
      root.render(
        <EditorBar
          title="Cover photo"
          verb={{ label: 'Save', on: true, busy: null, onPress: vi.fn(), testID: 'save' }}
          least={56}
          onCancel={vi.fn()}
          onTitleGoes={onTitleGoes}
          testID="part"
        />,
      ),
    );
  }

  it('gives its title to the page where it needs three rows, and takes it back', () => {
    Object.assign(across, { screen: 375, letter: 35 });
    const goes = vi.fn();
    draw(goes);

    expect(page.textContent).toBe('CancelSave');
    expect(goes.mock.lastCall?.[0]).toBeGreaterThan(17);

    draw();

    expect(goes.mock.lastCall).toEqual([null]);
    expect(page.textContent).toBe('CancelCover photoSave');
  });

  it('keeps its title where two rows hold it', () => {
    Object.assign(across, { screen: 540, letter: 35 });
    const goes = vi.fn();
    draw(goes);

    expect(page.textContent).toBe('CancelSaveCover photo');
    expect(goes).not.toHaveBeenCalled();
  });
});

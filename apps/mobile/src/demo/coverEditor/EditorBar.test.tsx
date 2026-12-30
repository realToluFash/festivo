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
      experimental_accessibilityOrder: order,
    }: {
      children?: ReactNode;
      testID?: string;
      experimental_accessibilityOrder?: readonly string[];
      onLayout?: (event: { nativeEvent: { layout: { width: number } } }) => void;
    }) => {
      useLayoutEffect(() => onLayout?.({ nativeEvent: { layout: { width: across.screen } } }));

      return (
        <div data-testid={testID} data-order={order?.join(' ')}>
          {children}
        </div>
      );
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
  Words: ({
    children,
    accessibilityLabel: said,
  }: {
    children: ReactNode;
    accessibilityLabel?: string;
  }) => <span aria-label={said}>{children}</span>,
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

  function draw(onTitleGoes?: (size: number | null) => void, event?: string, about?: string) {
    act(() =>
      root.render(
        <EditorBar
          title="Cover photo"
          named={event == null ? undefined : () => event}
          about={about}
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

  it('says the event over the title and reads it after the title', () => {
    for (const [screen, words] of [
      [900, 'The weddingCancelCover photoSave'],
      [540, 'CancelSaveThe weddingCover photo'],
      [375, 'CancelThe weddingCover photoSave'],
    ] as const) {
      Object.assign(across, { screen, letter: 35 });
      draw(undefined, 'The wedding');

      expect(page.textContent).toBe(words);
      expect(page.querySelector('[data-order]')?.getAttribute('data-order')).toBe(
        'part.cancels part.titled part.named part.finishes',
      );
      act(() => root.render(null));
    }
  });

  it.each([900, 540, 375])(
    'says the event the page names elsewhere with its title, as one, %d across',
    (screen) => {
      Object.assign(across, { screen, letter: 35 });
      draw(undefined, undefined, 'The wedding');

      const said = [...page.querySelectorAll('[aria-label]')];
      expect(said.map((one) => [one.textContent, one.getAttribute('aria-label')])).toEqual([
        ['Cover photo', 'Cover photo. The wedding'],
      ]);
      expect(page.textContent).not.toContain('The wedding');

      draw();
      expect(page.querySelectorAll('[aria-label]')).toHaveLength(0);
    },
  );

  it('leaves the event to the page with its title', () => {
    Object.assign(across, { screen: 375, letter: 35 });
    draw(vi.fn(), 'The wedding');

    expect(page.textContent).toBe('CancelSave');
  });
});

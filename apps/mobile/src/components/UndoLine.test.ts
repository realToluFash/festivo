import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (values: { ios?: unknown }) => values.ios },
  StyleSheet: { create: (styles: object) => styles, hairlineWidth: 1 },
  View: ({ testID, children }: { testID?: string; children?: ReactNode }) =>
    createElement('div', { 'data-testid': testID }, children),
  Pressable: ({ testID, children }: { testID?: string; children?: ReactNode }) =>
    createElement('button', { 'data-testid': testID }, children),
}));
vi.mock('react-native-safe-area-context', () => ({}));
vi.mock('react-native-svg', () => ({}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../kit/useFloor.ts', () => ({}));
vi.mock('../kit/useQueueFollow.ts', () => ({}));
vi.mock('./AskAtTable.tsx', () => ({}));
vi.mock('./Buttons.tsx', () => ({}));
vi.mock('./FloorRequests.tsx', () => ({}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./QueueParts.tsx', () => ({}));
vi.mock('./keyboardWatch.ts', () => ({}));
vi.mock('./Screen.tsx', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./Sheet.tsx', () => ({ SHEET_GRABBER_STRIP: 0 }));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: { children?: ReactNode }) => children }));
vi.mock('./useSystemBack.ts', () => ({}));

const { UndoLine } = await import('./FloorScreen.tsx');

const phone = { phone: true, kept: false, onUndo: vi.fn() };

it('reserves the empty Undo row by default and omits it when asked', () => {
  expect(renderToStaticMarkup(createElement(UndoLine, { ...phone, undo: null }))).toContain(
    'data-testid="floor.undo.slot"',
  );
  expect(
    renderToStaticMarkup(createElement(UndoLine, { ...phone, undo: null, reserveSpace: false })),
  ).toBe('');
});

it('draws an active Undo and its button even when the empty row is collapsed', () => {
  const row = renderToStaticMarkup(
    createElement(UndoLine, {
      ...phone,
      reserveSpace: false,
      undo: { line: 'Tray paused', until: new Date(0) },
    }),
  );
  expect(row).toContain('data-testid="floor.undo"');
  expect(row).toContain('data-testid="floor.undo.press"');
  expect(row).not.toContain('data-testid="floor.undo.slot"');
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { NoticeCard } from './GuestPageParts.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', () => ({ CappedWholeWords: () => null }));
vi.mock('../../components/titleWidth.ts', () => ({ titleWithInkRoom: () => 0 }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', () => ({
  Wording: ({ children }: { children: string }) => <q>{children}</q>,
}));

it('keeps the words of both its sentences whole', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(<NoticeCard look="ruby" title="Not saved." line="Try again." testID="notice" />),
  );

  expect([...host.querySelectorAll('q')].map((words) => words.textContent)).toEqual([
    'Not saved.',
    'Try again.',
  ]);
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

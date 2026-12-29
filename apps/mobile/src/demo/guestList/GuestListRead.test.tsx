// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuestsTitle } from './GuestListRead.tsx';
import { ListSpeech } from './GuestListSpeech.tsx';

const drawn = vi.hoisted(() => ({
  scale: 1,
  plain: [] as Record<string, unknown>[],
  whole: [] as Record<string, unknown>[],
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: () => null,
  Words: (props: Record<string, unknown>) => {
    drawn.plain.push(props);

    return null;
  },
  useStacked: () => false,
  useTextScale: () => drawn.scale,
}));
vi.mock('../../components/Title.tsx', () => ({
  CappedWholeWords: (props: Record<string, unknown>) => {
    drawn.whole.push(props);

    return null;
  },
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Refreshing.tsx', () => ({ Refreshing: () => null }));
vi.mock('../../components/SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('./GuestListParts.tsx', () => ({ LOOK: {} }));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { scale: 1, plain: [], whole: [] });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const title = (phone: boolean, scale: number, language: 'en' | 'es' | 'pt' = 'es') => {
  drawn.scale = scale;
  act(() =>
    root.render(
      <ListSpeech language={language}>
        <GuestsTitle phone={phone} size={28} refreshing={false} titleRef={undefined} event={null} />
      </ListSpeech>,
    ),
  );
};

describe("the list's title", () => {
  it.each([
    ['es', 'Invitados'],
    ['pt', 'Convidados'],
  ] as const)(
    'keeps its one word whole on a phone at the largest text, in %s',
    (language, word) => {
      title(true, 3.571, language);

      expect(drawn.plain).toHaveLength(0);
      expect(drawn.whole[0]).toMatchObject({
        children: word,
        size: 28,
        accessibilityRole: 'header',
      });
    },
  );

  it('is as it was below the accessibility sizes, and on an iPad at any', () => {
    title(true, 1.353);
    title(false, 3.571);

    expect(drawn.whole).toHaveLength(0);
    expect(drawn.plain.map(({ children }) => children)).toEqual(['Invitados', 'Invitados']);
  });
});

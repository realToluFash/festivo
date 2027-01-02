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
vi.mock('../../components/Title.tsx', () => ({ CappedWholeWords: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Refreshing.tsx', () => ({ Refreshing: () => null }));
vi.mock('../../components/SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('../phoneFoot.tsx', () => ({ FootScroll: () => null }));
vi.mock('./GuestListParts.tsx', () => ({ LOOK: {} }));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { scale: 1, plain: [] });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const title = (phone: boolean, scale: number) => {
  drawn.scale = scale;
  act(() =>
    root.render(
      <ListSpeech language="es">
        <GuestsTitle phone={phone} size={28} refreshing={false} titleRef={undefined} event={null} />
      </ListSpeech>,
    ),
  );
};

describe("the list's title", () => {
  it.each([true, false])(
    'keeps to the app’s steps for a title from the accessibility sizes, on a phone: %s',
    (phone) => {
      for (const [scale, drawnAt] of [
        [1.353, 28 * 1.353],
        [1.786, 38],
        [3.571, 43],
      ] as const) {
        title(phone, scale);
        const { size, children, accessibilityRole } = drawn.plain.at(-1) ?? {};

        expect([children, accessibilityRole]).toEqual(['Invitados', 'header']);
        expect(Number(size) * scale).toBeCloseTo(drawnAt);
      }
    },
  );
});

// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilterMenu } from './GuestListParts.tsx';
import { ListSpeech } from './GuestListSpeech.tsx';
import { listWords } from './guestListWords.ts';

const drawn = vi.hoisted(() => ({
  scale: 1,
  plain: [] as unknown[],
  whole: [] as unknown[],
  ticks: [] as Record<string, unknown>[],
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Pressable: ({ children }: { children: ReactNode }) => children,
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children }: { children: ReactNode }) => children,
  useWindowDimensions: () => ({ fontScale: drawn.scale, width: 375 }),
}));
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  G: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { stacks } = await import('../overviewStages/overviewStagesFit.ts');

  return {
    AtFirstLine: ({ children, ...props }: Record<string, unknown> & { children: ReactNode }) => {
      drawn.ticks.push(props);

      return children;
    },
    BarWords: () => null,
    Mark: () => null,
    Words: ({ children }: { children: unknown }) => {
      drawn.plain.push(children);

      return null;
    },
    useMarkSize: (size: number) => size,
    useStacked: () => stacks(drawn.scale),
    useTextScale: () => drawn.scale,
  };
});
vi.mock('../../components/Title.tsx', () => ({
  CappedWholeWords: ({ children }: { children: unknown }) => {
    drawn.whole.push(children);

    return null;
  },
  useWholeWords: () => ({ measure: null, drawn: 0, drawnAtStart: true }),
}));
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  AnchoredMenu: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../components/Field.tsx', () => ({ TextField: () => null }));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => undefined }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));

const { CHOICE } = listWords('fr');

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { scale: 1, plain: [], whole: [], ticks: [] });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const draw = (scale: number) => {
  drawn.scale = scale;
  act(() =>
    root.render(
      <ListSpeech language="fr">
        <FilterMenu
          at={null}
          opener={{ current: null }}
          lines={[
            { choice: 'changed', count: 3, ruled: true },
            { choice: 'invited', count: 12, ruled: false },
          ]}
          chosen="changed"
          align="start"
          onChoose={() => undefined}
          onClose={() => undefined}
        />
      </ListSpeech>,
    ),
  );
};

describe('a line of the menu of filters (sc-190518)', () => {
  it('keeps its words whole at the largest text, its tick beside the first line of them', () => {
    draw(3.571);

    expect(drawn.whole).toEqual([CHOICE.changed, CHOICE.invited]);
    expect(drawn.plain).toEqual(['3', '12']);
    expect(drawn.ticks).toEqual([{ on: true, words: 17, line: 1.25, mark: 18 }]);
  });

  it('is drawn as it was below the accessibility sizes', () => {
    draw(1);

    expect(drawn.whole).toEqual([]);
    expect(drawn.plain).toEqual([CHOICE.changed, '3', CHOICE.invited, '12']);
    expect(drawn.ticks).toEqual([{ on: false, words: 17, line: 1.25, mark: 18 }]);
  });
});

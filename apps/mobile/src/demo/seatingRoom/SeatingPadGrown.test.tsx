// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SeatingPadList } from './SeatingPadList.tsx';
import { padStartOf } from './seatingPadStates.ts';
import { SeatingPadTables } from './SeatingPadTables.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { LANGUAGES, type Language, speechIn } from './seatingRoomWords.ts';

const device = vi.hoisted(() => ({ scale: 1 }));

vi.mock('react-native', () => {
  const Box = ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  );

  return {
    Platform: { OS: 'ios', select: ({ ios }: { ios: unknown }) => ios },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    View: Box,
    Pressable: Box,
    FlatList: ({
      data,
      renderItem,
      ListHeaderComponent,
    }: {
      data: readonly unknown[];
      renderItem: (one: { item: unknown; index: number }) => ReactNode;
      ListHeaderComponent?: ReactNode;
    }) => (
      <>
        <header>{ListHeaderComponent}</header>
        {data.map((item, index) => (
          <section key={index}>{renderItem({ item, index })}</section>
        ))}
      </>
    ),
  };
});
vi.mock('./SeatingSpaceMark.tsx', () => ({ SeatMark: () => null }));
vi.mock('../../components/seating/SeatingMarks.tsx', () => ({
  ShapeTile: () => <i data-testid="tile" />,
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ KitMark: () => null, LOOK: {} }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: ({ children }: { children: ReactNode }) => children,
  Words: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useMarkSize: (size: number) => size,
  useTextScale: () => device.scale,
}));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', () => ({
  CappedWholeWords: ({ children }: { children: string }) => <b>{children}</b>,
}));
vi.mock('./SeatingPadDrawing.tsx', () => ({ hidden: {} }));
vi.mock('./SeatingRoomParts.tsx', () => ({ INK2: '', MARKED: {}, SELECTED: '', shared: {} }));
vi.mock('./SeatingPadPopover.tsx', () => ({ ChairsStrip: () => null, Swatch: () => null }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

/** The view of a state, line by line: the heading first, then each row's words. */
function drawn(state: 'tables' | 'list-opened', language: Language, scale: number): string[][] {
  device.scale = scale;
  const { pad } = padStartOf(state, language);
  const { plan } = pad.floor;
  if (plan == null) throw new Error(`${state} has no plan`);
  const places = { pad, plan, top: 0, sides: 0, under: 0, hold: () => () => undefined };
  act(() =>
    root.render(
      <SpeechProvider key={`${language}.${scale}`} language={language}>
        {state === 'tables' ? (
          <SeatingPadTables {...places} columns={2} act={() => undefined} />
        ) : (
          <SeatingPadList
            {...places}
            shares={[1, 1, 1, 1]}
            startsAtEnd={false}
            act={() => undefined}
          />
        )}
      </SpeechProvider>,
    ),
  );

  return [...host.querySelectorAll('header, section')].map((line) =>
    [...line.querySelectorAll('b, span')].map(({ textContent }) =>
      textContent.replaceAll('\u00a0', ' '),
    ),
  );
}

const [USUAL, FIRST, LARGEST] = [1, 1.786, 3.12];

describe('Tables and List at the accessibility sizes (sc-190524)', () => {
  it('put a heading over four columns until then', () => {
    const [heading, top] = drawn('list-opened', 'en', USUAL);

    expect(heading).toEqual(['Name', 'Section', 'Seats', 'Seated']);
    expect(top).not.toContain('Section');
  });

  it.each(LANGUAGES)('say each column beside its own value in every row, in %s', (language) => {
    const { t } = speechIn(language);
    const labels = [t('seating.section'), t('seating.seats'), t('seating.listSeated')];

    for (const scale of [FIRST, LARGEST]) {
      const rows = drawn('list-opened', language, scale)
        .slice(1)
        .filter((row) => row.length > 3);

      expect(rows).toHaveLength(11);
      for (const row of rows) expect(row.filter((word) => labels.includes(word))).toEqual(labels);
    }
  });

  it('leave the shape’s tile out of a card and say the kind of table instead', () => {
    const usual = drawn('tables', 'en', USUAL);
    expect(host.querySelectorAll('[data-testid="tile"]')).toHaveLength(11);
    expect(usual.flat()).not.toContain('Head table');

    const grown = drawn('tables', 'en', LARGEST);
    expect(host.querySelectorAll('[data-testid="tile"]')).toHaveLength(0);
    expect(grown[1]?.slice(0, 6)).toEqual([
      'Top table',
      '6 of 8',
      '2 free',
      'Top table',
      '·',
      'Head table',
    ]);
  });
});

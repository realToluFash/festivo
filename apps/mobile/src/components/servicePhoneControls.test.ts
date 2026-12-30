import type { GoingTable, HowItsGoingRead } from '@soirely/domain';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

const going = vi.hoisted(() => ({ read: null as HowItsGoingRead | null }));

vi.mock('expo-crypto', () => ({}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native', () => ({
  Pressable: ({ testID, children }: { testID: string; children?: ReactNode }) =>
    createElement('button', { 'data-stop': testID }, children),
  View: ({
    testID,
    accessible,
    children,
  }: {
    testID?: string;
    accessible?: boolean;
    children?: ReactNode;
  }) => createElement('div', { 'data-stop': accessible ? testID : undefined }, children),
  StyleSheet: { create: (styles: object) => styles },
}));
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../kit/useHowItsGoing.ts', () => ({
  useHowItsGoing: () => ({ seen: { kind: 'shown', read: going.read }, readAgain: vi.fn() }),
}));
vi.mock('./Buttons.tsx', () => ({
  PrimaryButton: () => null,
  SecondaryButton: ({ testID }: { testID: string }) =>
    createElement('button', { 'data-stop': testID }),
}));
vi.mock('./FloorScreen.tsx', () => ({ ShapeMark: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => {} }));
vi.mock('./RunOutPanel.tsx', () => ({
  Refusal: () => null,
  RunOutPanel: () => null,
  useRunOutChoice: () => ({ panel: {} }),
}));
vi.mock('./Sheet.tsx', () => ({ Sheet: () => null }));
vi.mock('./StatusChip.tsx', () => ({ StatusChip: () => null }));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: { children?: ReactNode }) => children }));

const { ServiceGoing } = await import('./ServiceGoing.tsx');

it('draws the same section controls with an unsectioned table, in order before alerts', () => {
  const table: GoingTable = {
    key: 't1',
    kind: 'table',
    name: 'Table 1',
    seats: [],
    section: 'garden',
  };
  for (const tables of [
    [table],
    [table, { ...table, key: 't2', name: 'Table 2', section: null }],
  ]) {
    going.read = {
      phase: 'on',
      course: { id: 'main', name: 'Mains' },
      counts: { due: 2, served: 0, onTray: 0, kitchen: 0, choice: 0, toServe: 2, notHere: 0 },
      sections: [
        {
          id: 'garden',
          name: 'Garden',
          people: 0,
          due: 2,
          served: 0,
          toServe: 2,
          behind: false,
          leftEach: null,
          waiters: [],
        },
      ],
      kitchen: [],
      alerts: [
        { kind: 'request', id: 'water', table: 't1', request: 'r1', words: 'Water', since: '' },
      ],
      earlier: [],
      tables,
    };
    const screen = renderToStaticMarkup(
      createElement(ServiceGoing, {
        eventId: 'event',
        freshness: { state: 'connected', asOf: new Date(0) },
        wide: false,
        queue: { selected: null, onSelect: vi.fn(), renderPanel: () => null },
        onGoToTable: vi.fn(),
      }),
    );

    expect(Array.from(screen.matchAll(/data-stop="([^"]+)"/gu), (match) => match[1])).toEqual([
      'going.count.onTray',
      'going.count.kitchen',
      'going.count.toServe',
      'going.count.served',
      'going.count.notHere',
      'going.select.garden',
      'going.go.water',
    ]);
  }
});

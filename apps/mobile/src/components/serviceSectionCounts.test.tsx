// @vitest-environment jsdom
import type { GoingSection, HowItsGoingRead } from '@soirely/domain';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

const going = vi.hoisted(() => ({ read: null as HowItsGoingRead | null }));

vi.mock('expo-crypto', () => ({}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      [key.split('.').at(-1), ...Object.values(values)].join(' '),
  }),
}));
vi.mock('react-native', () => {
  const Box = ({ testID, children }: { testID?: string; children?: ReactNode }) => (
    <div data-testid={testID}>{children}</div>
  );

  return { Pressable: Box, View: Box, StyleSheet: { create: (styles: object) => styles } };
});
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../kit/useHowItsGoing.ts', () => ({
  useHowItsGoing: () => ({ seen: { kind: 'shown', read: going.read }, readAgain: vi.fn() }),
}));
vi.mock('./Buttons.tsx', () => ({ PrimaryButton: () => null, SecondaryButton: () => null }));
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
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));

const { ServiceGoing } = await import('./ServiceGoing.tsx');

const staffed: GoingSection = {
  id: 'a',
  name: 'Section A',
  people: 1,
  due: 8,
  served: 8,
  toServe: 0,
  behind: false,
  leftEach: 0,
  waiters: [{ id: 's1', name: 'Bisi Lawal', user: null, trays: [] }],
};
const unstaffed: GoingSection = {
  ...staffed,
  id: 'c',
  name: 'Section C',
  people: 0,
  served: 0,
  leftEach: null,
  waiters: [],
};
const nobodyDue = { due: 0, served: 0 };

function drawn(section: GoingSection) {
  going.read = {
    phase: 'on',
    course: { id: 'main', name: 'Mains' },
    counts: { due: 8, served: 8, onTray: 0, kitchen: 0, choice: 0, toServe: 0, notHere: 0 },
    sections: [section],
    kitchen: [],
    alerts: [],
    earlier: [],
    tables: [],
  };
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <ServiceGoing
      eventId="e1"
      freshness={{ state: 'connected', asOf: new Date(0) }}
      wide={false}
      queue={{ selected: null, onSelect: vi.fn(), renderPanel: () => null }}
      onGoToTable={vi.fn()}
    />,
  );
  const words = (id: string) => {
    const box = host.querySelector(`[data-testid="${id}.${section.id}"]`);

    return box && [...box.querySelectorAll('span')].map((one) => one.textContent);
  };

  return {
    row: words('going.section'),
    title: words('going.select'),
    counts: words('going.counts'),
  };
}

it('reads both counts while guests are due, all of them served included (sc-223966)', () => {
  expect(drawn(staffed).counts).toEqual(['servedOf 8 8', '·', 'leftEach 0']);
  expect(drawn({ ...staffed, served: 0, leftEach: 8 }).counts).toEqual([
    'servedOf 0 8',
    '·',
    'leftEach 8',
  ]);
  expect(drawn(unstaffed).counts).toEqual(['nobodyOnIt', 'servedOf 0 8']);
});

it('draws no counts line for a staffed section with nobody due, and keeps who is on it (sc-223966)', () => {
  const { row, title, counts } = drawn({ ...staffed, ...nobodyDue });

  expect(counts).toBeNull();
  expect(title).toEqual(['sectionLine Section A people 1']);
  expect(row).toContain('noTray Bisi Lawal');
});

it('says Nobody on it once, in its chip, with nothing under it while nobody is due (sc-223966)', () => {
  const { title, counts } = drawn({ ...unstaffed, ...nobodyDue });

  expect(title).toEqual(['Section C']);
  expect(counts).toEqual(['nobodyOnIt']);
});

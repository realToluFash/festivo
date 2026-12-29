import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Props = { children?: ReactNode; testID?: string } & Record<string, unknown>;

const drawn = vi.hoisted(() => ({ texts: [] as Props[], views: [] as Props[] }));
const device = vi.hoisted(() => ({ platform: 'android', reader: true }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return device.platform;
    },
  },
  Pressable: ({ children }: Props) => children ?? null,
  View: (props: Props) => {
    drawn.views.push(props);
    return props.children ?? null;
  },
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../Text.tsx', () => ({
  Text: (props: Props) => {
    drawn.texts.push(props);
    return null;
  },
}));
vi.mock('../screenReaderFocus.ts', () => ({ useScreenReaderOn: () => device.reader }));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../Initials.tsx', () => ({ Initials: () => null }));
vi.mock('../ReadOut.tsx', () => ({ ReadOut: () => null }));
vi.mock('../SettingsParts.tsx', () => ({ Pill: () => null }));
vi.mock('./SeatingMarks.tsx', () => ({ presenceInk: () => undefined }));

const { SeatingPeopleList } = await import('./SeatingPresence.tsx');

const people = [
  { userId: 'u1', name: 'Ama', tone: 0, editor: true },
  { userId: 'u2', name: 'Kwame', tone: 1, editor: false },
] as unknown as Parameters<typeof SeatingPeopleList>[0]['people'];

const draw = () =>
  renderToStaticMarkup(createElement(SeatingPeopleList, { people, onClose: () => {} }));

describe('the people on the plan, listed over the room (sc-219185)', () => {
  beforeEach(() => {
    drawn.texts = [];
    drawn.views = [];
    device.platform = 'android';
    device.reader = true;
  });

  it('gives its heading, each name and “can view” a stop of their own, not the room', () => {
    draw();

    expect(drawn.texts.map(({ children, accessible }) => [children, accessible])).toEqual([
      ['seating.onThisPlan', true],
      ['Ama', true],
      ['Kwame', true],
      ['seating.canView', true],
    ]);
  });

  it.each([
    ['android', true, true],
    ['android', false, false],
    ['ios', true, false],
  ])('on %s with a screen reader %s, stops touch: %s', (platform, reader, stops) => {
    device.platform = platform;
    device.reader = reader;
    draw();

    expect(drawn.views.find(({ testID }) => testID === 'seating.peopleList')).toMatchObject({
      focusable: stops,
      importantForAccessibility: 'no',
    });
  });
});

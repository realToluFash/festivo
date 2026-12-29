// @vitest-environment jsdom
import type { SeatCard } from '@soirely/domain';
import { act, Children, createElement, isValidElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LayoutChangeEvent, PressableProps, ViewProps } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import type { SeatBarPlace } from './SeatBarView.tsx';
import type { TextAction } from '../SummaryRows.tsx';
import type { TextProps } from '../Text.tsx';

const rendered = vi.hoisted(() => ({
  views: [] as ViewProps[],
  buttons: [] as PressableProps[],
  actions: [] as Parameters<typeof TextAction>[0][],
  texts: [] as TextProps[],
  receiptWords: [] as string[],
  fontScale: 1.7,
  windowWidth: 375,
}));
const idlePress = { pressed: false, hovered: false };

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { create: <T>(styles: T) => styles },
  useWindowDimensions: () => ({ width: rendered.windowWidth, fontScale: rendered.fontScale }),
  View: (props: ViewProps) => {
    rendered.views.push(props);
    return props.children;
  },
  Pressable: (props: PressableProps) => {
    rendered.buttons.push(props);
    return typeof props.children === 'function' ? props.children(idlePress) : props.children;
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ width: 375, height: 812 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../Initials.tsx', () => ({ Initials: () => null }));
vi.mock('../ReadOut.tsx', () => ({ useTurningWords: () => undefined }));
vi.mock('../SummaryRows.tsx', () => ({
  TextAction: (props: Parameters<typeof TextAction>[0]) => {
    rendered.actions.push(props);
    return null;
  },
  TurningMark: () => null,
}));
vi.mock('../Title.tsx', () => ({
  GrownWords: ({ children }: { children: string }) => {
    rendered.receiptWords.push(children);
    return null;
  },
  MeasuredWords: () => null,
}));
vi.mock('../seating/SeatingMarks.tsx', () => ({ ChairMark: () => null }));
vi.mock('../Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(null),
  Text: (props: TextProps) => {
    rendered.texts.push(props);
    return null;
  },
}));
vi.mock('./EventAssistant.tsx', () => ({
  useEventAssistant: () => ({
    area: 'seating',
    form: 'sheet',
    open: false,
    seats: { people: 1, review: vi.fn() },
  }),
}));

const { SeatBar, SeatCardView } = await import('./SeatCard.tsx');

const card: SeatCard = {
  interactionId: 'interaction',
  callId: 'proposal',
  planned: 1,
  sent: 3,
  over: false,
  rows: [
    {
      tableId: 'table',
      name: 'Table 1',
      why: 'Room near the door',
      stamp: 'stamp',
      seats: [{ guestId: 'ada', seat: 1 }],
      at: 'pending',
      people: 1,
    },
  ],
  notPlaced: [{ guestIds: ['rui'], names: ['Rui'], reason: 'No seat nearby' }],
  leftOut: [{ guestIds: ['ines'], names: ['Inês'], reason: 'Already seated' }],
  said: null,
  ended: false,
  recorded: null,
  names: { ada: 'Ada' },
};

function flattenStyle(style: ViewProps['style'] | TextProps['style']): object {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return style || {};
}

it('reflows both footer buttons when the card width or text scale changes on a tablet', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  const acts = { accept: vi.fn(), discard: vi.fn(), undo: vi.fn() };
  const render = () =>
    root.render(createElement(SeatCardView, { card, plan: null, off: false, acts }));
  const measure = (width: number) => {
    const onLayout = rendered.views.findLast((view) => view.testID === 'seat.card')?.onLayout;
    expect(onLayout).toBeDefined();
    return act(() => {
      onLayout?.({
        nativeEvent: { layout: { x: 0, y: 0, width, height: 600 } },
      } as LayoutChangeEvent);
    });
  };
  const expectButtons = (wide: boolean) => {
    for (const testID of ['seat.acceptAll', 'seat.discardAll']) {
      const style = rendered.buttons.findLast((button) => button.testID === testID)?.style;
      const drawn = flattenStyle(typeof style === 'function' ? style(idlePress) : style);
      expect(drawn, testID).toMatchObject({
        alignSelf: wide ? 'flex-start' : 'stretch',
        minHeight: wide ? tokens.sizeHit : 48,
      });
    }
  };

  try {
    rendered.windowWidth = 1024;
    rendered.fontScale = 1.69;
    await act(render);
    await measure(372);
    expectButtons(false);
    await measure(599);
    expectButtons(false);
    await measure(600);
    expectButtons(true);

    rendered.fontScale = 1.7;
    await act(render);
    expectButtons(false);
  } finally {
    await act(() => root.unmount());
    rendered.windowWidth = 375;
    rendered.fontScale = 1.7;
    vi.unstubAllGlobals();
  }
});

describe('the seating proposal on a 375 pt phone (sc-147449)', () => {
  beforeEach(() => {
    rendered.views = [];
    rendered.buttons = [];
    rendered.actions = [];
    rendered.texts = [];
    rendered.receiptWords = [];
    rendered.fontScale = 1.7;
  });

  it.each<{ place: SeatBarPlace; floats: boolean }>([
    { place: { bottom: 100, side: 20 }, floats: true },
    { place: { inPage: true }, floats: false },
  ])('stacks Review at large text sizes, with floating placement $floats', ({ place, floats }) => {
    const measured = vi.fn();
    renderToStaticMarkup(createElement(SeatBar, { ...place, measured }));

    const bar = rendered.views.find((view) => view.testID === 'seat.bar');
    const style = flattenStyle(bar?.style);
    expect(style).toHaveProperty('flexDirection', 'column');
    if (floats) {
      expect(style).toMatchObject({ position: 'absolute', bottom: 100, left: 20, right: 20 });
      expect(bar?.onLayout).toBeTypeOf('function');
      bar?.onLayout?.({ nativeEvent: { layout: { height: 80.5 } } } as LayoutChangeEvent);
      expect(measured).toHaveBeenCalledWith(81);
    } else {
      expect(style).toHaveProperty('alignSelf', 'stretch');
      expect(style).not.toHaveProperty('position');
      expect(style).not.toHaveProperty('elevation');
      expect(style).not.toHaveProperty('shadowOpacity');
      expect(bar?.onLayout).toBeUndefined();
    }

    const reviewStyle = rendered.buttons.find((button) => button.testID === 'seat.review')?.style;
    const review = flattenStyle(
      typeof reviewStyle === 'function' ? reviewStyle(idlePress) : reviewStyle,
    );
    expect(review).toMatchObject({ alignSelf: 'stretch', minHeight: tokens.sizeHit });
    expect(review).not.toHaveProperty('height');

    for (const copy of ['seatAssist.bar', 'seatAssist.barLine']) {
      expect(rendered.texts.find((line) => line.children === copy)?.maxFontSizeMultiplier).toBe(2);
    }
  });

  it('places Why, Not placed and Left out reasons below their labels', () => {
    renderToStaticMarkup(
      createElement(SeatCardView, {
        card,
        plan: null,
        off: false,
        acts: { accept: vi.fn(), discard: vi.fn(), undo: vi.fn() },
      }),
    );

    for (const [label, words] of [
      ['seatAssist.why', 'Room near the door'],
      ['seatAssist.notPlacedLine', 'No seat nearby'],
      ['seatAssist.leftOutLine', 'Already seated'],
    ]) {
      const reason = rendered.views.find((view) => view.accessibilityLabel === `${label} ${words}`);
      expect(flattenStyle(reason?.style), label).toMatchObject({ flexDirection: 'column' });
      const text = rendered.texts.find((line) => line.children === words);
      expect(text, words).toBeDefined();
      expect(flattenStyle(text?.style), words).not.toHaveProperty('flex');
    }
  });

  it.each([
    { scale: 1.69, direction: 'row' },
    { scale: 1.7, direction: 'column' },
    { scale: 3.1, direction: 'column' },
  ])(
    'uses a $direction for the table heading and pending status at $scale× text',
    ({ scale, direction }) => {
      rendered.fontScale = scale;
      const pending = card.rows[0]!;
      renderToStaticMarkup(
        createElement(SeatCardView, {
          card: {
            ...card,
            rows: [pending, { ...pending, at: 'accepted', tableId: 'another', name: 'Table 2' }],
          },
          plan: null,
          off: false,
          acts: { accept: vi.fn(), discard: vi.fn(), undo: vi.fn() },
        }),
      );

      for (const words of ['Table 1', 'Table 2', 'seatAssist.proposed']) {
        const view = rendered.views.find((view) =>
          Children.toArray(view.children).some(
            (child) => isValidElement<TextProps>(child) && child.props.children === words,
          ),
        );
        expect(flattenStyle(view?.style), words).toMatchObject({ flexDirection: direction });
      }

      const title = rendered.texts.find((text) => text.children === 'Table 1');
      if (direction === 'row') expect(flattenStyle(title?.style)).toHaveProperty('flex', 1);
      else expect(flattenStyle(title?.style)).not.toHaveProperty('flex');
      expect(rendered.texts.map((text) => text.children)).toContain('seatAssist.seatedRow');
    },
  );

  it.each([
    { scale: 1.69, direction: 'row', align: 'center', off: false },
    { scale: 1.7, direction: 'column', align: 'flex-start', off: false },
    { scale: 3.1, direction: 'column', align: 'flex-start', off: true },
  ])('reflows the accepted receipt at $scale× text', ({ scale, direction, align, off }) => {
    rendered.fontScale = scale;
    const undo = vi.fn();
    const words = '2 seated at Table 1. Guests are not told until you message them.';
    renderToStaticMarkup(
      createElement(SeatCardView, {
        card: { ...card, done: { words, moves: [], tables: ['table'] } },
        plan: null,
        off,
        acts: { accept: vi.fn(), discard: vi.fn(), undo },
      }),
    );

    const receipt = rendered.views.find((view) => view.testID === 'seat.done');
    expect(flattenStyle(receipt?.style)).toMatchObject({ flexDirection: direction });
    const [message] = Children.toArray(receipt?.children);
    const messageStyle = isValidElement<ViewProps>(message) ? message.props.style : undefined;
    expect(flattenStyle(messageStyle)).toMatchObject({ alignItems: align, alignSelf: 'stretch' });
    expect(rendered.receiptWords).toEqual([words]);
    expect(rendered.actions.find((action) => action.testID === 'seat.undo')).toMatchObject({
      off,
      onPress: undo,
    });
  });
});

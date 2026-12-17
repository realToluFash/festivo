// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { LayoutChangeEvent } from 'react-native';
import { expect, it, vi } from 'vitest';

import { backScale, backWordSize, pillBack, pillWidth } from '../layout/focusedHeader.ts';
import { tokens } from '../theme/tokens.ts';
import { EventHeaderRow } from './EventHeaderRow.tsx';

type LayoutHandler = (event: Pick<LayoutChangeEvent, 'nativeEvent'>) => void;

const layout = new WeakMap<HTMLElement, LayoutHandler>();
const openBell = vi.fn();
const openAssistant = vi.fn();

const layoutElement = (
  tag: string,
  {
    children,
    testID,
    onLayout,
    onPress,
  }: {
    children: ReactNode;
    testID?: string;
    onLayout?: LayoutHandler;
    onPress?: () => void;
  },
) =>
  createElement(
    tag,
    {
      'data-testid': testID,
      onClick: onPress,
      ref: (node: HTMLElement | null) => {
        if (node != null && onLayout != null) layout.set(node, onLayout);
      },
    },
    children,
  );

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: (props: Parameters<typeof layoutElement>[1]) => layoutElement('div', props),
  Pressable: (props: Parameters<typeof layoutElement>[1]) => layoutElement('button', props),
  useWindowDimensions: () => ({ width: 375, fontScale: 2 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../layout/useLayout.ts', () => ({ useWindowFrame: () => ({ width: 375 }) }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./Initials.tsx', () => ({ Initials: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useTurningWords: () => null }));
vi.mock('./SummaryRows.tsx', () => ({ TurningMark: () => null }));
vi.mock('./Title.tsx', () => ({
  MeasuredWords: ({
    words,
    onWidth,
  }: {
    words: readonly string[];
    onWidth: (word: string, width: number) => void;
  }) =>
    layoutElement('div', {
      testID: `measure.${words[0]}`,
      children: null,
      onLayout: (event) => onWidth(words[0]!, event.nativeEvent.layout.width),
    }),
}));
vi.mock('./Text.tsx', async () => {
  const { createContext } = await import('react');
  return {
    Text: ({ children, size }: { children: ReactNode; size: number }) =>
      createElement('span', { 'data-text-size': size }, children),
    TitleCap: createContext<number | null>(null),
  };
});
vi.mock('./BellButton.tsx', () => ({
  BellButton: ({ withAssistant }: { withAssistant: boolean }) =>
    createElement(
      'button',
      { 'data-testid': 'frame.bell', onClick: openBell },
      withAssistant ? 'Assistant and bell' : 'Bell',
    ),
}));
vi.mock('./assistant/AssistantParts.tsx', () => ({
  AssistantButton: () =>
    createElement(
      'button',
      { 'data-testid': 'assistant.open', onClick: openAssistant },
      'Assistant',
    ),
}));
vi.mock('./assistant/EventAssistant.tsx', () => ({
  useEventAssistant: () => ({ off: false }),
}));

function measure(element: HTMLElement, width: number) {
  const onLayout = layout.get(element);
  if (onLayout == null) throw new Error('Expected a measured header element');
  act(() => onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } } }));
}

it.each([
  { room: 335, nameWidth: 170, under: false, backLabel: 'Back' },
  { room: 290, nameWidth: 170, under: true, backLabel: 'Upcoming events' },
  { room: 290, nameWidth: 235, under: true, backLabel: 'Back' },
])(
  'keeps the controls operable at $room pt with $backLabel',
  ({ room, nameWidth, under, backLabel }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    openBell.mockClear();
    openAssistant.mockClear();
    const goBack = vi.fn();
    const container = document.createElement('div');
    const root = createRoot(container);
    const button = (id: string) => {
      const node = container.querySelector<HTMLButtonElement>(`button[data-testid="${id}"]`);
      if (node == null) throw new Error(`Expected header button ${id}`);
      return node;
    };

    try {
      act(() =>
        root.render(
          createElement(EventHeaderRow, {
            back: {
              label: 'Upcoming events',
              orBack: { place: 'Upcoming events', plain: 'Back' },
              onPress: goBack,
            },
            cap: null,
            beside: undefined,
          }),
        ),
      );

      const measurement = button('frame.back.measure');
      const header = measurement.parentElement!.parentElement!.parentElement!;
      expect(measurement.textContent).toBe('Back');
      measure(header, room);
      measure(measurement.parentElement!, 92);
      const nameMeasurement = () =>
        container.querySelector<HTMLElement>('[data-testid="measure.Upcoming events"]')!;
      measure(nameMeasurement(), nameWidth);
      measure(button('frame.back'), room - 220);
      expect(button('frame.back').textContent).toBe('Back');

      measure(button('assistant.open').parentElement!, 160);
      if (under) {
        measure(nameMeasurement(), nameWidth);
        const sizing = pillBack(backScale(2, null));
        const slot = room - tokens.sizeHit - tokens.spaceSm;
        measure(button('frame.back'), Math.min(slot, pillWidth(sizing, nameWidth, sizing.full)));
      }

      const assistantRow = container.querySelector('[data-testid="event.assistant.under"]');
      const back = button('frame.back');
      const bell = button('frame.bell');
      const assistant = button('assistant.open');
      expect(back.textContent).toBe(backLabel);
      expect(bell.textContent).toBe('Bell');
      const controls = Array.from(header.querySelectorAll('button')).filter(
        (control) => control !== measurement,
      );
      expect(controls).toEqual(under ? [back, bell] : [back, assistant, bell]);
      if (under) {
        expect(header.nextElementSibling).toBe(assistantRow);
        expect(assistantRow?.contains(assistant)).toBe(true);
      } else {
        expect(assistantRow).toBeNull();
      }

      back.click();
      bell.click();
      assistant.click();
      expect(goBack).toHaveBeenCalledOnce();
      expect(openBell).toHaveBeenCalledOnce();
      expect(openAssistant).toHaveBeenCalledOnce();
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it('keeps the same fitted Back in the top row while Seating refreshes', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const goBack = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);

  const render = (beside: ReactNode) =>
    act(() =>
      root.render(
        createElement(EventHeaderRow, {
          back: { label: 'Overview', onPress: goBack },
          cap: 43,
          beside,
        }),
      ),
    );

  try {
    render(null);

    const measured = container.querySelector<HTMLElement>('[data-testid="frame.back.measure"]')!;
    const header = measured.parentElement!.parentElement!.parentElement!;
    const assistant = container.querySelector<HTMLButtonElement>('[data-testid="assistant.open"]')!;

    measure(header, 335);
    measure(measured.parentElement!, 265);
    measure(assistant.parentElement!, 160);

    const backButton = () =>
      container.querySelector<HTMLButtonElement>('[data-testid="frame.back"]')!;
    const back = backButton();
    const bell = container.querySelector('[data-testid="frame.bell"]');
    expect(back.parentElement).toBe(header);
    expect(bell?.parentElement).toBe(header);
    expect(header.nextElementSibling?.getAttribute('data-testid')).toBe('event.assistant.under');

    const sizing = pillBack(backScale(2, 43));
    const wordWidth = 200;
    const expectFittedBack = (room: number) => {
      measure(back, room);
      const size = backWordSize(sizing, wordWidth, room);
      expect(size).toBeLessThan(sizing.full);
      expect(back.querySelector('span')?.getAttribute('data-text-size')).toBe(String(size));
    };
    measure(back.previousElementSibling as HTMLElement, wordWidth);
    expectFittedBack(220);

    render(createElement('span', { 'data-testid': 'events.page.refreshing' }, 'Refreshing…'));
    const status = header.querySelector('[data-testid="events.page.refreshing"]');
    expect(backButton()).toBe(back);
    expect(back.parentElement).toBe(header);
    expect(back.nextElementSibling?.contains(status)).toBe(true);
    expectFittedBack(190);

    render(null);
    expect(header.querySelector('[data-testid="events.page.refreshing"]')).toBeNull();
    expect(backButton()).toBe(back);
    expectFittedBack(220);

    back.click();
    expect(goBack).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

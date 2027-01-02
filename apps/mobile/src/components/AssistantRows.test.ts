import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { AssistantRows, assistantGoesUnder } from './AssistantRows.tsx';

const { layouts } = vi.hoisted(() => ({ layouts: vi.fn() }));

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: ({
    accessibilityElementsHidden,
    children,
    onLayout,
    testID,
  }: {
    accessibilityElementsHidden?: boolean;
    children: ReactNode;
    onLayout?: () => void;
    testID?: string;
  }) => {
    if (onLayout) layouts(onLayout, children);
    return createElement(
      'div',
      {
        'aria-hidden': accessibilityElementsHidden,
        'data-testid': testID,
      },
      children,
    );
  },
}));

const rows = (widths: { back: number; assistant: number }, room = 335) => {
  const under = assistantGoesUnder({ room, sides: 0, ...widths });

  return renderToStaticMarkup(
    createElement(AssistantRows, {
      under,
      top: (ends: ReactNode) =>
        createElement('header', null, createElement('i', null, 'Back'), ends),
      bell: createElement('b', null, 'Bell'),
      assistant: createElement('u', null, 'Assistant'),
      measureAssistant: createElement('span', null, 'Natural Assistant'),
      inset: {},
      onAssistantWidth: () => undefined,
    }),
  );
};

describe('phone Assistant takes the row under Back when short (sc-3983)', () => {
  it('keeps Back, Assistant and the bell on one line while they fit', () => {
    const row = rows({ back: 90, assistant: 120 });

    expect(row).not.toContain('event.assistant.under');
    expect(row).toMatch(
      /<header><i>Back<\/i><div><div><u>Assistant<\/u><\/div><b>Bell<\/b><\/div><\/header>$/u,
    );
  });

  it('keeps the controls together when a long opened-over name gives way to short Back', () => {
    const width = { room: 335, sides: 0, assistant: 152 };
    expect(assistantGoesUnder({ ...width, back: 200 })).toBe(true);
    expect(assistantGoesUnder({ ...width, back: 100 })).toBe(false);
    expect(assistantGoesUnder({ ...width, back: 130 })).toBe(true);
  });

  it('moves Assistant under and keeps the bell on the top line where they do not', () => {
    const row = rows({ back: 150, assistant: 160 });

    expect(row).toMatch(
      /<header><i>Back<\/i><b>Bell<\/b><\/header><div data-testid="event.assistant.under"><div><u>Assistant<\/u><\/div><\/div>$/u,
    );
  });

  it('measures only the hidden natural button when the visible button changes rows', () => {
    layouts.mockClear();
    const widths = { back: 124, assistant: 206 };

    expect(rows(widths, 362)).toContain('event.assistant.under');
    expect(rows(widths, 420)).not.toContain('event.assistant.under');
    expect(layouts.mock.calls.map(([, child]) => child.props.children)).toEqual([
      'Natural Assistant',
      'Natural Assistant',
    ]);
  });
});

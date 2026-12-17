import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { AssistantRows, assistantGoesUnder } from './AssistantRows.tsx';

vi.mock('react-native', () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: ({ children, testID }: { children: ReactNode; testID?: string }) =>
    createElement('div', testID == null ? null : { 'data-testid': testID }, children),
}));

const rows = (widths: { back: number; assistant: number }) => {
  const under = assistantGoesUnder({ room: 375, sides: 16, ...widths });

  return renderToStaticMarkup(
    createElement(AssistantRows, {
      under,
      top: (ends: ReactNode) =>
        createElement('header', null, createElement('i', null, 'Back'), ends),
      bell: createElement('b', null, 'Bell'),
      assistant: createElement('u', null, 'Assistant'),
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
      /^<header><i>Back<\/i><div><div><u>Assistant<\/u><\/div><b>Bell<\/b><\/div><\/header>$/u,
    );
  });

  it('moves Assistant under and keeps the bell on the top line where they do not', () => {
    const row = rows({ back: 150, assistant: 160 });

    expect(row).toMatch(
      /^<header><i>Back<\/i><b>Bell<\/b><\/header><div data-testid="event.assistant.under"><div><u>Assistant<\/u><\/div><\/div>$/u,
    );
  });
});

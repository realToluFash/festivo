import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { TextProps } from '../Text.tsx';

const rendered = vi.hoisted(() => ({ texts: [] as TextProps[] }));

vi.mock('react-native', () => {
  const box = ({ children }: { children?: ReactNode }) => children ?? null;

  return {
    Platform: { OS: 'android' },
    Pressable: box,
    StyleSheet: { create: <T>(styles: T) => styles, hairlineWidth: 1 },
    useWindowDimensions: () => ({ width: 320, height: 700, fontScale: 1 }),
    View: box,
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ width: 320, height: 700 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null }));
vi.mock('../Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../ReadOut.tsx', () => ({ ReadOut: () => null }));
vi.mock('../Text.tsx', async () => ({
  Text: (props: TextProps) => {
    rendered.texts.push(props);

    return null;
  },
  TitleCap: (await import('react')).createContext(null),
}));

const { MessageListRow } = await import('./MessageListRow.tsx');

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const row = readFileSync(join('src', 'components', 'messages', 'MessageListRow.tsx'), 'utf8');

it('lets a Change title and a sent message’s title wrap in the Messages list, and holds an unsent one to a line', () => {
  expect(page).toMatch(
    /title: messageTitle\(t, first\),\s*titleLines: first\.kind === 'change' \|\| first\.state === 'sent' \? 0 : 1,/,
  );
});

function lineAccessibility(line: string, heardLine?: string) {
  rendered.texts = [];
  renderToStaticMarkup(
    createElement(MessageListRow, {
      id: 'm_1',
      title: 'Hello',
      line,
      heardLine,
      when: undefined,
      tag: undefined,
      selected: false,
      lead: null,
      onPress: () => {},
    }),
  );

  const text = rendered.texts.find(({ children }) => children === line);
  expect(text).toBeDefined();

  return text?.importantForAccessibility;
}

describe('a counting Messages row heard under TalkBack, in the app (sc-172032)', () => {
  it('labels the row with the second CountedRow keeps, not the one on screen', () => {
    expect(row).toMatch(/accessibilityLabel=\{\[title, heardLine \?\? line, when, tag\?\.word\]/);
  });

  it('keeps the visible countdown line out of Android accessibility', () => {
    expect(lineAccessibility('Sending in 7…', 'Sending in 8…')).toBe('no-hide-descendants');
  });

  it.each(['Sending…', 'Reached 12 guests', 'Cancelled'])(
    'leaves the non-counting line %s available to Android accessibility',
    (line) => {
      expect(lineAccessibility(line)).toBeUndefined();
    },
  );

  it('hands CountedRow the row itself, so it can ask whether focus is on it', () => {
    expect(row).toMatch(/<Row\s+ref=\{ref\}/);
    expect(page).toMatch(
      /\{\(counting, heard, ref\) => \(\s*<MessageListRow\s+lead=\{[^\n]+\}\s+\{\.\.\.\{[^}]*\.\.\.\(unconfirmedPreview \?\? shownAt\(counting, heard\)\),\s*ref,/,
    );
  });

  it('keeps the row quiet at 5 only while its conversation is the one open beside the list', () => {
    expect(page).toContain("beside={selected && open?.kind === 'message'}");
  });
});

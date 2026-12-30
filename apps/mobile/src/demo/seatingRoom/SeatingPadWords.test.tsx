// @vitest-environment jsdom
import { act, Fragment, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, speechIn } from './seatingRoomWords.ts';
import { PadFacts, PadWords } from './SeatingPadWords.tsx';

const device = vi.hoisted(() => ({ os: 'ios', scale: 1 }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return device.os;
    },
  },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({
    children,
    accessibilityLabel,
  }: {
    children: ReactNode;
    accessibilityLabel?: string;
  }) => <div aria-label={accessibilityLabel}>{children}</div>,
}));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', () => ({
  CappedWholeWords: ({ children }: { children: string }) => <b>{children}</b>,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: string }) => <span>{children}</span>,
  useTextScale: () => device.scale,
}));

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

function drawn(what: ReactNode, os: string, scale: number) {
  Object.assign(device, { os, scale });
  act(() => root.render(<Fragment key={`${os}.${scale}`}>{what}</Fragment>));
}

const texts = (selector: string) =>
  [...host.querySelectorAll(selector)].map(({ textContent }) => textContent);
const [USUAL, FIRST, LARGEST] = [1, 1.786, 3.12];

describe('the iPad’s words at the accessibility sizes (sc-190524)', () => {
  const facts = (
    <PadFacts size={13} accessible>
      Near the stage · 8 of 10 seated
    </PadFacts>
  );

  it('are one line of text until then', () => {
    drawn(facts, 'ios', USUAL);

    expect(texts('b')).toEqual([]);
    expect(texts('span')).toEqual(['Near the stage\u00a0· 8\u00a0of\u00a010 seated']);
  });

  it('are facts apart from then on, each kept whole and read as one', () => {
    for (const scale of [FIRST, LARGEST]) {
      drawn(facts, 'ios', scale);

      expect(texts('b')).toEqual(['Near the stage', '8\u00a0of\u00a010 seated']);
      expect(texts('span')).toEqual(['·']);
      expect(host.firstElementChild?.getAttribute('aria-label')).toBe(
        'Near the stage · 8 of 10 seated',
      );
    }
  });

  it('start sooner on Android, where a tablet’s table gives way above 130%', () => {
    const name = <PadWords size={17}>Folasade</PadWords>;
    drawn(name, 'android', 1.3);
    expect(texts('b')).toEqual([]);
    drawn(name, 'android', 1.5);
    expect(texts('b')).toEqual(['Folasade']);
    drawn(name, 'ios', 1.5);
    expect(texts('b')).toEqual([]);
  });

  it('have no dot in the middle of a page, where each fact takes a line of its own', () => {
    drawn(
      <PadFacts size={14} centred>
        54 seats taken · 2 held · 51 free
      </PadFacts>,
      'ios',
      LARGEST,
    );

    expect(texts('b')).toHaveLength(3);
    expect(texts('span')).toEqual([]);
  });

  it('come apart in every language', () => {
    for (const language of LANGUAGES) {
      const { t } = speechIn(language);
      drawn(
        <PadFacts size={16}>{t('seating.chairTitle', { name: 'A', n: 8 })}</PadFacts>,
        'ios',
        LARGEST,
      );

      expect([language, texts('b').length]).toEqual([language, 2]);
    }
  });
});

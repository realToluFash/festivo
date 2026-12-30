// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type CSSProperties, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KeptRefreshing } from './RefreshingWords.tsx';

interface Box {
  style?: CSSProperties | false;
  accessibilityElementsHidden?: boolean;
  importantForAccessibility?: string;
  children?: ReactNode;
}

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ style, accessibilityElementsHidden, importantForAccessibility, children }: Box) => (
    <div
      style={style || undefined}
      data-ios-hidden={accessibilityElementsHidden}
      data-android={importantForAccessibility}
    >
      {children}
    </div>
  ),
}));
vi.mock('../../components/Refreshing.tsx', () => ({
  Refreshing: ({ words, active }: { words: string; active: boolean }) => (
    <p data-turning={active}>{words}</p>
  ),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));

function room(showing: boolean) {
  act(() => root.render(<KeptRefreshing words="Refreshing…" testID="reload" showing={showing} />));
  const box = host.firstElementChild as HTMLElement;

  return {
    words: box.textContent,
    opacity: box.style.opacity,
    display: box.style.display,
    ios: box.dataset['iosHidden'],
    android: box.dataset['android'],
    turning: box.querySelector('p')?.dataset['turning'],
  };
}

describe('the room Refreshing… keeps on a guest’s page (sc-215926)', () => {
  it('at rest lays its words out unseen, still, and hidden from both screen readers', () => {
    expect(room(false)).toEqual({
      words: 'Refreshing…',
      opacity: '0',
      display: '',
      ios: 'true',
      android: 'no-hide-descendants',
      turning: 'false',
    });
  });

  it('showing is seen, turning, and read', () => {
    expect(room(true)).toEqual({
      words: 'Refreshing…',
      opacity: '',
      display: '',
      ios: 'false',
      android: 'auto',
      turning: 'true',
    });
  });

  it('keeps the line whenever the words do not fit beside Back, showing or not', () => {
    const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');

    expect(screen).toMatch(
      /\{pageReload != null && !reloadBeside && \(\s*<View testID="guest\.refreshingLine">\{pageReload\}<\/View>/u,
    );
    expect(screen).toMatch(
      /const pageReload = whose == null && guest != null && guestPhase === 'ok' \? guestReload : null;/u,
    );
    expect(screen).toMatch(/const guestReload =\s*reload == null \? null : \(\s*<KeptRefreshing/u);
    expect(screen).toMatch(/showing=\{reload\.showing\}/u);
  });
});

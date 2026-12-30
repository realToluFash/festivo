// @vitest-environment jsdom
import { type CSSProperties, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DottedParts } from './StageMarks.tsx';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (of: { ios?: unknown }) => of.ios },
  Pressable: () => null,
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children, style }: { children?: ReactNode; style?: unknown }) => (
    <div style={Object.assign({}, ...[style].flat().filter(Boolean)) as CSSProperties}>
      {children}
    </div>
  ),
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  TitleCap: (await import('react')).createContext<number | null>(null),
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

const drawn = (parts: readonly string[]) => {
  act(() => root.render(<DottedParts parts={parts} size={15} />));

  return [...host.querySelectorAll('p')].map((words) => words.textContent);
};

describe('a line of facts (sc-190512)', () => {
  it('puts a dot between two facts, in the room the type gives it', () => {
    expect(drawn(['Kitchen porter', '16:00 to 21:00'])).toEqual([
      'Kitchen porter',
      '·',
      '16:00 to 21:00',
    ]);
    expect(host.querySelector<HTMLElement>('[style*="margin-left"]')?.style.marginLeft).toBe(
      '-7px',
    );
  });

  it('keeps no room for a dot beside a fact on its own', () => {
    expect(drawn(['Bisi Okon was moved to Bar at 18:12'])).toHaveLength(1);
    expect(host.querySelector('div')).toBeNull();
  });
});

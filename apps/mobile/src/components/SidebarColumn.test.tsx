// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SidebarColumn, SidebarEvents } from './TodaySidebar.tsx';

const TASKBAR = 60;

interface Drawn {
  style?: unknown;
  children?: ReactNode;
  onLayout?: (event: { nativeEvent: { layout: { height: number } } }) => void;
}

const native = vi.hoisted(() => ({ os: 'android', room: 1000 }));

vi.mock('react-native', async () => {
  const { useEffect } = await import('react');
  const part = (name: string) =>
    function Part({ style, children, onLayout }: Drawn) {
      useEffect(() => {
        onLayout?.({ nativeEvent: { layout: { height: native.room } } });
      });

      return (
        <div data-part={name} data-style={JSON.stringify(style)}>
          {children}
        </div>
      );
    };

  return {
    Platform: {
      get OS() {
        return native.os;
      },
    },
    Pressable: part('pressable'),
    ScrollView: part('scroll'),
    StyleSheet: { create: (styles: unknown) => styles },
    View: part('view'),
    useWindowDimensions: () => ({ width: 1280, height: 800, fontScale: 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: TASKBAR, left: 0 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./Brand.tsx', () => ({ Brand: () => null }));
vi.mock('./Text.tsx', () => ({ Text: () => null }));
vi.mock('./EventMesh.tsx', () => ({ EventMesh: () => null, eventColour: () => '' }));
vi.mock('./EventThumb.tsx', () => ({ EventThumb: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./TodayCover.tsx', () => ({ SETTINGS_ID: {} }));
vi.mock('./Initials.tsx', () => ({ Initials: () => null }));
vi.mock('./OrgPill.tsx', () => ({ OrgPill: () => null }));
vi.mock('./sideFit.tsx', () => ({ useSideFit: () => ({ size: 15, measure: null }) }));
vi.mock('./todayShell.ts', () => ({ useTodayShell: () => ({}) }));
vi.mock('../layout/useLayout.ts', () => ({ useNameLines: () => 1 }));

let page: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  native.os = 'android';
  native.room = 1000;
  page = document.createElement('div');
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function column(node: ReactNode) {
  act(() => root.render(node));
  const outer = page.firstElementChild as HTMLElement;
  const styles = JSON.parse(outer.dataset.style ?? '[]') as object[];

  return { part: outer.dataset.part, style: Object.assign({}, ...styles) as object };
}

it("ends an event's scrolling sidebar above Android's taskbar", () => {
  const { part, style } = column(<SidebarColumn>{null}</SidebarColumn>);

  expect(part).toBe('scroll');
  expect(style).toMatchObject({ marginBottom: TASKBAR });
});

it("ends the sidebar of your events above Android's taskbar, scrolling or not", () => {
  const listed = (
    <SidebarColumn listing>
      <SidebarEvents events={[]} />
    </SidebarColumn>
  );
  const fits = column(listed);
  expect(fits.part).toBe('view');
  expect(fits.style).toMatchObject({ marginBottom: TASKBAR });

  act(() => root.unmount());
  root = createRoot(page);
  native.room = 0;
  const short = column(listed);
  expect(short.part).toBe('scroll');
  expect(short.style).toMatchObject({ marginBottom: TASKBAR });
});

it('leaves the iPad sidebar running to the foot of the window', () => {
  native.os = 'ios';

  expect(column(<SidebarColumn>{null}</SidebarColumn>).style).toMatchObject({ marginBottom: 0 });
});

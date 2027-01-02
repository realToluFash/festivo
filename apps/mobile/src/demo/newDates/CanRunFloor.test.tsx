// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { shell } from '../addingGuests/drawnForTests.tsx';
import { ACCESS, CanRunFloorScreen } from './CanRunFloor.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../components/Brand.tsx', () => ({ Brand: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Initials.tsx', () => ({ Initials: () => null }));
vi.mock('../../components/Sheet.tsx', () => ({ Sheet: () => null, SheetScrollView: () => null }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/TodayCover.tsx', () => ({
  PHONE_TAB_BAR: 64,
  TabBar: ({
    tabs,
    bottom,
    say,
  }: {
    tabs: readonly (readonly [string, string])[];
    bottom: number;
    say: (tab: string) => string;
  }) => (
    <nav data-bottom={bottom}>
      {tabs.map(([tab]) => (
        <button key={tab}>{say(tab)}</button>
      ))}
    </nav>
  ),
}));
vi.mock('../../components/TodaySidebar.tsx', async () => {
  const { Drawn } = await drawn();

  return {
    SidebarColumn: Drawn,
    SidebarPlaces: Drawn,
    SidebarPlace: ({ label }: { label: string }) => <button>{label}</button>,
  };
});
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ uplifted = false, children }: { uplifted?: boolean; children: ReactNode }) => (
    <main data-uplifted={uplifted}>{children}</main>
  ),
}));
vi.mock('../overviewStages/AreaStrip.tsx', () => ({
  AreaStrip: ({ only, word }: { only: readonly string[]; word: () => string }) =>
    only.map((area) => <button key={area}>{word()}</button>),
}));
vi.mock('../overviewStages/StageCover.tsx', () => ({
  StageCover: ({ access }: { access: string }) => <p>{access}</p>,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Object.assign(shell, { layout: 'phone', bottom: 0 });
  vi.unstubAllGlobals();
});

it.each([
  ['phone', ['Overview', 'More']],
  ['portrait', ['Overview']],
  ['landscape', ['Overview']],
] as const)('shows their access and no way to the guests on a %s', (layout, places) => {
  Object.assign(shell, { layout, bottom: 34 });
  act(() => root.render(<CanRunFloorScreen language="en" />));

  expect(host.textContent).toContain(ACCESS);
  expect(host.textContent).toContain('Kemi Adeyemi');
  expect([...host.querySelectorAll('button')].map((one) => one.textContent)).toEqual(places);
  expect(host.textContent).not.toMatch(/guest|coming/i);
});

it('stands its bar where the uplift’s other pages have theirs', () => {
  shell.bottom = 34;
  act(() => root.render(<CanRunFloorScreen language="en" />));

  expect(host.querySelector('nav')?.dataset.bottom).toBe('20');
  expect(host.querySelector('main')?.dataset.uplifted).toBe('true');
});

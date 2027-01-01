// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import type { ShownEvent } from '../kit/today.ts';
import { DemoSidebar } from './Sidebar.tsx';

const page = vi.hoisted(() => ({
  older: vi.fn(),
  shell: { open: (_opens: { to: string; id: string; name: string }) => undefined as void },
}));

vi.mock('expo-router', () => ({ useGlobalSearchParams: () => ({}) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../components/TodayCover.tsx', () => ({ SETTINGS_ID: {} }));
vi.mock('../components/TodaySidebar.tsx', async () => {
  const { useTodayShell } = await import('../components/todayShell.ts');

  return {
    TodaySidebar: ({ events }: { events: readonly ShownEvent[] }) => {
      const { open } = useTodayShell();

      return events.map(({ id, name }) => (
        <button key={id} type="button" onClick={() => open({ to: 'event', id, name })} />
      ));
    },
  };
});
vi.mock('../components/todayShell.ts', () => ({
  TodayShellProvider: ({ value, children }: { value: typeof page.shell; children: never }) => {
    page.shell = value;

    return children;
  },
  useTodayShell: () => page.shell,
}));
vi.mock('./events/openEvent.ts', () => ({ openEvent: page.older }));
vi.mock('./OrgSwitcher.tsx', () => ({ useCurrentPlace: () => null }));

const WEDDING: ShownEvent = { id: 'evt-wed-4', name: 'The wedding', mesh: 'rose', photo: null };

function press(onEvent?: (id: string) => void) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const box = document.createElement('div');
  const root = createRoot(box);
  act(() => root.render(<DemoSidebar events={[WEDDING]} onTab={vi.fn()} onEvent={onEvent} />));
  act(() => box.querySelector('button')?.click());
  act(() => root.unmount());
  vi.unstubAllGlobals();
}

it('opens an event as its page says, and on the older event page where the page says nothing', () => {
  const opened = vi.fn();
  press(opened);
  expect(opened).toHaveBeenCalledExactlyOnceWith('evt-wed-4');
  expect(page.older).not.toHaveBeenCalled();

  press();
  expect(page.older).toHaveBeenCalledExactlyOnceWith('evt-wed-4');
});

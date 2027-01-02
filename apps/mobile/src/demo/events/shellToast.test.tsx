// @vitest-environment jsdom
import { type ComponentProps, act, useContext, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import type { PageToast } from '../../components/Summary.tsx';
import { ToastTop } from '../toastTop.ts';
import { EventsShell } from './Route.tsx';

const device = vi.hoisted(() => ({ inset: 0 }));
const { Drawn } = vi.hoisted(() => ({
  Drawn: ({ children }: { children?: React.ReactNode }) => children,
}));

vi.mock('expo-router', () => ({
  router: {},
  Redirect: () => null,
  useLocalSearchParams: () => ({}),
}));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: device.inset }),
}));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../../components/EnquiriesWayIn.tsx', () => ({}));
vi.mock('../../components/Summary.tsx', () => ({
  PageToast: ({ bottom, onAt }: ComponentProps<typeof PageToast>) => {
    const at = useRef(onAt);
    useEffect(() => at.current?.({ words: '', top: 480 }), []);

    return <i data-testid="toast">{bottom}</i>;
  },
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64 }));
vi.mock('../OrgSwitcher.tsx', () => ({ OrgSwitcherProvider: Drawn }));
vi.mock('../Welcome.tsx', () => ({ useCoverStatusBar: () => undefined }));
vi.mock('../assistant/AssistantState.tsx', () => ({}));
vi.mock('../bandHolds/Reach.tsx', () => ({ ReachProvider: Drawn, reachBack: () => '' }));
vi.mock('../eventsHome/EventsHomeRoute.tsx', () => ({}));
vi.mock('../settings/Route.tsx', () => ({}));
vi.mock('./EventFrame.tsx', () => ({}));
vi.mock('./EventGone.tsx', () => ({}));
vi.mock('./EventLinkPage.tsx', () => ({}));
vi.mock('./EventPage.tsx', () => ({}));
vi.mock('./EventsList.tsx', () => ({}));
vi.mock('./NewEvent.tsx', () => ({}));

it.each([
  [34, true, 20],
  [0, true, 12],
  [34, false, 30],
  [0, false, 12],
])(
  'stands its toast 10 over the tab bar its page has: inset %s, uplifted %s (sc-190505)',
  (inset, uplifted, bar) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    device.inset = inset;
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <EventsShell told="Live" uplifted={uplifted}>
          {null}
        </EventsShell>,
      ),
    );

    expect(host.querySelector('[data-testid="toast"]')?.textContent).toBe(String(bar + 64 + 10));
    act(() => root.unmount());
    vi.unstubAllGlobals();
  },
);

it('tells the page under it where its toast starts (sc-190508)', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const Page = () => <b>{useContext(ToastTop)}</b>;
  act(() =>
    root.render(
      <EventsShell told="Live">
        <Page />
      </EventsShell>,
    ),
  );

  expect(host.querySelector('b')?.textContent).toBe('480');
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

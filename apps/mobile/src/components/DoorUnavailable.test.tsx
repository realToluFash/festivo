// @vitest-environment jsdom
import { type OutsideEvent } from '@soirely/api-client';
import { router, useIsFocused } from 'expo-router';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { forgetUnsynced } from '../kit/doorStore.ts';
import { showUnsynced } from '../kit/doorUnsynced.ts';
import { CheckInUnavailable, useDoorWayOn } from './DoorUnavailable.tsx';
import { useReadOut } from './ReadOut.tsx';

const session = vi.hoisted(() => ({
  organisation: null as { id: string } | null,
  id: 'ama',
  outsideEvents: [] as OutsideEvent[],
}));

vi.mock('expo-router', () => ({ router: { dismissTo: vi.fn() }, useIsFocused: vi.fn() }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string; count?: number }) =>
      values?.name ?? (values?.count == null ? key : `${key} ${values.count}`),
  }),
}));
vi.mock('../kit/serverNow.ts', () => ({
  useServerNow: () => new Date('2026-12-23T18:00:00Z'),
}));
vi.mock('../signedIn.ts', () => ({
  useSignedIn: () => ({ organisation: session.organisation, account: session }),
  rereadAccount: async () => undefined,
}));
vi.mock('../steps/StepScreen.tsx', () => ({
  StepScreen: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./Events.tsx', () => ({
  EventNotFound: ({ warning }: { warning: ReactNode }) => warning,
  OutsideNotFound: ({ warning }: { warning: ReactNode }) => warning,
}));
vi.mock('./Notice.tsx', () => ({
  Notice: ({ title, body }: { title: string; body: string }) => `${title} ${body}`,
}));
vi.mock('../kit/doorStore.ts', () => ({ forgetUnsynced: vi.fn(async () => undefined) }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./useSystemBack.ts', () => ({ useSystemBack: vi.fn() }));

const held: OutsideEvent = {
  id: 'held',
  name: 'Studio launch',
  organisationName: 'Studio',
  role: 'can_check_in',
  jobLabel: null,
  startsAt: '2026-12-24T16:00:00Z',
  endsAt: '2026-12-24T22:00:00Z',
  timeZone: 'UTC',
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  host = document.createElement('div');
  root = createRoot(host);
  vi.mocked(useIsFocused).mockReturnValue(true);
  session.organisation = null;
  session.outsideEvents = [{ ...held, id: 'refused' }];
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('only sends the Check-in refusal to the reader once the route is in front', () => {
  vi.mocked(useIsFocused).mockReturnValue(false);
  const draw = () =>
    root.render(<CheckInUnavailable member={false} back={null} unsynced={0} onBack={vi.fn()} />);
  act(draw);
  expect(useReadOut).toHaveBeenLastCalledWith(null);

  vi.mocked(useIsFocused).mockReturnValue(true);
  act(draw);
  expect(useReadOut).toHaveBeenLastCalledWith('eventsScreen.notFound');
});

it.each([
  { member: true, other: true, label: 'eventsScreen.backToEvents', href: '/events' },
  { member: false, other: true, label: held.name, href: '/events/held?chosen=1' },
  { member: false, other: false, label: 'outsideEvent.continue', href: '/' },
])('routes the unavailable door using $label', async ({ member, other, label, href }) => {
  if (member) session.organisation = { id: 'org' };
  if (other) session.outsideEvents.push(held);

  function Screen() {
    const way = useDoorWayOn('refused', true, 'gone');
    return <button onClick={way.go}>{way.label}</button>;
  }

  act(() => root.render(<Screen />));
  const button = host.querySelector('button')!;
  expect(button.textContent).toBe(label);
  await act(async () => button.click());
  expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(href);
});

it.each([true, false])('warns of unconfirmed arrivals, said once with the refusal', (member) => {
  act(() =>
    root.render(<CheckInUnavailable member={member} back={null} unsynced={2} onBack={vi.fn()} />),
  );
  expect(host.textContent).toBe('checkIn.unsynced 2 checkIn.unsyncedAsk');
  expect(useReadOut).toHaveBeenLastCalledWith(
    'eventsScreen.notFound. checkIn.unsynced 2. checkIn.unsyncedAsk',
  );
});

it('draws no warning when every arrival was confirmed', () => {
  act(() =>
    root.render(<CheckInUnavailable member={false} back={null} unsynced={0} onBack={vi.fn()} />),
  );
  expect(host.textContent).toBe('');
});

it('clears the count for good on the way on, and from the door screen left under it', async () => {
  function Door() {
    const way = useDoorWayOn('refused', true);
    return <button onClick={way.go}>{way.unsynced}</button>;
  }
  const draw = (scanner: boolean) =>
    act(() =>
      root.render(
        <>
          <Door />
          {scanner && <Door />}
        </>,
      ),
    );
  act(() => {
    showUnsynced('ama', 'refused', 2);
    showUnsynced('ama', 'other', 5);
    showUnsynced('ben', 'refused', 7);
  });
  draw(true);
  expect(host.textContent).toBe('22');

  await act(async () => host.querySelectorAll('button')[1]!.click());
  expect(forgetUnsynced).toHaveBeenCalledExactlyOnceWith('ama', 'refused');
  expect(host.textContent).toBe('22');
  draw(false);
  expect(host.textContent).toBe('0');
});

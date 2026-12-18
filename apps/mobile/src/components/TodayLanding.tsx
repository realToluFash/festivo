import { type Account, type ListedEvent, type Membership } from '@soirely/api-client';
import {
  firstName,
  followedIds,
  roleHolds,
  roleName,
  serverClock,
  todayView,
} from '@soirely/domain';
import { router } from 'expo-router';
import {
  type ReactNode,
  type RefCallback,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';

import { api } from '../api.ts';
import type { Tab } from './TodayCover.tsx';
import { followTodayFigures } from './todayFigures.ts';
import { TodayScreen } from './TodayScreen.tsx';
import { useRunSchedule } from './todayRunSchedule.ts';
import { useBellOpens } from './BellOpens.tsx';
import { type Opens, type TodayShell, TodayShellProvider } from './todayShell.ts';
import { dateLocale } from '../i18n/index.ts';
import { DESTINATION_HREF, SECTION_HREF } from '../kit/appNav.ts';
import { SEARCH_HREF } from '../kit/searchLinks.ts';
import { todayMoment, waitingMoment } from '../kit/todayMoment.ts';
import { asOfWords, runNowOf } from '../kit/todayRun.ts';
import { useLayout } from '../layout/useLayout.ts';
import { publishSidebarEvents, useListedEvents } from '../sidebarEvents.ts';
import { useUnread } from '../notificationsUnread.ts';
import { type ScreenOffline, useHandOffline, useOffline } from '../offline.ts';
import { afterFailedLoad } from '../offlineLoad.ts';
import { useFrameOrgOpener } from './AppFrame.tsx';
import type { SightScroll } from './intoView.ts';
import { Refreshing } from './Refreshing.tsx';
import type { ScreenReaderTarget } from './screenReaderFocus.ts';
import { useCoverStatusBar } from './Welcome.tsx';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; events: readonly ListedEvent[]; at: Date };

const TAB_HREF = {
  Events: DESTINATION_HREF.events,
  Calendar: DESTINATION_HREF.calendar,
  Settings: DESTINATION_HREF.settings,
} as const;

/** Where signing in lands, for a role that can read events (sc-29090): Today, from the organisation's events. */
export function TodayLanding({
  account,
  organisation,
  notices,
  firstHeading,
  noticeScroll,
  onOffline,
}: {
  account: Account;
  organisation: Membership;
  notices: ReactNode;
  /** The first heading under the notices, where focus goes once the last of them is closed. */
  firstHeading: RefCallback<ScreenReaderTarget>;
  noticeScroll: RefObject<SightScroll | null>;
  onOffline: (offline: ScreenOffline) => void;
}) {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const unread = useUnread();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const reload = useCallback(() => setRefresh((n) => n + 1), []);
  const { watch, stale, refreshing } = useOffline({
    loaded: load.kind === 'loaded',
    reload,
    focusTitle: () => undefined,
  });

  useHandOffline(onOffline, { stale, refreshing });
  // With the band on top, the clock sits on the page, not on the cover (sc-93).
  useCoverStatusBar(kind === 'tabletLandscape' || stale != null ? 'dark' : 'light', false);

  // The greeting and the week are the hour's and the day's, so coming back to the app reads them again.
  useEffect(() => {
    const foreground = AppState.addEventListener('change', (now) => {
      if (now === 'active') reload();
    });

    return () => foreground.remove();
  }, [reload]);

  useEffect(() => {
    let live = true;

    watch(api.allEvents(organisation.id)).then(
      (events) => {
        const at = serverClock.now();
        publishSidebarEvents(account.id, organisation.id, { events, at });
        if (live) setLoad({ kind: 'loaded', events, at });
      },
      (error: unknown) => live && setLoad((was) => afterFailedLoad(was, error, { kind: 'failed' })),
    );

    return () => {
      live = false;
    };
  }, [account.id, organisation.id, attempt, refresh, watch]);

  const followed = load.kind === 'loaded' ? followedIds(load.events).join(',') : '';

  useEffect(() => {
    if (followed === '') return;

    return followTodayFigures(organisation.id, followed.split(','), (merge) =>
      setLoad((was) => (was.kind === 'loaded' ? { ...was, events: merge(was.events) } : was)),
    );
  }, [organisation.id, followed]);

  const open = useCallback((opens: Opens) => {
    switch (opens.to) {
      case 'event':
        router.push(`/events/${opens.id}`);
        return;
      case 'runOfShow':
        router.push({
          pathname: '/events/[id]/night',
          params: opens.track == null ? { id: opens.id } : { id: opens.id, track: opens.track },
        });
        return;
      case 'calendar':
      case 'events':
        router.navigate(DESTINATION_HREF[opens.to]);
        return;
      case 'create':
        router.push('/events/new');
        return;
      case 'notifications':
        router.push('/notifications');
        return;
      case 'account':
        router.navigate(SECTION_HREF.account);
        return;
      case 'search':
        router.push(SEARCH_HREF);
        return;
    }
  }, []);
  const shell = useMemo<TodayShell>(
    () => ({
      organisation: organisation.name,
      person: { name: account.name, role: roleName(t, organisation.role) },
      unread,
      creates: roleHolds(organisation, 'events.create'),
      search: true,
      open,
      useOrgOpener: useFrameOrgOpener,
      useBell: useBellOpens,
    }),
    [account.name, organisation, unread, open, t],
  );
  const reader = {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    locale: dateLocale(),
  };
  const underWay =
    load.kind === 'loaded' ? (todayView(load, serverClock.now(), reader).now?.event ?? null) : null;
  const { schedule, asOf } = useRunSchedule(underWay, refresh);
  const onTab = useCallback((tab: Tab) => {
    if (tab !== 'Today') router.navigate(TAB_HREF[tab]);
  }, []);
  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  const listed = useListedEvents(account.id, organisation.id);

  const at = serverClock.now();
  const shown =
    load.kind === 'loaded'
      ? todayMoment(load, at, reader, firstName(account.name), t)
      : waitingMoment(at, reader, firstName(account.name), t);
  const moment =
    shown.now == null || schedule == null
      ? shown
      : {
          ...shown,
          run: runNowOf(shown.now.name, schedule, at, reader.locale, t),
          asOf: asOfWords(asOf, at, schedule.timeZone, reader.locale, t),
        };

  return (
    <TodayShellProvider value={shell}>
      <TodayScreen
        moment={moment}
        onTab={onTab}
        firstHeading={firstHeading}
        noticeScroll={noticeScroll}
        waiting={
          load.kind === 'loaded' ? undefined : { state: load.kind, onRetry: retry, sidebar: listed }
        }
        notices={
          <>
            {refreshing && <Refreshing testID="today.refreshing" />}
            {notices}
          </>
        }
      />
    </TodayShellProvider>
  );
}

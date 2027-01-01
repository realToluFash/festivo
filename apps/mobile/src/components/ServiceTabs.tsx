import { type RefObject, createRef, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { choseServiceTab, lastServiceTab } from '../kit/lastServiceTab.ts';
import { TabCycleView } from '../../modules/screen-reader-focus/index.ts';
import {
  SERVICE_TABLET_PAGE,
  SERVICE_TABLET_PANEL_HEADING,
  type ServiceTabId,
  firstTab,
  serviceTabsFor,
  serviceTitle,
} from '../kit/serviceTabs.ts';
import { useLayout } from '../layout/useLayout.ts';
import { TAB_SIZE } from '../layout/undoBand.ts';
import { tokens } from '../theme/tokens.ts';
import { FloorScreen } from './FloorScreen.tsx';
import { NextScreen } from './NextScreen.tsx';
import { ServiceTab } from './ServiceTab.tsx';
import { TeamTab } from './TeamTab.tsx';
import { Text } from './Text.tsx';
import { TAB_GAP, useTabLabels } from './UndoBand.tsx';
import { useShownTitle } from './useShownTitle.ts';

const TAB_WORD = {
  next: 'service.next.title',
  floor: 'service.floor.title',
  service: 'service.run.title',
  team: 'service.team.title',
} as const;

const ServiceTabsView = TabCycleView ?? View;
const PHONE_SERVICE_PAGE = 'service.phone.page';
const TEAM_PAGE = 'service.team.page';
const TAB_BAR = 'service.tabs';
const PHONE_SERVICE_CYCLE = [PHONE_SERVICE_PAGE, TAB_BAR] as const;
const TABLET_SERVICE_CYCLE = [SERVICE_TABLET_PAGE, TAB_BAR, SERVICE_TABLET_PANEL_HEADING] as const;
const TABLET_TEAM_CYCLE = [TEAM_PAGE, TAB_BAR] as const;

interface Read {
  manage: boolean;
  event: string;
  onSection: boolean;
}

/** The service's own tabs (sc-4009): Next (sc-1361), Floor, and Service (sc-4026). Each stays mounted once shown, so switching needs no connection. */
export function ServiceTabs({
  eventId,
  onBack,
  from,
  opensOn,
}: {
  eventId: string;
  onBack: () => void;
  from: 'overview' | 'night' | null;
  /** The tab the link names, or null for the one this person opens on (sc-1361). */
  opensOn: ServiceTabId | null;
}) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ServiceTabId | null>(opensOn);
  const [read, setRead] = useState<Read | null>(null);
  const [last, setLast] = useState<{ tab: ServiceTabId | null } | null>(null);
  const back = { onBack, label: useBackLabel(from), from };
  const onRead = useCallback(
    (manage: boolean, event: string, onSection: boolean) => setRead({ manage, event, onSection }),
    [],
  );
  const { kind } = useLayout();
  const tabs = serviceTabsFor({ phone: kind === 'phone', manage: read?.manage ?? true });
  const [floorTitle, setFloorTitle] = useState<string | null>(null);
  const [opens, setOpens] = useState<{ key: string; at: number } | null>(null);
  const [teamOn, setTeamOn] = useState<{ place: string; at: number } | null>(null);
  const { t } = useTranslation();
  const [tabRefs] = useState(
    () =>
      Object.fromEntries(
        Object.keys(TAB_WORD).map((one) => [one, createRef<ViewInstance | null>()]),
      ) as Record<ServiceTabId, RefObject<ViewInstance | null>>,
  );
  const barRefs = tabs.map((one) => tabRefs[one]);

  useEffect(() => {
    void lastServiceTab(eventId).then((was) => setLast({ tab: was }));
  }, [eventId]);

  const chosen =
    read == null || last == null
      ? tab
      : tab != null && tabs.includes(tab)
        ? tab
        : firstTab({
            named: opensOn,
            onSection: read.onSection,
            manage: read.manage,
            last: last.tab,
            tabs,
          });

  useShownTitle(
    serviceTitle(
      { tabs, tab: chosen ?? 'floor', floor: floorTitle },
      { service: t('service.run.title'), next: t('service.next.title') },
    ),
  );

  const pick = (next: ServiceTabId) => {
    setTab(next);
    void choseServiceTab(eventId, next);
  };

  const teamCycle = TabCycleView != null && kind !== 'phone' && chosen === 'team';
  const serviceCycle =
    TabCycleView != null && chosen === 'service'
      ? kind === 'phone'
        ? PHONE_SERVICE_CYCLE
        : TABLET_SERVICE_CYCLE
      : undefined;
  const cycle = serviceCycle ?? (teamCycle ? TABLET_TEAM_CYCLE : undefined);
  const bar = chosen != null && (
    <TabBar
      tabs={tabs}
      current={chosen}
      onPick={pick}
      bottom={Math.max(insets.bottom, tokens.spaceSm)}
      tabRefs={barRefs}
      nativeID={cycle == null ? undefined : TAB_BAR}
    />
  );

  return (
    <ServiceTabsView style={styles.page} {...(cycle == null ? {} : { cycle })}>
      <View style={[styles.page, chosen !== 'floor' && styles.hidden]}>
        <FloorScreen
          eventId={eventId}
          onBack={onBack}
          from={from}
          onRead={onRead}
          onTitle={setFloorTitle}
          blank={chosen == null || (chosen === 'service' && read == null)}
          saysMoved={chosen !== 'next'}
          opens={opens}
        />
      </View>
      {read != null && chosen != null && (
        <>
          <View style={[styles.page, chosen !== 'next' && styles.hidden]}>
            <NextScreen eventId={eventId} saysMoved={chosen === 'next'} />
          </View>
          {tabs.includes('service') && (
            <View
              nativeID={cycle === PHONE_SERVICE_CYCLE ? PHONE_SERVICE_PAGE : undefined}
              style={[
                styles.page,
                { paddingTop: insets.top },
                chosen !== 'service' && styles.hidden,
              ]}
            >
              <ServiceTab
                eventId={eventId}
                event={read.event}
                manage={read.manage}
                back={back}
                onGoToTable={(key) => {
                  setOpens({ key, at: Date.now() });
                  pick('floor');
                }}
                onTeam={
                  tabs.includes('team')
                    ? (place) => {
                        setTeamOn({ place, at: Date.now() });
                        pick('team');
                      }
                    : undefined
                }
                barRefs={chosen === 'service' ? barRefs : undefined}
              />
            </View>
          )}
          {tabs.includes('team') && (
            <View
              style={[styles.page, { paddingTop: insets.top }, chosen !== 'team' && styles.hidden]}
            >
              <TeamTab
                eventId={eventId}
                back={back}
                opens={teamOn}
                cyclePageId={teamCycle ? TEAM_PAGE : undefined}
              />
            </View>
          )}
          {bar}
        </>
      )}
    </ServiceTabsView>
  );
}

function useBackLabel(from: 'overview' | 'night' | null): string {
  const { t } = useTranslation();

  if (from === 'overview') return t('eventNav.overview');
  if (from === 'night') return t('myNight.title');

  return t('service.floor.listBack');
}

/** Every label whole on one line at one size, the widest deciding it (sc-126439). */
function TabBar({
  tabs,
  current,
  onPick,
  bottom,
  tabRefs,
  nativeID,
}: {
  tabs: readonly ServiceTabId[];
  current: ServiceTabId;
  onPick: (tab: ServiceTabId) => void;
  bottom: number;
  tabRefs: readonly RefObject<ViewInstance | null>[];
  nativeID?: string | undefined;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const labels = tabs.map((tab) => t(TAB_WORD[tab]));
  const [bar, setBar] = useState(0);
  const fit = useTabLabels(labels, fontScale, bar);

  return (
    <View
      nativeID={nativeID}
      style={[styles.tabs, { paddingBottom: bottom }]}
      onLayout={(e) => setBar(e.nativeEvent.layout.width - tokens.spaceSm * 2)}
      accessibilityRole="tablist"
    >
      {fit.measure}
      {tabs.map((tab, at) => (
        <Pressable
          key={tab}
          ref={tabRefs[at]}
          onPress={() => onPick(tab)}
          accessibilityRole="tab"
          accessibilityState={{ selected: current === tab }}
          style={[styles.tab, { paddingHorizontal: fit.pad }, current === tab && styles.tabOn]}
          testID={`service.tab.${tab}`}
        >
          <Text
            // A new size mounts a new Text, so iOS never draws one size in the box laid out for another (sc-69816).
            key={fit.size}
            size={fit.size ?? TAB_SIZE}
            weight={current === tab ? 'bold' : 'semibold'}
            allowFontScaling={false}
            numberOfLines={1}
            style={[
              current === tab ? styles.accent : styles.secondary,
              fit.size == null && styles.pending,
            ]}
          >
            {labels[at]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  hidden: { display: 'none' },
  accent: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  tabs: {
    flexDirection: 'row',
    gap: TAB_GAP,
    paddingHorizontal: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    backgroundColor: tokens.colorCard,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    paddingVertical: tokens.spaceXs,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: tokens.colorAccentTint },
  pending: { opacity: 0 },
});

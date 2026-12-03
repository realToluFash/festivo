import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { choseServiceTab, lastServiceTab } from '../kit/lastServiceTab.ts';
import { type ServiceTabId, firstTab, serviceTabs, serviceTitle } from '../kit/serviceTabs.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { FloorScreen } from './FloorScreen.tsx';
import { NextScreen } from './NextScreen.tsx';
import { ServiceTab } from './ServiceTab.tsx';
import { Text } from './Text.tsx';
import { useShownTitle } from './useShownTitle.ts';

const TAB_WORD = {
  next: 'service.next.title',
  floor: 'service.floor.title',
  service: 'service.run.title',
} as const;

interface Read {
  manage: boolean;
  event: string;
  onSection: boolean;
}

/** The service's own tabs (sc-4009): Next (sc-1361), Floor, and Service for service.manage. Each stays mounted once shown, so switching needs no connection. */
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
  const wide = useLayout().kind === 'tabletLandscape';
  const [tab, setTab] = useState<ServiceTabId | null>(opensOn);
  const [read, setRead] = useState<Read | null>(null);
  const [last, setLast] = useState<{ tab: ServiceTabId | null } | null>(null);
  const back = { onBack, label: useBackLabel(from), from };
  const onRead = useCallback(
    (manage: boolean, event: string, onSection: boolean) => setRead({ manage, event, onSection }),
    [],
  );
  const tabs = serviceTabs(read?.manage ?? false);
  const [floorTitle, setFloorTitle] = useState<string | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    void lastServiceTab(eventId).then((was) => setLast({ tab: was }));
  }, [eventId]);

  const chosen =
    read == null || last == null
      ? tab
      : (tab ?? firstTab({ named: opensOn, onSection: read.onSection, last: last.tab, tabs }));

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

  const bar = chosen != null && (
    <TabBar
      tabs={tabs}
      current={chosen}
      onPick={pick}
      bottom={Math.max(insets.bottom, tokens.spaceSm)}
    />
  );
  const barInNext = wide && chosen === 'next';

  return (
    <View style={styles.page}>
      <View style={[styles.page, chosen !== 'floor' && styles.hidden]}>
        <FloorScreen
          eventId={eventId}
          onBack={onBack}
          from={from}
          onRead={onRead}
          onTitle={setFloorTitle}
          blank={chosen == null || (chosen === 'service' && read == null)}
          saysMoved={chosen !== 'next'}
        />
      </View>
      {read != null && chosen != null && (
        <>
          <View style={[styles.page, chosen !== 'next' && styles.hidden]}>
            <NextScreen
              eventId={eventId}
              tabs={barInNext ? bar : null}
              saysMoved={chosen === 'next'}
            />
          </View>
          {tabs.includes('service') && (
            <View
              style={[
                styles.page,
                { paddingTop: insets.top },
                chosen !== 'service' && styles.hidden,
              ]}
            >
              <ServiceTab eventId={eventId} event={read.event} back={back} />
            </View>
          )}
          {!barInNext && bar}
        </>
      )}
    </View>
  );
}

function useBackLabel(from: 'overview' | 'night' | null): string {
  const { t } = useTranslation();

  if (from === 'overview') return t('eventNav.overview');
  if (from === 'night') return t('myNight.title');

  return t('service.floor.listBack');
}

function TabBar({
  tabs,
  current,
  onPick,
  bottom,
}: {
  tabs: readonly ServiceTabId[];
  current: ServiceTabId;
  onPick: (tab: ServiceTabId) => void;
  bottom: number;
}) {
  const { t } = useTranslation();

  return (
    <View style={[styles.tabs, { paddingBottom: bottom }]} accessibilityRole="tablist">
      {tabs.map((tab) => (
        <Pressable
          key={tab}
          onPress={() => onPick(tab)}
          accessibilityRole="tab"
          accessibilityState={{ selected: current === tab }}
          style={[styles.tab, current === tab && styles.tabOn]}
          testID={`service.tab.${tab}`}
        >
          <Text
            size={15}
            weight={current === tab ? 'bold' : 'semibold'}
            style={current === tab ? styles.accent : styles.secondary}
            numberOfLines={1}
          >
            {t(TAB_WORD[tab])}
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
    gap: 4,
    paddingHorizontal: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    backgroundColor: tokens.colorCard,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: tokens.colorAccentTint },
});

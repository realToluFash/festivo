import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type ServiceTabId, serviceTabs, serviceTitle } from '../kit/serviceTabs.ts';
import { tokens } from '../theme/tokens.ts';
import { FloorScreen } from './FloorScreen.tsx';
import { ServiceTab } from './ServiceTab.tsx';
import { Text } from './Text.tsx';
import { useShownTitle } from './useShownTitle.ts';

const TAB_WORD = { floor: 'service.floor.title', service: 'service.run.title' } as const;

/** The service's own tabs (sc-4009). Both stay mounted, so switching needs no connection. */
export function ServiceTabs({
  eventId,
  onBack,
  from,
  opensOn,
}: {
  eventId: string;
  onBack: () => void;
  from: 'overview' | 'night' | null;
  opensOn: ServiceTabId;
}) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<ServiceTabId>(opensOn);
  const [managed, setManaged] = useState<{ manage: boolean; event: string } | null>(null);
  const back = { onBack, label: useBackLabel(from), from };
  const onRead = useCallback((manage: boolean, event: string) => setManaged({ manage, event }), []);
  const tabs = serviceTabs(managed?.manage ?? false);
  const [floorTitle, setFloorTitle] = useState<string | null>(null);
  const { t } = useTranslation();
  useShownTitle(serviceTitle({ tabs, tab, floor: floorTitle }, t('service.run.title')));

  return (
    <View style={styles.page}>
      <View style={[styles.page, tabs.length > 0 && tab !== 'floor' && styles.hidden]}>
        <FloorScreen
          eventId={eventId}
          onBack={onBack}
          from={from}
          onRead={onRead}
          onTitle={setFloorTitle}
          blank={opensOn === 'service' && managed == null}
        />
      </View>
      {managed != null && tabs.includes('service') && (
        <>
          <View
            style={[styles.page, { paddingTop: insets.top }, tab !== 'service' && styles.hidden]}
          >
            <ServiceTab eventId={eventId} event={managed.event} back={back} />
          </View>
          <TabBar
            tabs={tabs}
            current={tab}
            onPick={setTab}
            bottom={Math.max(insets.bottom, tokens.spaceSm)}
          />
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

import { Stack, router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { OrganisationEvent } from '@soirely/api-client';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppFrame } from '../../../src/components/AppFrame.tsx';
import { CheckInView } from '../../../src/components/CheckInView.tsx';
import { CheckInUnavailable, useDoorWayOn } from '../../../src/components/DoorUnavailable.tsx';
import { Back } from '../../../src/components/SettingsParts.tsx';
import { useSidebarCard } from '../../../src/components/sidebarCard.ts';
import { Text, type TextHandle } from '../../../src/components/Text.tsx';
import { CHECK_IN_FROM, checkInBackOf, scanHrefOf } from '../../../src/kit/myNight.ts';
import { CAME_FROM } from '../../../src/kit/outsideEvent.ts';
import { goToArea, goUpToEvent } from '../../../src/kit/upToEvent.ts';
import { useLayout } from '../../../src/layout/useLayout.ts';
import { tokens } from '../../../src/theme/tokens.ts';

/** /events/<id>/check-in (sc-1454): the door, opened from the event's Guests with Open check-in, or from Your night's Check-in (sc-28230), which it leads back to. On a phone it draws its own compact bar and no tab bar; upright, the way back beside the bell; on a tablet the title scrolls with the list, as the demo's `door` does. */
export default function EventCheckIn() {
  const { t } = useTranslation();
  const { kind } = useLayout();
  const {
    id = '',
    focus,
    tap,
    [CAME_FROM]: cameFrom,
    [CHECK_IN_FROM]: from,
  } = useLocalSearchParams<{
    id?: string;
    focus?: string;
    tap?: string;
    [CAME_FROM]?: string;
    [CHECK_IN_FROM]?: string;
  }>();
  const navigation = useNavigation();
  const phone = kind === 'phone';
  const landscape = kind === 'tabletLandscape';
  const way = checkInBackOf(id, from);
  const back = () =>
    way.href ? router.dismissTo(way.href) : goToArea(navigation, router, id, 'guests');
  const backLabel = t(way.label);
  const title = useRef<TextHandle>(null);
  const [event, setEvent] = useState<OrganisationEvent | null>(null);
  const [unavailableId, setUnavailableId] = useState<string | null>(null);
  const unavailable = unavailableId === id;
  const onUnavailable = useCallback(() => {
    setEvent(null);
    setUnavailableId(id);
  }, [id]);
  const card = useSidebarCard(!unavailable && event?.id === id ? event : null);
  const wayOn = useDoorWayOn(id, unavailable, cameFrom);
  const insets = useSafeAreaInsets();

  if (unavailable)
    return (
      <>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <CheckInUnavailable
          member={wayOn.member}
          back={wayOn.back}
          unsynced={wayOn.unsynced}
          onBack={wayOn.go}
        />
      </>
    );

  return (
    <AppFrame
      current="events"
      title={t('checkIn.title')}
      titleRef={title}
      back={landscape ? undefined : { label: backLabel, onPress: back, pill: true }}
      backInBody={landscape}
      ownChrome={phone}
      untitled={!phone}
      shownTitle={t('checkIn.title')}
      inEvent={{
        area: 'guests',
        onArea: (area) =>
          area === 'overview'
            ? goUpToEvent(navigation, router, id)
            : goToArea(navigation, router, id, area),
        card,
      }}
    >
      <CheckInView
        key={id}
        eventId={id}
        kind={kind}
        nav={
          phone ? (
            <View style={[styles.navArea, { paddingTop: insets.top }]}>
              <View style={styles.nav}>
                <Back label={backLabel} onPress={back} testID="checkIn.back" />
                <View style={styles.navTitle} pointerEvents="none">
                  <Text
                    ref={title}
                    size={17}
                    weight="bold"
                    numberOfLines={1}
                    accessibilityRole="header"
                  >
                    {t('checkIn.title')}
                  </Text>
                </View>
              </View>
            </View>
          ) : null
        }
        top={
          phone ? null : (
            <Text
              ref={title}
              size={landscape ? 26 : 30}
              weight="bold"
              accessibilityRole="header"
              style={styles.title}
            >
              {t('checkIn.title')}
            </Text>
          )
        }
        onEvent={setEvent}
        onUnavailable={onUnavailable}
        onScan={() => {
          const scan = scanHrefOf(id, from);
          router.push({ ...scan, params: { ...scan.params, [CAME_FROM]: cameFrom } });
        }}
        searchAsk={focus === 'search' ? (tap ?? '0') : null}
      />
    </AppFrame>
  );
}

const styles = StyleSheet.create({
  nav: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceSm,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  title: { letterSpacing: -0.6 },
  navArea: { backgroundColor: tokens.colorCard },
  navTitle: {
    position: 'absolute',
    left: 120,
    right: 120,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

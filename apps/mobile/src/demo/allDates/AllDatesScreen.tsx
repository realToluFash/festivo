import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { NameOrBack } from '../../components/SettingsParts.tsx';
import { Arrived } from '../../components/Skeleton.tsx';
import { Text } from '../../components/Text.tsx';
import { MilestoneRow, OwnerKey } from '../../components/Timeline.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { cardFrame } from '../../components/cardFrame.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { BellRow, EventFrame } from '../events/EventFrame.tsx';
import type { AreaKey } from '../events/EventsSample.ts';
import { EventsShell } from '../events/Route.tsx';
import { NW } from '../night/nightModel.ts';
import { useBehind } from '../overviewStages/useBehind.ts';
import { allDatesOf } from './AllDatesModel.ts';

/** /demo/all-dates: Overview's All dates on the Diner sample, or on ?event=, pushed inside the event's frame with the night's top (sc-129079); ?state= is the event page's, for its clock and its run of show. */
export function AllDatesRoute() {
  const params = useLocalSearchParams<{ state?: string; event?: string }>();

  return (
    <EventsShell>
      <AllDatesBody
        key={`${params.state ?? ''}|${params.event ?? ''}`}
        state={params.state}
        event={params.event}
      />
    </EventsShell>
  );
}

function AllDatesBody({ state, event }: { state: string | undefined; event: string | undefined }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const [more, setMore] = useState(false);
  const behind = useBehind();
  const { now, shown, rows } = allDatesOf(state, event);
  const phone = kind === 'phone';
  const bottom = phone
    ? Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg) + PHONE_TAB_BAR + tokens.space4xl
    : insets.bottom + tokens.space4xl;
  const toArea = (area: AreaKey) => {
    if (area === 'overview') goBack();
    else
      router.push(
        state == null
          ? `/demo/events/${shown.id}?area=${area}`
          : `/demo/events/${shown.id}?state=${state}&area=${area}`,
      );
  };

  return (
    <EventFrame
      event={shown}
      now={now}
      area="overview"
      onArea={toArea}
      more={more}
      onMore={setMore}
      fill
      phoneBack={{ label: NW.backToEvent, onPress: goBack, plain: true }}
      behind={behind}
    >
      <ScrollView
        style={styles.grow}
        contentContainerStyle={[
          styles.body,
          phone
            ? styles.bodyPhone
            : kind === 'tabletPortrait'
              ? styles.bodyUpright
              : styles.bodyTablet,
          { paddingBottom: bottom },
        ]}
      >
        {!phone && (
          <NameOrBack
            place={null}
            plain={NW.backToEvent}
            onPress={goBack}
            testID="timeline.allDates.back"
          />
        )}
        <View style={phone && styles.topPhone}>
          <BellRow>
            <Text size={28} weight="bold" accessibilityRole="header">
              {t('timeline.allDates')}
            </Text>
          </BellRow>
        </View>
        <View style={cardFrame(kind)} testID="timeline.allDates.page">
          <Arrived style={styles.allDates}>
            <Text size={tokens.typeBodyPhone.size} muted>
              {t('timeline.intro', { timeZone: shown.timeZone })}
            </Text>
            <View>
              {rows.map((marked, index) => (
                <MilestoneRow
                  key={index}
                  marked={marked}
                  timeZone={shown.timeZone}
                  now={now}
                  distance={false}
                  first={index === 0}
                />
              ))}
            </View>
            <OwnerKey />
          </Arrived>
        </View>
      </ScrollView>
    </EventFrame>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  body: { gap: tokens.spaceLg },
  bodyPhone: { paddingHorizontal: tokens.spaceLg },
  bodyTablet: { paddingHorizontal: tokens.space3xl },
  bodyUpright: { paddingHorizontal: tokens.space5xl },
  topPhone: { paddingHorizontal: tokens.spaceSm },
  allDates: { gap: tokens.spaceLg },
});

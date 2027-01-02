import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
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
import { BellRow, EventBellAt, EventFrame } from '../events/EventFrame.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { FrameLanguage } from '../events/frameLanguage.ts';
import { EventsShell } from '../events/Route.tsx';
import { NW } from '../night/nightModel.ts';
import { hiddenArea } from '../overviewStages/overviewStagesRules.ts';
import { VIEWER, VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import { type Seen, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { useBehind, useLanguageUnder } from '../overviewStages/useBehind.ts';
import { useEventWays, useToGuests } from '../overviewStages/useEventWays.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { allDatesOf, datesOfEvent } from './AllDatesModel.ts';

type Asked = Partial<Record<'state' | 'event' | 'words', string | undefined>>;

/** /demo/all-dates: Overview's All dates on the Diner sample, or on ?event=, pushed inside the event's frame with the night's top (sc-129079); ?state= is the event page's, for its clock and its run of show. Opened from an event's Overview, it is that event as it stands there. */
export function AllDatesRoute() {
  const { state, event, words } = useLocalSearchParams<Asked>();

  return (
    <DatesAsked key={`${state ?? ''}|${event ?? ''}`} state={state} event={event} words={words} />
  );
}

/** Keyed on its link by the route, so a link to the page already open reads the event again. */
function DatesAsked({ state, event, words }: Asked) {
  const language = useLanguageUnder(words);
  const [seen] = useState(() =>
    state == null && event != null ? visitNow().events[event] : undefined,
  );

  return (
    <EventsShell {...(seen?.told.reader === VIEWER && { looking: VIEWER_LOOKING })}>
      <FrameLanguage.Provider value={language}>
        {seen == null ? (
          <DatesOfSample state={state} event={event} />
        ) : (
          <DatesOfEvent seen={seen} language={language} />
        )}
      </FrameLanguage.Provider>
    </EventsShell>
  );
}

function DatesOfSample({ state, event }: { state: string | undefined; event: string | undefined }) {
  const dates = allDatesOf(state, event);
  const toArea = (area: AreaKey) => {
    if (area === 'overview') goBack();
    else
      router.push(
        state == null
          ? `/demo/events/${dates.shown.id}?area=${area}`
          : `/demo/events/${dates.shown.id}?state=${state}&area=${area}`,
      );
  };

  return <AllDatesBody {...dates} onArea={toArea} />;
}

/** All dates from an event's Overview: the frame keeps the event as it stands there, its opener and its other areas (sc-190507). */
function DatesOfEvent({ seen, language }: { seen: Seen; language: Language }) {
  const { told } = seen;
  const ways = useEventWays(seen, language);
  const toGuests = useToGuests(told);
  const bell = useStageBell(told.event.id);
  const dates = useMemo(() => datesOfEvent(told), [told]);
  const onArea = (area: AreaKey) => {
    if (area === 'overview') goBack();
    else if (area === 'guests') toGuests();
    else ways[AREA_WORDS[area]]?.();
  };

  return (
    <EventBellAt.Provider value={bell}>
      <AllDatesBody {...dates} onArea={onArea} without={hiddenArea(told.reader)} />
    </EventBellAt.Provider>
  );
}

function AllDatesBody({
  now,
  shown,
  rows,
  onArea,
  without,
}: ReturnType<typeof allDatesOf> & {
  onArea: (area: AreaKey) => void;
  without?: AreaKey | undefined;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const [more, setMore] = useState(false);
  const behind = useBehind();
  const phone = kind === 'phone';
  const bottom = phone
    ? Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg) + PHONE_TAB_BAR + tokens.space4xl
    : insets.bottom + tokens.space4xl;
  return (
    <EventFrame
      event={shown}
      now={now}
      area="overview"
      onArea={onArea}
      without={without}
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

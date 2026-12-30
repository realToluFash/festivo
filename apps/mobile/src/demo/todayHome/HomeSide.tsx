import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { GlyphName } from '../../components/Glyph.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { useSideFit } from '../../components/sideFit.tsx';
import { Text } from '../../components/Text.tsx';
import type { Tab } from '../../components/TodayCover.tsx';
import {
  SidebarColumn,
  SidebarFoot,
  SidebarHead,
  SidebarPlace,
  SidebarPlaces,
} from '../../components/TodaySidebar.tsx';
import { TodayShellProvider } from '../../components/todayShell.ts';
import { HEADING_TRACKING, ROOMS, rowPad } from '../../layout/sidebarSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { demoShell } from '../demoShell.ts';
import { Pressable } from '../pressedRow.tsx';
import { openSearch } from '../search/SearchHeader.tsx';
import { TopOrganisation } from '../TopBars.tsx';
import { EventMark } from './HomeParts.tsx';
import { BESIDE, type Opens } from './homePlaces.ts';
import { cardsOf, isLive } from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';
import type { Speech } from './todayHomeSpeech.ts';

const PLACES: readonly (readonly [Tab, GlyphName])[] = [
  ['Today', 'today'],
  ['Events', 'events'],
  ['Calendar', 'calendar'],
];

function SideEvent({
  event,
  size,
  live,
  opens,
}: {
  event: HomeEvent;
  size: number;
  live: boolean;
  opens: Opens;
}) {
  const { fontScale } = useWindowDimensions();
  const from = `${BESIDE}${event.id}`;

  return (
    <Pressable
      ref={opens.from(from)}
      onPress={() => opens.event(event, from)}
      style={({ pressed }) => [
        styles.event,
        { paddingVertical: Math.max(5, rowPad(fontScale)) },
        pressed && styles.pressed,
      ]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={event.name}
      testID={`demo.todayHome.side.${event.id}`}
    >
      <EventMark event={event} side={14} round={5} />
      <Text
        size={size}
        weight="medium"
        {...(fontScale <= 1 && { numberOfLines: 2 })}
        allowFontScaling={false}
        accessible={false}
        style={[styles.name, !live && styles.secondary]}
      >
        {event.name}
      </Text>
    </Pressable>
  );
}

function SideEvents({
  events,
  now,
  speech,
  opens,
}: {
  events: readonly HomeEvent[];
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const { fontScale } = useWindowDimensions();
  const heading = speech.t('todayScreen.yourEvents');
  const { size, measure } = useSideFit(
    heading.toLocaleUpperCase(),
    ROOMS.heading,
    fontScale,
    'semibold',
  );
  const shown = cardsOf(events, now);
  const names = useSideFit(
    shown.map(({ event }) => event.name).join(' '),
    ROOMS.event,
    fontScale,
    'medium',
    fontScale <= 1 ? 'lines' : 'label',
  );
  if (shown.length === 0) return <View style={styles.fills} />;

  return (
    <View style={styles.fills}>
      {measure}
      {names.measure}
      <Text
        size={size}
        weight="semibold"
        allowFontScaling={false}
        accessibilityRole="header"
        accessibilityLabel={heading}
        style={[styles.heading, styles.secondary]}
      >
        {heading.toLocaleUpperCase()}
      </Text>
      {shown.map(({ event }) => (
        <SideEvent
          key={event.id}
          event={event}
          size={names.size}
          live={isLive(event, now)}
          opens={opens}
        />
      ))}
    </View>
  );
}

/** The sidebar of an iPad on its side: the organisation, the places, then the reader's own events in their colours. */
export function HomeSide({
  events,
  now,
  speech,
  opens,
}: {
  events: readonly HomeEvent[];
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const { tell, onTab, looking, openSection } = useShell();
  const { t } = speech;
  const shell = useMemo(
    () => demoShell(tell, { search: () => openSearch(looking.role) }),
    [tell, looking.role],
  );

  return (
    <TodayShellProvider value={shell}>
      <SidebarColumn>
        <SidebarHead search>
          <View style={styles.organisation}>
            <TopOrganisation />
          </View>
        </SidebarHead>
        <SidebarPlaces>
          {PLACES.map(([tab, glyph]) => (
            <SidebarPlace
              key={tab}
              label={t(`todayScreen.tab.${glyph}`)}
              glyph={glyph}
              on={tab === 'Today'}
              onPress={() => onTab(tab)}
              testID={`tab-${tab.toLowerCase()}`}
            />
          ))}
        </SidebarPlaces>
        <SideEvents {...{ events, now, speech, opens }} />
        <SidebarFoot
          onTab={onTab}
          at="Today"
          person={looking}
          onPerson={() => openSection('account')}
        />
      </SidebarColumn>
    </TodayShellProvider>
  );
}

const styles = StyleSheet.create({
  fills: { flexGrow: 1 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  organisation: { alignItems: 'flex-start' },
  heading: {
    letterSpacing: HEADING_TRACKING,
    paddingHorizontal: tokens.spaceLg,
    paddingTop: tokens.spaceMd,
    paddingBottom: tokens.spaceHair,
  },
  event: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
  },
  name: { flex: 1, minWidth: 0 },
});

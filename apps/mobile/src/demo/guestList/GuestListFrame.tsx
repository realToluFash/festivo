import { type Href, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { EventBar, EventSidebar, MoreSheet, areaTrack } from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import { AREAS, type AreaKey, areaOf } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { BarWords, Dots, Mark, type StageGlyph } from '../overviewStages/StageMarks.tsx';
import { EVENTS_HREF } from '../overviewStages/overviewStagesRules.ts';
import { BOARD, JEWELS, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { useAssistantWord } from '../overviewStages/useAssistantWord.ts';
import { Landscape } from '../settings/Frame.tsx';
import type { Layout } from './guestListRules.ts';
import { WORDS, offlineWords } from './guestListWords.ts';

const FOOT_FADE = 112;

export function sideOf(layout: Layout): number {
  return layout === 'phone' ? tokens.spaceXxl : tokens.space5xl;
}

export function phoneFoot(bottomInset: number): number {
  return tabBarFoot(bottomInset) + PHONE_TAB_BAR + tokens.spaceXl;
}

function toEvents(): void {
  router.dismissTo(EVENTS_HREF as Href);
}

const EVENTS_BEHIND = {
  name: 'Events',
  short: 'Events',
  heard: 'Back to Events',
  screen: 'events',
  onPress: toEvents,
} as const;

export interface FrameProps {
  layout: Layout;
  shown: Shown;
  now: Date;
  offlineAsOf: string | null;
  /** The list behind a guest's page on a phone or an upright iPad: the bar's way back names it. */
  backToList: (() => void) | null;
  /** Add guest in the top bar of an iPad, for a member who may add. */
  onAdd: (() => void) | null;
  /** Add guest's shape in its place while the list is first read, on an iPad on its side. */
  addSunk: boolean;
  onRetry: () => void;
  onElse: (what: string) => void;
  children: ReactNode;
}

export function GuestListFrame({
  layout,
  shown,
  now,
  offlineAsOf,
  backToList,
  onAdd,
  addSunk,
  onRetry,
  onElse,
  children,
}: FrameProps) {
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const { worded, widthOf } = useAssistantWord();
  const phone = layout === 'phone';
  const side = sideOf(layout);
  const onArea = (area: AreaKey) => {
    if (area === 'guests') backToList?.();
    else onElse(AREA_WORDS[area]);
  };

  const page = (
    <View style={styles.page}>
      <View
        style={{
          paddingTop: layout === 'landscape' ? tokens.spaceSm : insets.top,
          paddingHorizontal: side,
        }}
      >
        <View style={styles.bar} onLayout={widthOf('bar')}>
          {layout === 'landscape' ? (
            <View />
          ) : (
            <Pressable
              onPress={backToList ?? toEvents}
              onLayout={widthOf('back')}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={backToList == null ? 'Back to Events' : 'Back to Guests'}
              testID="demo.guestList.back"
            >
              <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
              <BarWords size={15} weight="semibold">
                {backToList == null ? 'Events' : WORDS.title}
              </BarWords>
            </Pressable>
          )}
          <View style={styles.ends}>
            {addSunk && (
              <View
                style={styles.addSunk}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
            )}
            {!phone && onAdd != null && (
              <Pressable
                onPress={onAdd}
                style={({ pressed }) => [styles.add, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={WORDS.add}
                testID="demo.guestList.add"
              >
                <Glyph name="plus" size={18} ink={tokens.colorInkOnDark} weight={2.6} />
                <BarWords size={15} weight="semibold" ink={tokens.colorInkOnDark}>
                  {WORDS.add}
                </BarWords>
              </Pressable>
            )}
            <Pressable
              key={worded ? 'word' : 'mark'}
              onPress={() => onElse('Assistant')}
              onLayout={worded ? widthOf('word') : undefined}
              style={({ pressed }) => [
                worded ? styles.assistant : styles.round,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Assistant"
              testID="demo.guestList.assistant"
            >
              <Mark name="star" size={18} ink={tokens.colorInk} />
              {worded && (
                <BarWords size={14} weight="semibold">
                  Assistant
                </BarWords>
              )}
            </Pressable>
            <Pressable
              onPress={() => onElse('Page actions')}
              style={({ pressed }) => [styles.round, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Page actions"
              testID="demo.guestList.actions"
            >
              <Dots />
            </Pressable>
            <Pressable
              onPress={() => onElse('Notifications')}
              style={({ pressed }) => [styles.round, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              testID="demo.guestList.bell"
            >
              <Glyph name="bell" size={19} ink={tokens.colorInk} />
            </Pressable>
          </View>
        </View>
      </View>
      {layout === 'portrait' && <AreaStrip onArea={onArea} />}
      {offlineAsOf != null && <OfflineBand asOf={offlineAsOf} side={side} onRetry={onRetry} />}
      <View style={styles.grow}>{children}</View>
      {phone && (
        <>
          <View style={styles.fade} pointerEvents="none" />
          <EventBar
            bottom={tabBarFoot(insets.bottom)}
            at={AREA_WORDS.guests}
            badge={null}
            onTab={(area) => (area == null ? setMore(true) : onArea(area))}
          />
          <MoreSheet
            open={more}
            onClose={() => setMore(false)}
            area="guests"
            onArea={onArea}
            without={undefined}
          />
        </>
      )}
    </View>
  );

  if (layout !== 'landscape') return page;

  return (
    <Landscape
      column={null}
      sidebar={
        <EventSidebar
          event={shown}
          now={now}
          area="guests"
          onArea={onArea}
          badge={null}
          without={undefined}
          loading={false}
          behind={EVENTS_BEHIND}
        />
      }
    >
      {page}
    </Landscape>
  );
}

const STRIP_GLYPH: Partial<Record<AreaKey, StageGlyph>> = { seating: 'seat', messages: 'request' };

function AreaStrip({ onArea }: { onArea: (area: AreaKey) => void }) {
  return (
    <View style={styles.strip}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripRow}
        accessibilityRole="tablist"
      >
        {AREAS.map((area) => {
          const on = area === 'guests';
          const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;

          return (
            <Pressable
              key={area}
              onPress={() => onArea(areaOf(area) ?? 'guests')}
              style={[areaTrack.tab, on && styles.stripOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={AREA_WORDS[area]}
              testID={`demo.guestList.area.${area}`}
            >
              <Mark name={STRIP_GLYPH[area] ?? AREA_GLYPH[area]} size={18} ink={ink} />
              <BarWords size={15} weight="semibold" ink={ink}>
                {AREA_WORDS[area]}
              </BarWords>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function OfflineBand({ asOf, side, onRetry }: { asOf: string; side: number; onRetry: () => void }) {
  const words = offlineWords(asOf);

  useReadOut(words);

  return (
    <View style={[styles.bandRoom, { paddingHorizontal: side }]}>
      <View style={styles.band} testID="demo.guestList.offline">
        <Glyph name="wifiOff" size={16} ink={tokens.colorInkOnDark} weight={2.4} />
        <BarWords
          size={14}
          weight="semibold"
          ink={tokens.colorInkOnDark}
          figures
          accessible
          style={styles.grow}
        >
          {words}
        </BarWords>
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.bandTarget, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={WORDS.tryAgain}
          testID="demo.guestList.offline.retry"
        >
          <View style={styles.bandPill}>
            <BarWords size={14} weight="semibold" ink={JEWELS.topaz[0]}>
              {WORDS.tryAgain}
            </BarWords>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  pressed: { opacity: tokens.opacityPressed },
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  back: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  add: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: 18,
    borderRadius: 22,
    ...jewelFill('violet'),
  },
  addSunk: {
    width: 126,
    height: tokens.sizeHit,
    borderRadius: 22,
    backgroundColor: tokens.colorNeutralFill,
  },
  assistant: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  strip: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: tokens.space5xl,
    marginBottom: tokens.spaceSm,
    padding: tokens.spaceXxs,
    borderRadius: 26,
    backgroundColor: BOARD.colorTrackStrip,
    overflow: 'hidden',
  },
  stripRow: { alignItems: 'center', gap: tokens.spaceHair },
  stripOn: { backgroundColor: tokens.colorCard, boxShadow: BOARD.shadowChosen },
  bandRoom: { paddingBottom: tokens.spaceXs },
  band: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: tokens.spaceXs,
    borderRadius: 14,
    backgroundImage: BOARD.bandFill,
  },
  bandTarget: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  bandPill: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: tokens.spacePillEnd,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorCard,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: FOOT_FADE,
    backgroundImage: BOARD.footFade,
  },
});

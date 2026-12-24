import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { type Anchor, anchorUnder } from '../../components/Summary.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  EventBar,
  EventSidebar,
  MoreSheet,
  areaTrack,
  backToEvents,
} from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import { AREAS, type AreaKey, areaOf } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { ActionsMenu } from '../pagePattern/PagePatternParts.tsx';
import { Landscape } from '../settings/Frame.tsx';
import type { Open } from './StageCards.tsx';
import { BarWords, Dots, Mark, type StageGlyph } from './StageMarks.tsx';
import type { StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';

const LINE_SHOWS_AFTER = 96;
const END_SETTLES_MS = 400;

export interface StageFrameProps {
  event: StageSample;
  shown: Shown;
  now: Date;
  atEnd: boolean;
  loading: boolean;
  /** Whether the cover is on the page, so that its line can take its place once it has gone up. */
  covered: boolean;
  onRetry: () => void;
  open: Open;
  toast: ReactNode;
  children: ReactNode;
}

export function StageFrame({
  event,
  shown,
  now,
  atEnd,
  loading,
  covered,
  onRetry,
  open,
  toast,
  children,
}: StageFrameProps) {
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const [more, setMore] = useState(false);
  const [past, setPast] = useState(false);
  const phone = layout === 'phone';
  const side = phone ? tokens.spaceXxl : tokens.space5xl;
  const foot = tabBarFoot(insets.bottom);

  useEffect(() => {
    if (!atEnd) return undefined;
    const later = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: false }),
      END_SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [atEnd]);

  const onArea = (area: AreaKey) => {
    if (area === 'overview') scroll.current?.scrollTo({ y: 0, animated: true });
    else open(area);
  };

  const page = (
    <View style={styles.page}>
      <View
        style={{
          paddingTop: layout === 'landscape' ? tokens.spaceSm : insets.top,
          paddingHorizontal: side,
        }}
      >
        <TopBar back={layout !== 'landscape'} open={open} />
      </View>
      {layout === 'portrait' && <AreaStrip onArea={onArea} />}
      {event.offlineAsOf != null && (
        <OfflineBand asOf={event.offlineAsOf} side={side} onRetry={onRetry} />
      )}
      <View style={styles.grow}>
        <ScrollView
          ref={scroll}
          style={styles.grow}
          contentContainerStyle={{
            paddingTop: tokens.spaceSm,
            paddingHorizontal: side,
            paddingBottom: phone ? foot + PHONE_TAB_BAR + tokens.sizeHit : tokens.space6xl,
          }}
          onScroll={({ nativeEvent }) => setPast(nativeEvent.contentOffset.y > LINE_SHOWS_AFTER)}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          testID="demo.overviewStages.page"
        >
          {children}
        </ScrollView>
        {phone && covered && past && <CoverLine event={event} />}
      </View>
      {phone && (
        <>
          <View style={styles.fade} pointerEvents="none" />
          <EventBar
            bottom={foot}
            at={AREA_WORDS.overview}
            badge={null}
            onTab={(area) => (area == null ? setMore(true) : onArea(area))}
          />
          <MoreSheet
            open={more}
            onClose={() => setMore(false)}
            area="overview"
            onArea={onArea}
            without={undefined}
          />
        </>
      )}
      {toast}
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
          area="overview"
          onArea={onArea}
          badge={null}
          without={undefined}
          loading={loading}
          behind={undefined}
        />
      }
    >
      {page}
    </Landscape>
  );
}

function TopBar({ back, open }: { back: boolean; open: Open }) {
  const actions = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);

  return (
    <View style={styles.bar}>
      {back ? (
        <Pressable
          onPress={backToEvents}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Back to Events"
          testID="demo.overviewStages.back"
        >
          <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
          <BarWords size={15} weight="semibold">
            Events
          </BarWords>
        </Pressable>
      ) : (
        <View />
      )}
      <View style={styles.ends}>
        <Pressable
          onPress={() => open('assistant')}
          style={({ pressed }) => [styles.assistant, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Assistant"
          testID="demo.overviewStages.assistant"
        >
          <Mark name="star" size={18} ink={tokens.colorInk} />
          <BarWords size={14} weight="semibold">
            Assistant
          </BarWords>
        </Pressable>
        <RoundButton
          label="Page actions"
          expanded={at != null}
          onPress={() => anchorUnder(actions, setAt)}
          ref={actions}
          testID="demo.overviewStages.actions"
        >
          <Dots />
        </RoundButton>
        <RoundButton
          label="Notifications"
          onPress={() => open('bell')}
          testID="demo.overviewStages.bell"
        >
          <Glyph name="bell" size={19} ink={tokens.colorInk} />
        </RoundButton>
      </View>
      <ActionsMenu
        at={at}
        opener={actions}
        onClose={() => setAt(null)}
        items={[
          {
            glyph: 'edit',
            label: 'Edit',
            onPress: () => open('edit'),
            testID: 'demo.overviewStages.menu.edit',
          },
          {
            glyph: 'link',
            label: 'Share',
            onPress: () => open('share'),
            testID: 'demo.overviewStages.menu.share',
          },
          {
            glyph: 'copy',
            label: 'Duplicate',
            onPress: () => open('duplicate'),
            testID: 'demo.overviewStages.menu.duplicate',
          },
        ]}
      />
    </View>
  );
}

function RoundButton({
  label,
  expanded,
  onPress,
  ref,
  testID,
  children,
}: {
  label: string;
  expanded?: boolean;
  onPress: () => void;
  ref?: RefObject<ViewInstance | null>;
  testID: string;
  children: ReactNode;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      hitSlop={tokens.spaceXxs}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded == null ? {} : { expanded }}
      testID={testID}
    >
      {children}
    </Pressable>
  );
}

const STRIP_GLYPH: Partial<Record<AreaKey, StageGlyph>> = { seating: 'seat', messages: 'request' };

function AreaStrip({ onArea }: { onArea: (area: AreaKey) => void }) {
  const strip = useRef<ScrollViewInstance>(null);

  return (
    <View style={styles.strip}>
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripRow}
        accessibilityRole="tablist"
      >
        {AREAS.map((area) => {
          const on = area === 'overview';
          const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;
          const glyph: StageGlyph = STRIP_GLYPH[area] ?? AREA_GLYPH[area];

          return (
            <Pressable
              key={area}
              onPress={() => onArea(areaOf(area) ?? 'overview')}
              style={[areaTrack.tab, on && styles.stripOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={AREA_WORDS[area]}
              testID={`demo.overviewStages.area.${area}`}
            >
              <Mark name={glyph} size={18} ink={ink} />
              <BarWords size={15} weight="semibold" ink={ink}>
                {AREA_WORDS[area]}
              </BarWords>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        onPress={() => strip.current?.scrollToEnd({ animated: true })}
        style={({ pressed }) => [styles.round, styles.stripNext, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="More areas"
        testID="demo.overviewStages.area.next"
      >
        <Glyph name="chevron" size={18} ink={tokens.colorInk} weight={2} />
      </Pressable>
    </View>
  );
}

function CoverLine({ event }: { event: StageSample }) {
  const words = event.pills.slice(0, event.stage === 'day' ? 1 : 2).map((pill) => pill.word);

  return (
    <View style={styles.line} testID="demo.overviewStages.line">
      <View style={styles.lineMark} />
      <BarWords size={15} weight="bold" style={styles.lineName}>
        {event.name}
      </BarWords>
      <BarWords size={13} weight="medium" ink={tokens.colorInkSecondary} style={styles.lineWords}>
        {words.join(' · ')}
      </BarWords>
    </View>
  );
}

function OfflineBand({ asOf, side, onRetry }: { asOf: string; side: number; onRetry: () => void }) {
  const words = `Offline · as of ${asOf}`;

  useReadOut(words);

  return (
    <View
      style={[styles.band, { paddingLeft: side, paddingRight: side - tokens.spaceXs }]}
      testID="demo.overviewStages.offline"
    >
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
        accessibilityLabel="Try again"
        testID="demo.overviewStages.offline.retry"
      >
        <View style={styles.bandPill}>
          <BarWords size={14} weight="semibold" ink={tokens.colorInkOnDark}>
            Try again
          </BarWords>
        </View>
      </Pressable>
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
  stripNext: { borderWidth: 1, borderColor: tokens.colorBorder },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: BOARD.colorPage,
  },
  lineMark: {
    width: 24,
    height: 24,
    borderRadius: tokens.radiusSmall,
    backgroundColor: tokens.coverParty,
    backgroundImage: BOARD.coverMark,
  },
  lineName: { flex: 1, minWidth: 0 },
  lineWords: { flexShrink: 0 },
  band: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
    backgroundImage: BOARD.bandFill,
  },
  bandTarget: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  bandPill: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    backgroundColor: BOARD.colorBandPill,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 112,
    backgroundImage: BOARD.footFade,
  },
});

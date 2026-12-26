import { type Href, router, useFocusEffect } from 'expo-router';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { type Anchor, anchorUnder } from '../../components/Summary.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { PageTitleDrawn, useTitleCap } from '../../components/Title.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { EventBar, EventSidebar, MoreSheet, areaTrack } from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import { AREAS, type AreaKey, areaOf } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { ActionsMenu } from '../pagePattern/PagePatternParts.tsx';
import { Landscape } from '../settings/Frame.tsx';
import type { Open } from './StageCards.tsx';
import {
  BarWords,
  Dots,
  MainAction,
  Mark,
  type StageGlyph,
  Words,
  useMarkSize,
  useTextScale,
} from './StageMarks.tsx';
import {
  NAME_AS_TITLE,
  NO_ROOM_KEPT,
  capUnderName,
  assistantKeepsWord,
  entryScroll,
  pinnedGrowth,
  roomKept,
} from './overviewStagesFit.ts';
import {
  EVENTS_HREF,
  LARGER_TEXT,
  type PageAction,
  type Reader,
  pageActions,
} from './overviewStagesRules.ts';
import type { StageSample } from './overviewStagesSample.ts';
import { BOARD, JEWELS } from './overviewStagesTokens.ts';

const LINE_SHOWS_AFTER = 96;
const END_SETTLES_MS = 400;
const FOOT_FADE = 112;

function edges(node: ViewInstance): Promise<{ top: number; bottom: number }> {
  return new Promise((done) =>
    node.measureInWindow((_x, top, _width, tall) => done({ top, bottom: top + tall })),
  );
}
/** The page shows through for this far above the dark bar and no further, and its last card can be scrolled this far clear of it. */
export const BAR_FADE = 6;
const BAR_CLEAR = 16;

/** The area a reader cannot read is left out of the sidebar, the bar of areas and More. */
function hiddenArea(reader: Reader): AreaKey | undefined {
  if (!reader.budget) return 'budget';

  return reader.seating ? undefined : 'seating';
}

export interface StageFrameProps {
  event: StageSample;
  shown: Shown;
  now: Date;
  atEnd: boolean;
  loading: boolean;
  /** How many times the page has been loaded again: each gives back the room kept for a message. */
  loads: number;
  /** Whether the cover is on the page, so that its line can take its place once it has gone up. */
  covered: boolean;
  onRetry: () => void;
  open: Open;
  /** The dark bar, and how far up from the page's foot its top stands: the page ends above it. */
  bar: ReactNode;
  barTop: number | null;
  /** Counts the times the page has become another stage's: each shows it from its top. */
  fromTop: number;
  children: ReactNode;
}

export function StageFrame({
  event,
  shown,
  now,
  atEnd,
  loading,
  loads,
  covered,
  onRetry,
  open,
  bar,
  barTop,
  fromTop,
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
  const without = hiddenArea(event.reader);
  const reach = barTop == null ? null : barTop + BAR_FADE;
  const room = phone ? foot + PHONE_TAB_BAR + tokens.sizeHit : tokens.space6xl;
  const asked = reach == null ? room : Math.max(room, reach + BAR_CLEAR);
  const [kept, setKept] = useState({ loads, room: asked });
  const held = roomKept(kept.loads === loads ? kept.room : NO_ROOM_KEPT, asked);
  const { fontScale } = useWindowDimensions();
  const main = useRef<ViewInstance | null>(null);
  const heading = useRef<ViewInstance | null>(null);
  const fade = useRef<ViewInstance | null>(null);
  const under = useRef<ViewInstance | null>(null);
  const sized = useRef(false);
  const placed = useRef(atEnd);
  const line = useLine();
  const title = useTitleCap(`overviewStages|${event.name}`, NAME_AS_TITLE);
  const cap = capUnderName(fontScale, title.cap);

  if (kept.loads !== loads || kept.room !== held) setKept({ loads, room: held });

  useFocusEffect(useCallback(() => () => setKept((was) => ({ ...was, room: NO_ROOM_KEPT })), []));

  useEffect(() => {
    if (!atEnd) return undefined;
    const later = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: false }),
      END_SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [atEnd]);

  useEffect(() => {
    if (fromTop > 0) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [fromTop]);

  const place = () => {
    const [action, page, foot, top] = [main.current, scroll.current, fade.current, under.current];
    if (!phone || placed.current || !sized.current) return;
    // A measure answers inside the button's own ref, before the scroll view has one: placing then would count as done with nothing scrolled.
    if (action == null || page == null || foot == null || top == null) return;
    void Promise.all([action, heading.current ?? action, foot, top].map(edges)).then(
      ([button, head, footFade, room]) => {
        if (placed.current || button == null || button.bottom === button.top) return;
        if (head == null || footFade == null || room == null) return;
        placed.current = true;
        const y = entryScroll({
          bottom: button.bottom,
          heading: head.top,
          fade: footFade.top,
          ceiling: room.top,
          line: covered ? { after: LINE_SHOWS_AFTER, tall: line.tall } : null,
        });
        if (y > 0) page.scrollTo({ y, animated: false });
      },
    );
  };
  const onMain = {
    action: (node: ViewInstance | null) => {
      main.current = node;
      if (node != null) place();
    },
    heading: (node: ViewInstance | null) => {
      heading.current = node;
    },
  };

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
        <TopBar back={layout !== 'landscape'} reader={event.reader} open={open} />
      </View>
      {layout === 'portrait' && <AreaStrip without={without} onArea={onArea} />}
      {event.offlineAsOf != null && (
        <OfflineBand asOf={event.offlineAsOf} side={side} onRetry={onRetry} />
      )}
      <PageTitleDrawn.Provider value={title.onDrawn}>
        <TitleCap.Provider value={cap}>
          <View ref={under} collapsable={false} style={styles.grow}>
            <ScrollView
              ref={scroll}
              style={styles.grow}
              contentContainerStyle={{
                paddingTop: tokens.spaceSm,
                paddingHorizontal: side,
                paddingBottom: held,
              }}
              onScroll={({ nativeEvent }) =>
                setPast(nativeEvent.contentOffset.y > LINE_SHOWS_AFTER)
              }
              onScrollBeginDrag={() => setKept({ loads, room: NO_ROOM_KEPT })}
              onTouchStart={() => {
                placed.current = true;
              }}
              onContentSizeChange={() => {
                sized.current = true;
                place();
              }}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              testID="demo.overviewStages.page"
            >
              <MainAction.Provider value={onMain}>{children}</MainAction.Provider>
            </ScrollView>
            {phone && covered && past && <CoverLine event={event} />}
          </View>
        </TitleCap.Provider>
      </PageTitleDrawn.Provider>
      {reach != null ? (
        <View
          ref={fade}
          collapsable={false}
          style={[styles.fade, styles.fadeUnderBar, { height: reach }]}
          testID="demo.overviewStages.underBar"
        />
      ) : (
        phone && <View ref={fade} collapsable={false} style={styles.fade} pointerEvents="none" />
      )}
      {phone && (
        <>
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
            without={without}
          />
        </>
      )}
      <TitleCap.Provider value={cap}>{bar}</TitleCap.Provider>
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
          without={without}
          loading={loading}
          behind={EVENTS_BEHIND}
        />
      }
    >
      {page}
    </Landscape>
  );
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

const PAGE_ACTION: Record<PageAction, { glyph: GlyphName; label: string }> = {
  edit: { glyph: 'edit', label: 'Edit' },
  share: { glyph: 'link', label: 'Share' },
  duplicate: { glyph: 'copy', label: 'Duplicate' },
};

function TopBar({ back, reader, open }: { back: boolean; reader: Reader; open: Open }) {
  const actions = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  const { fontScale } = useWindowDimensions();
  const [room, setRoom] = useState({ bar: 0, back: 0, word: 0, scale: fontScale });
  const measured = room.scale === fontScale && room.bar > 0 && room.word > 0;
  const worded =
    !measured || assistantKeepsWord({ ...room, round: tokens.sizeHit, gap: tokens.spaceSm });
  const widthOf =
    (part: 'bar' | 'back' | 'word') =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { width } = nativeEvent.layout;
      setRoom((last) =>
        last.scale === fontScale && last[part] === width
          ? last
          : {
              ...(last.scale === fontScale ? last : { bar: 0, back: 0, word: 0 }),
              scale: fontScale,
              [part]: width,
            },
      );
    };

  return (
    <View style={styles.bar} onLayout={widthOf('bar')}>
      {back ? (
        <Pressable
          onPress={toEvents}
          onLayout={widthOf('back')}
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
        {worded ? (
          <Pressable
            onPress={() => open('assistant')}
            onLayout={widthOf('word')}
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
        ) : (
          <RoundButton
            label="Assistant"
            onPress={() => open('assistant')}
            testID="demo.overviewStages.assistant"
          >
            <Mark name="star" size={18} ink={tokens.colorInk} />
          </RoundButton>
        )}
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
        items={pageActions(reader).map((action) => ({
          ...PAGE_ACTION[action],
          onPress: () => open(action),
          testID: `demo.overviewStages.menu.${action}`,
        }))}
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

/** The app's bar of areas on an upright iPad: one strip that scrolls, with no arrow. */
function AreaStrip({
  without,
  onArea,
}: {
  without: AreaKey | undefined;
  onArea: (area: AreaKey) => void;
}) {
  return (
    <View style={styles.strip}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripRow}
        accessibilityRole="tablist"
      >
        {AREAS.filter((area) => area !== without).map((area) => {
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
    </View>
  );
}

function useLine(): { most: number; tall: number } {
  const most = pinnedGrowth(useTextScale(), LARGER_TEXT);
  const grown = useMarkSize(tokens.sizeHit);

  return { most, tall: most === 1 ? tokens.sizeHit : grown };
}

function CoverLine({ event }: { event: StageSample }) {
  const words = event.pills.slice(0, event.stage === 'day' ? 1 : 2).map((pill) => pill.word);

  const { most, tall: height } = useLine();
  const tile = useMarkSize(24);
  const mark = most === 1 ? 24 : tile;

  return (
    <View
      style={[styles.line, { height }]}
      accessible
      accessibilityLabel={[event.name, ...words].join(', ')}
      testID="demo.overviewStages.line"
    >
      <View style={[styles.lineMark, { width: mark, height: mark }]} />
      <Words
        size={15}
        weight="bold"
        numberOfLines={1}
        maxFontSizeMultiplier={most}
        style={styles.lineName}
      >
        {event.name}
      </Words>
      <Words
        size={13}
        weight="medium"
        ink={tokens.colorInkSecondary}
        numberOfLines={1}
        maxFontSizeMultiplier={most}
        style={styles.lineWords}
      >
        {words.join(' · ')}
      </Words>
    </View>
  );
}

function OfflineBand({ asOf, side, onRetry }: { asOf: string; side: number; onRetry: () => void }) {
  const words = `Offline · as of ${asOf}`;

  useReadOut(words);

  return (
    <View style={[styles.band, { paddingHorizontal: side }]} testID="demo.overviewStages.offline">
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
          <BarWords size={14} weight="semibold" ink={JEWELS.topaz[0]}>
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
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: BOARD.colorPage,
  },
  lineMark: {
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
  fadeUnderBar: { backgroundImage: BOARD.barFade },
});

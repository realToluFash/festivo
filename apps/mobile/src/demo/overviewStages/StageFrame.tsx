import { useFocusEffect } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { type Anchor, anchorUnder } from '../../components/Summary.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { PageTitleDrawn, useTitleCap } from '../../components/Title.tsx';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { EventBar, EventSidebar, MoreSheet, useFrameWord } from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import {
  BandFirst,
  BandOver,
  useBandFitted,
  useBandOver,
  useKeptAsBandGoes,
} from '../BandPlace.tsx';
import { OfflineBandBox } from '../OfflineBandBox.tsx';
import type { MenuGlyph } from '../pagePattern/MenuMark.tsx';
import { ActionsMenu } from '../pagePattern/PagePatternParts.tsx';
import { FootScroll, PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { readAt } from '../guestList/guestListRules.ts';
import { AreaStrip } from './AreaStrip.tsx';
import type { Open } from './StageCards.tsx';
import { StageLine } from './StageLine.tsx';
import { BarWords, Dots, MainAction, Mark, useTextScale } from './StageMarks.tsx';
import {
  NAME_AS_TITLE,
  NO_ROOM_KEPT,
  PAGE_TOP,
  capUnderName,
  entryScroll,
  rowScroll,
  lineIsHeld,
  nameLeaves,
  roomKept,
} from './overviewStagesFit.ts';
import { type PageAction, type Reader, pageActions } from './overviewStagesRules.ts';
import { RootBack } from './RootBack.tsx';
import { useBehind } from './useBehind.ts';
import { type StageBell, useStageBell } from './useStageBell.tsx';
import type { StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';
import { placeKept } from './placeKept.ts';
import { useAssistantWord } from './useAssistantWord.ts';

const END_SETTLES_MS = 400;
const FOOT_FADE = 112;
const UNDER_BAR = 'demo.overviewStages.underBar';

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
  /** Messages in the bar. A row's waiting messages are in conversations that are not drawn, so the row stays explained. */
  onMessages: () => void;
  /** The dark bar, and how far up from the page's foot its top stands: the page ends above it. */
  bar: ReactNode;
  barTop: number | null;
  /** Counts the times the page has become another stage's: each shows it from its top, or as far down as Send invitations needs to be in view. */
  fromTop: number;
  /** Needed to go live: a draft that turns out unable to go live is shown from there, with its way on. */
  neededRef: RefObject<ViewInstance | null>;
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
  onMessages,
  bar,
  barTop,
  fromTop,
  neededRef,
  children,
}: StageFrameProps) {
  const { layout } = useShell();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const [more, setMore] = useState(false);
  const [past, setPast] = useState(false);
  const phone = layout === 'phone';
  const landscape = layout === 'landscape';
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
  const invite = useRef<ViewInstance | null>(null);
  const fade = useRef<ViewInstance | null>(null);
  const under = useRef<ViewInstance | null>(null);
  const first = useRef<ViewInstance | null>(null);
  const line = useRef<ViewInstance | null>(null);
  const sized = useRef(false);
  const placed = useRef(atEnd || fromTop > 0);
  const brought = useRef(true);
  const at = useRef(0);
  const [spot] = useState(placeKept);
  const behind = useBehind();
  const word = useFrameWord();
  const { bellRef, onBell, place: bellPlace, covered: bellOver } = useStageBell(event.event.id);
  const [tall, setTall] = useState<{ line: number | null; page: number }>({ line: null, page: 0 });
  const leaves = nameLeaves(useTextScale());
  const named = phone && covered;
  const pinned = tall.line != null && lineIsHeld(tall.line, tall.page - (reach ?? FOOT_FADE));
  const title = useTitleCap(`overviewStages|${event.name}`, NAME_AS_TITLE);
  const cap = capUnderName(fontScale, title.cap);
  const asOf = event.offlineAsOf;
  const band = useBandOver(
    asOf == null ? null : <OfflineBand asOf={asOf} side={side} onRetry={onRetry} />,
    { foot: phone ? FOOT_FADE : 0 },
  );
  const goesPast = () => setPast(at.current > leaves.after + band.tall);

  if (kept.loads !== loads || kept.room !== held) setKept({ loads, room: held });

  useFocusEffect(useCallback(() => () => setKept((was) => ({ ...was, room: NO_ROOM_KEPT })), []));

  useReadOut(asOf == null ? null : offlineWords(asOf));
  useKeptAsBandGoes(band, at, (y) => scroll.current?.scrollTo({ y, animated: false }));
  useEffect(() => spot.moves((y) => scroll.current?.scrollTo({ y, animated: false })), [spot]);
  useEffect(() => {
    if (!atEnd) return undefined;
    const later = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: false }),
      END_SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [atEnd]);

  /** How far down the page comes to show `row` with `head` still in view, every edge read by one measure as it stands with the page at its top, wherever that is now. */
  const downTo = async (row: ViewInstance, head: ViewInstance, scrollFor = entryScroll) => {
    const [top, start, foot, name] = [under.current, first.current, fade.current, line.current];
    if (scroll.current == null || top == null || start == null) return null;
    if ((phone && foot == null) || (named && name == null)) return null;
    const [page, content, footFade, shown, button, card] = await Promise.all([
      edges(top),
      edges(start),
      foot == null ? null : edges(foot),
      edges(name ?? top),
      edges(row),
      edges(head),
    ]);
    if (button.bottom === button.top) return null;
    const up = page.top + PAGE_TOP - content.top;
    const ends = footFade?.top ?? page.bottom;

    return scrollFor({
      bottom: button.bottom + up,
      heading: card.top + up,
      fade: ends,
      ceiling: page.top,
      line:
        named && lineIsHeld(shown.bottom, ends)
          ? { ...leaves, tall: shown.bottom - shown.top }
          : null,
    });
  };
  const place = () => {
    const action = main.current;
    if (!phone || placed.current || !sized.current || action == null) return;
    void downTo(action, heading.current ?? action).then((y) => {
      if (placed.current || y == null) return;
      placed.current = true;
      if (y > 0) scroll.current?.scrollTo({ y, animated: false });
    });
  };
  const bring = () => {
    const label = neededRef.current;
    const row = label == null ? invite.current : (main.current ?? label);
    if (brought.current || row == null || (label == null && !phone)) return;
    void downTo(row, label ?? row, rowScroll).then((y) => {
      if (brought.current || y == null) return;
      brought.current = true;
      if (y > 0) scroll.current?.scrollTo({ y, animated: false });
    });
  };
  const reveal = useRef(bring);
  useLayoutEffect(() => {
    reveal.current = bring;
  });
  useLayoutEffect(() => {
    if (fromTop === 0) return;
    brought.current = false;
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (neededRef.current != null) reveal.current();
  }, [fromTop, neededRef]);
  const onMain = {
    action: (node: ViewInstance | null) => {
      main.current = node;
      if (node != null) place();
    },
    heading: (node: ViewInstance | null) => {
      heading.current = node;
    },
    invite: (node: ViewInstance | null) => {
      invite.current = node;
    },
    needed: (node: ViewInstance | null) => {
      neededRef.current = node;
    },
  };

  const onArea = (area: AreaKey) => {
    if (area === 'overview') scroll.current?.scrollTo({ y: 0, animated: true });
    else if (area === 'messages') onMessages();
    else open(area);
  };

  const drawn = (
    <View style={styles.page}>
      <View
        style={{
          paddingTop: phone ? insets.top : landscape ? tokens.spaceSm : 0,
          paddingHorizontal: side,
        }}
      >
        <TopBar
          back={!landscape}
          reader={event.reader}
          open={open}
          bellRef={bellRef}
          onBell={onBell}
        />
      </View>
      {layout === 'portrait' && (
        <AreaStrip
          chosen="overview"
          without={without}
          word={word}
          onArea={onArea}
          testID="demo.overviewStages.area"
        />
      )}
      <BandOver over={band}>
        <PageTitleDrawn.Provider value={title.onDrawn}>
          <TitleCap.Provider value={cap}>
            <View
              ref={under}
              collapsable={false}
              style={styles.grow}
              onLayout={({ nativeEvent }) =>
                setTall((was) => ({ ...was, page: nativeEvent.layout.height }))
              }
              testID="demo.overviewStages.under"
            >
              <FootScroll
                ref={scroll}
                foot={held}
                covered={() => (named && pinned ? (tall.line ?? 0) : 0)}
                style={styles.grow}
                contentContainerStyle={{ paddingTop: PAGE_TOP, paddingHorizontal: side }}
                onScroll={({ nativeEvent }) => {
                  spot.scrolled(nativeEvent.contentOffset.y, nativeEvent.layoutMeasurement.width);
                  at.current = nativeEvent.contentOffset.y;
                  goesPast();
                }}
                onLayout={({ nativeEvent }) =>
                  spot.laidOut(nativeEvent.layout.width, nativeEvent.layout.height)
                }
                onScrollBeginDrag={() => setKept({ loads, room: NO_ROOM_KEPT })}
                onTouchStart={() => {
                  spot.touched();
                  placed.current = true;
                  brought.current = true;
                }}
                onContentSizeChange={(width, tall) => {
                  spot.grew(width, tall);
                  sized.current = true;
                  goesPast();
                  place();
                  bring();
                }}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                testID="demo.overviewStages.page"
              >
                <View ref={first} collapsable={false} testID="demo.overviewStages.first">
                  <BandFirst band={band} above={PAGE_TOP} side={side} />
                  <MainAction.Provider value={onMain}>{children}</MainAction.Provider>
                </View>
              </FootScroll>
              {named && (
                <StageLine
                  ref={line}
                  event={event}
                  seen={past && pinned}
                  onTall={(height) => setTall((was) => ({ ...was, line: height }))}
                />
              )}
            </View>
          </TitleCap.Provider>
        </PageTitleDrawn.Provider>
      </BandOver>
      {reach != null && !phone && (
        <View
          ref={fade}
          collapsable={false}
          style={[styles.fadeUnderBar, { height: reach }]}
          testID={UNDER_BAR}
        />
      )}
      {phone && <TabFade {...(reach == null ? {} : { image: BOARD.barFade, testID: UNDER_BAR })} />}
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
      {bellPlace}
    </View>
  );
  const page = (
    <PhoneFoot tall={phone ? (reach ?? FOOT_FADE) : null} fade={fade}>
      {drawn}
    </PhoneFoot>
  );

  const rootBack = <RootBack onBack={bellOver ?? behind.onPress} />;

  if (phone)
    return (
      <>
        {page}
        {rootBack}
      </>
    );

  return (
    <>
      <Landscape
        column={null}
        uprightTop={
          landscape ? undefined : <View style={[styles.statusRoom, { height: insets.top }]} />
        }
        sidebar={
          <EventSidebar
            event={shown}
            now={now}
            area="overview"
            onArea={onArea}
            badge={null}
            without={without}
            loading={loading}
            behind={behind}
          />
        }
      >
        {page}
      </Landscape>
      {rootBack}
    </>
  );
}

const PAGE_ACTION: Record<PageAction, { glyph: MenuGlyph; label: string }> = {
  edit: { glyph: 'edit', label: 'Edit' },
  share: { glyph: 'share', label: 'Share' },
  duplicate: { glyph: 'copy', label: 'Duplicate' },
};

function TopBar({
  back,
  reader,
  open,
  bellRef,
  onBell,
}: {
  back: boolean;
  reader: Reader;
  open: Open;
} & Pick<StageBell, 'bellRef' | 'onBell'>) {
  const actions = useRef<ViewInstance>(null);
  const word = useFrameWord();
  const [at, setAt] = useState<Anchor | null>(null);
  const { worded, widthOf } = useAssistantWord();
  const behind = useBehind();

  return (
    <View style={styles.bar} onLayout={widthOf('bar')}>
      {back ? (
        <Pressable
          onPress={behind.onPress}
          onLayout={widthOf('back')}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={behind.heard}
          testID="demo.overviewStages.back"
        >
          <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
          <BarWords size={15} weight="semibold">
            {behind.name}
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
            accessibilityLabel={word('assistant')}
            testID="demo.overviewStages.assistant"
          >
            <Mark name="star" size={18} ink={tokens.colorInk} />
            <BarWords size={14} weight="semibold">
              {word('assistant')}
            </BarWords>
          </Pressable>
        ) : (
          <RoundButton
            label={word('assistant')}
            onPress={() => open('assistant')}
            testID="demo.overviewStages.assistant"
          >
            <Mark name="star" size={18} ink={tokens.colorInk} />
          </RoundButton>
        )}
        <RoundButton
          label={word('actions')}
          expanded={at != null}
          onPress={() => anchorUnder(actions, setAt)}
          ref={actions}
          testID="demo.overviewStages.actions"
        >
          <Dots />
        </RoundButton>
        <RoundButton
          label={word('notifications')}
          onPress={onBell}
          ref={bellRef}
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

const offlineWords = (asOf: string) => `Offline · as of ${readAt(asOf)}`;

function OfflineBand({ asOf, side, onRetry }: { asOf: string; side: number; onRetry: () => void }) {
  return (
    <OfflineBandBox
      words={offlineWords(asOf)}
      retry="Try again"
      start={side}
      end={side}
      pillPadding={tokens.spaceLg}
      least={48}
      style={styles.band}
      onFitted={useBandFitted()}
      onRetry={onRetry}
      testID="demo.overviewStages.offline"
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  statusRoom: { backgroundColor: BOARD.colorPage },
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
  band: { backgroundImage: BOARD.bandFill },
  fadeUnderBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: BOARD.barFade,
  },
});

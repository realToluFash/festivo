import { type Href, router } from 'expo-router';
import {
  type ReactNode,
  type Ref,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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

import { Sheet } from '../../components/Sheet.tsx';
import { Text, TitleCap } from '../../components/Text.tsx';
import { MeasuredWords, PageTitleDrawn, Title, useTitleCap } from '../../components/Title.tsx';
import { PAGE_TITLE } from '../../components/topTitle.ts';
import { tokens } from '../../theme/tokens.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { PHONE_TAB_BAR, TabBarFade } from '../../components/TodayCover.tsx';
import { sideInsets, sidePadding, tabBarFit } from '../../components/bodyEdges.ts';
import { frameTitleSize, wordsIn } from '../../layout/textSize.ts';
import { BADGE_FIGURE } from '../../layout/tabLabel.ts';
import { eventBarLabelSize, eventBarStart } from './eventBarSize.ts';
import { statusFits } from '../../layout/titleFit.ts';
import { AssistantRows, assistantGoesUnder, widthOf } from '../../components/AssistantRows.tsx';
import {
  SidebarBack,
  SidebarEventCard,
  SidebarFoot,
  SidebarHead,
  SidebarPlace,
  SidebarPlaces,
} from '../../components/TodaySidebar.tsx';
import { TodayShellProvider } from '../../components/todayShell.ts';
import { AREA_GLYPH } from '../../components/areaGlyph.ts';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { stripRest } from '../../components/stripRest.ts';
import { demoShell } from '../demoShell.ts';
import { useTouchesGoOn } from '../phoneFoot.tsx';
import { useStepsAsideForKeys } from '../underKeys.ts';
import { Bell, Landscape } from '../settings/Frame.tsx';
import { PinHost, PinProvider, Pinned, useHoldsRow, usePinStore } from './PanePin.tsx';
import { EventThumb } from '../../components/EventThumb.tsx';
import { type Shown, rowLine } from './EventsModel.ts';
import { AREAS, type AreaKey, MORE_AREAS, PHONE_TABS } from './EventsSample.ts';
import { AREA_WORDS, COMING, W } from './EventsWords.ts';
import { openedFrom } from '../openedFrom.ts';
import { RootBack } from '../overviewStages/RootBack.tsx';
import { FrameLanguage } from './frameLanguage.ts';
import { SecondaryButton } from '../../components/Buttons.tsx';
import { RUN_EVENT, RW as RUN_WORDS } from '../runView/runViewModel.ts';
import { NW, nightWayIn } from '../night/nightModel.ts';
import { useShell } from '../../components/settingsShell.ts';
import { PhoneAreaTitle } from '../../components/PhoneAreaTitle.tsx';
import { Back, NameOrBack } from '../../components/SettingsParts.tsx';
import { PageToast, Row, RowList } from '../../components/Summary.tsx';
import { ActionToast } from './ActionToast.tsx';
import { AssistantButton, UnavailableLine } from '../assistant/AssistantParts.tsx';
import { AssistantPanel, AssistantSheet } from '../assistant/AssistantFrame.tsx';
import { useAssistant } from '../assistant/AssistantState.tsx';
import { RunBar } from '../assistant/RunningOrder.tsx';
import { useSeatAssist } from '../assistant/SeatProposal.tsx';
import { SP, SP_FR } from '../assistant/seatProposal.ts';
import { type FrameIn, formOf } from '../assistant/assistantModel.ts';
import { type FrameKey, frameWordOf } from './frameWords.ts';
import { SidebarOverKeys, SidebarRows } from './SidebarOverKeys.tsx';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { type BackScreen, backHref } from './opener.ts';
import { rootBackOf, sidebarBackOf } from './rootBack.ts';

export const PANE_SIDE = 30;

const PHONE_BAR: readonly (readonly [string, GlyphName, AreaKey | 'more'])[] = [
  ...PHONE_TABS.map((area) => [AREA_WORDS[area], AREA_GLYPH[area], area] as const),
  [W.more, 'dots', 'more'],
];

function useFrameIn(): FrameIn {
  const own = useContext(FrameLanguage);

  return useAssistant()?.titleIn ?? own;
}

/** The frame's navigation words in its locale (sc-3983, qa3's #187391). */
export function useFrameWord(): (key: FrameKey) => string {
  const { i18n } = useTranslation();
  const frameIn = useFrameIn();

  return frameWordOf(frameIn, frameIn === 'en' ? String : i18n.getFixedT(frameIn));
}

/** The frame's language as an i18n instance, for the kit's parts that word themselves, as the sidebar's card and the bell (qa3's #193484, sc-199588). */
function useFrameI18n() {
  const { i18n } = useTranslation();
  const frameIn = useFrameIn();

  return useMemo(() => i18n.cloneInstance({ lng: frameIn, initAsync: false }), [i18n, frameIn]);
}

/** To the list the event was opened from, as it was left, else to Events in the language given. */
export function backToEventsIn(language: FrameIn): void {
  if (!openedFrom.goBack('events')) router.dismissTo(backHref('events', language) as Href);
}

export const backToEvents = (): void => backToEventsIn('en');

export interface EventToast {
  words: string;
  onClose: () => void;
  action?: { label: string; onPress: () => void; testID?: string } | null;
}

/** On its side the frame draws no top of its own, so the area's title row ends with the bell, at the pane's top right (sc-68052). `bell` is Assistant and the bell together; a title row that sends Assistant under its title takes the two apart (sc-3983, Decided 13 Dec). */
const PaneBellAt = createContext<{
  bell: ReactNode;
  alone: ReactNode;
  assistant: ReactNode;
} | null>(null);

export function useBellInPane(): boolean {
  return useContext(PaneBellAt) != null;
}

/** The event's bell where an area's title row ends, on an iPad on its side; elsewhere the frame's own top has it. */
export function PaneBell() {
  return useContext(PaneBellAt)?.bell ?? null;
}

/** The pane's Assistant and its bell apart, on an iPad on its side with the assistant on; null elsewhere, where PaneBell is the bell alone. */
export function usePaneAssistant(): { assistant: ReactNode; bell: ReactNode } | null {
  const pane = useContext(PaneBellAt);
  if (pane?.assistant == null) return null;

  return { assistant: pane.assistant, bell: pane.alone };
}

/** A title the pane's bell ends, the title wrapping to its left at the largest sizes, in a row as tall as the bell's target. */
export function BellRow({ children }: { children: ReactNode }) {
  if (!useBellInPane()) return children;
  return (
    <View style={styles.bellRow}>
      <View style={styles.besideBell}>{children}</View>
      <PaneBell />
    </View>
  );
}

/** The bell an event's page lends to every area's frame on an iPad, so an area drawn by its own screen, as Guests, opens it too (sc-84453). A frame given its own `onBell`, as Messages', keeps that. */
export const EventBellAt = createContext<{
  onBell?: (() => void) | undefined;
  bellRef?: Ref<ViewInstance> | undefined;
  place: ReactNode;
  covered?: (() => void) | null;
} | null>(null);

/** Messages' count, on its tab, its pill and its place in the sidebar, named in words (sc-3976). */
export interface AreaBadge {
  count: number;
  name: string;
  words: string;
}

/** ‹ over the screen the event was opened over, at every tab root (sc-83008, sc-190507). */
export interface Behind {
  name: string | null;
  short: string;
  /** Heard as Back to that screen, the short Back too, so it still names where it goes (sc-3983). */
  heard: string;
  screen: BackScreen;
  onPress: () => void;
}

/** The event page lends its ‹ to every area's frame, those drawn by their own screen too, as People and Seating, so a tab switch keeps the opener (sc-190507). */
export const EventBehindAt = createContext<Behind | null>(null);

/** An event in its frame: its own tab bar on the phone, the area pills upright, its own sidebar on its side; `fill` hands an area the room to lay out itself. */
export function EventFrame({
  event,
  now,
  area,
  onArea,
  more,
  onMore,
  overlay,
  toast,
  scrollRef,
  fill = false,
  badge = null,
  onBell,
  bellRef,
  back: pushed,
  phoneBack,
  behind: given,
  besideBack,
  without,
  covered = null,
  barFoot,
  loading = false,
  onDates = () => router.push(`/demo/all-dates?event=${event.id}` as Href),
  children,
}: {
  event: Shown;
  now: Date;
  area: AreaKey;
  onArea: (area: AreaKey) => void;
  onDates?: () => void;
  more: boolean;
  onMore: (open: boolean) => void;
  overlay?: ReactNode;
  /** With an action, the house toast that carries one. */
  toast?: EventToast | null;
  scrollRef?: Ref<ScrollViewInstance>;
  fill?: boolean;
  badge?: AreaBadge | null;
  onBell?: (() => void) | undefined;
  bellRef?: Ref<ViewInstance> | undefined;
  /** A page an area pushes in its own column: ‹ and the area it goes back to. */
  back?: { label: string; onPress: () => void; plain?: boolean } | null;
  /** On the phone, a way back other than the opener, as Seating's ‹ Guests for a guest; `plain` when the label is already the whole Back, as the night's Back to event, heard as itself. The swipe and Android's Back go by it on an iPad too, where the page draws it itself. */
  phoneBack?: { label: string; onPress: () => void; plain?: boolean } | undefined;
  /** At every tab root, ‹ and the screen the event was opened over, in place of Events (sc-83008, sc-190507): its title, none for a screen with no title, and the Back it reads where the title will not sit whole (sc-108272). Lent by the event page where not given. */
  behind?: Behind | undefined;
  /** A status beside Back, as Guests' Refreshing… and Overview's; pass it on a phone or upright only, since landscape has no ‹ to sit beside. Told whether it had room there (sc-71821, sc-83008). */
  besideBack?: BesideBackStatus | undefined;
  /** An area this viewer has no part in, as Budget for Can edit: gone from More, the pills and the sidebar. */
  without?: AreaKey | undefined;
  /** A page of the area's own stands over the frame: the swipe and Android's Back close that. */
  covered?: (() => void) | null;
  /** How far the phone's tab bar floats, where the page has the uplift's (sc-190505). */
  barFoot?: number | undefined;
  /** While the event loads its top is already the loaded page's; only its card in the sidebar waits. */
  loading?: boolean;
  children: ReactNode;
}) {
  const shell = useShell();
  const insets = useSafeAreaInsets();
  const large = useAccessibilitySizes();
  const lent = useContext(EventBellAt);
  const lentBehind = useContext(EventBehindAt);
  const behind = given ?? lentBehind ?? undefined;
  const ownBell = onBell != null;
  const bellPress = ownBell ? onBell : lent?.onBell;
  const bellAt = ownBell ? bellRef : lent?.bellRef;
  const bellPlace = ownBell ? null : lent?.place;
  const phone = shell.layout === 'phone';
  const frameIn = useFrameIn();
  const toEvents = () => backToEventsIn(frameIn);
  const onBack =
    (ownBell ? null : lent?.covered) ??
    covered ??
    pushed?.onPress ??
    phoneBack?.onPress ??
    behind?.onPress ??
    toEvents;
  const assistant = useAssistant();
  const frameWord = useFrameWord();
  const frameI18n = useFrameI18n();
  const [room, setRoom] = useState(0);
  const [backWidth, setBackWidth] = useState(0);
  const [assistantWidth, setAssistantWidth] = useState(0);
  const seat = useSeatAssist();
  const seatPending = (seat?.people ?? 0) > 0;
  const form = assistant == null ? null : formOf(shell.layout);
  const areas = {
    shown: AREAS.filter((one) => one !== without),
    onArea,
    onDates,
  };
  const titleCap = useTitleCap(`${shell.layout}|${area}`, PAGE_TITLE);
  const pin = usePinStore();
  const holds = useHoldsRow(pin);
  // As the product's frame: an area is capped only once its body's title says the size it drew at (sc-67338, sc-67659).
  const capped = (node: ReactNode) => (
    <PageTitleDrawn.Provider value={titleCap.onDrawn}>
      <TitleCap.Provider value={titleCap.drawn ? titleCap.cap : null}>{node}</TitleCap.Provider>
    </PageTitleDrawn.Provider>
  );
  const foot = barFoot ?? Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg);
  const toastBottom = phone
    ? foot + PHONE_TAB_BAR + tokens.spaceXl + tokens.spaceHair
    : Math.max(insets.bottom, tokens.spaceLg);
  const told =
    toast == null ? null : toast.action == null ? (
      <PageToast words={toast.words} onClose={toast.onClose} bottom={toastBottom} />
    ) : (
      <ActionToast
        words={toast.words}
        action={toast.action}
        onClose={toast.onClose}
        bottom={toastBottom}
      />
    );

  if (shell.layout === 'landscape') {
    // The bell is heard in the frame's language, as the sidebar beside it (qa's #199975).
    const paneBell = (
      <I18nextProvider i18n={frameI18n}>
        <Bell tell={shell.tell} onPress={bellPress} ref={bellAt} />
      </I18nextProvider>
    );
    const paneAssistant =
      assistant == null || assistant.off ? null : (
        <AssistantButton
          assistant={assistant}
          {...(area === 'seating' && seatPending
            ? { label: (seat?.start.fr === true ? SP_FR : SP).withProposal }
            : {})}
        />
      );
    const pane = capped(
      fill ? (
        <View style={styles.grow}>{children}</View>
      ) : (
        <View style={styles.grow}>
          <PinHost store={pin} style={styles.paneTop} />
          <ScrollView
            ref={scrollRef}
            style={styles.grow}
            contentContainerStyle={[styles.pane, holds && styles.paneUnder]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <PinProvider value={pin}>{children}</PinProvider>
          </ScrollView>
        </View>
      ),
    );

    return (
      <Landscape
        column={null}
        sidebar={
          // As the product's sidebar in an event: nothing in it outgrows the area's title at the accessibility sizes (sc-68052, sc-67659).
          <TitleCap.Provider value={large ? titleCap.cap : null}>
            <EventSidebar
              event={event}
              now={now}
              area={area}
              onArea={onArea}
              badge={badge}
              without={without}
              loading={loading}
              behind={behind}
            />
          </TitleCap.Provider>
        }
        overlay={
          <>
            {overlay}
            {bellPlace}
            {told}
            <RootBack onBack={onBack} />
          </>
        }
      >
        <PaneBellAt.Provider
          value={{
            bell:
              paneAssistant == null ? (
                paneBell
              ) : (
                <View style={styles.ends}>
                  {paneAssistant}
                  {paneBell}
                </View>
              ),
            alone: paneBell,
            assistant: paneAssistant,
          }}
        >
          {assistant == null || form !== 'panel' ? (
            pane
          ) : (
            <View style={styles.beside}>
              <View style={styles.grow}>
                <View style={styles.unavailablePane}>
                  <UnavailableLine assistant={assistant} />
                </View>
                {pane}
              </View>
              <AssistantPanel
                assistant={assistant}
                eventName={event.name}
                area={area}
                areas={areas}
              />
            </View>
          )}
        </PaneBellAt.Provider>
      </Landscape>
    );
  }

  const way = rootBackOf({
    layout: shell.layout,
    pushed: pushed != null,
    contextual: phoneBack != null,
    opener: behind != null,
  });
  const back =
    way === 'pushed'
      ? pushed
      : way === 'contextual'
        ? phoneBack
        : way === 'events'
          ? { label: frameWord('events'), onPress: toEvents }
          : null;
  // ‹ is heard in the frame's language, as the bell is (sc-190507). Keyed on Assistant's row, as the app's EventHeaderRow is, so the name refits the room it gains when Assistant moves under (sc-3983, qa3's #193606).
  const backNode = (drawn: boolean) =>
    back == null && behind != null ? (
      <I18nextProvider i18n={frameI18n}>
        <NameOrBack
          key={assistantUnder ? 'back-beside-bell' : 'back'}
          place={behind.name}
          plain={behind.short}
          onPress={behind.onPress}
          fullSize
          {...(drawn ? { testID: 'event.behind.back' } : {})}
        />
      </I18nextProvider>
    ) : (
      back != null &&
      ('plain' in back && back.plain === true ? (
        <NameOrBack place={null} plain={back.label} onPress={back.onPress} />
      ) : (
        <Back label={back.label} onPress={back.onPress} />
      ))
    );
  // Back counts at the form it steps down to, so it reads Back before Assistant leaves the line (sc-3983, PR #7446).
  const backShortest =
    back == null && behind != null ? (
      <NameOrBack place={null} plain={behind.short} onPress={behind.onPress} fullSize />
    ) : (
      backNode(false)
    );
  const headerInset = phone ? tokens.spaceXxl : tokens.space5xl;
  const assistantUnder =
    assistant != null &&
    !assistant.off &&
    assistantGoesUnder({
      room,
      sides: headerInset,
      back: backWidth,
      assistant: assistantWidth,
    });
  const bell = (
    <I18nextProvider i18n={frameI18n}>
      <Bell tell={shell.tell} onPress={bellPress} ref={bellAt} />
    </I18nextProvider>
  );
  const top = (ends: ReactNode) => (
    <View
      style={[
        styles.top,
        phone
          ? { paddingTop: insets.top + tokens.spaceXxs, paddingHorizontal: tokens.spaceXxl }
          : { paddingTop: insets.top + tokens.spaceMd, paddingHorizontal: tokens.space5xl },
      ]}
      onLayout={widthOf(setRoom)}
    >
      <View
        style={styles.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.natural} onLayout={widthOf(setBackWidth)}>
          {capped(backShortest)}
        </View>
      </View>
      <BackSlot beside={besideBack} capped={capped}>
        {backNode(true)}
      </BackSlot>
      {ends}
    </View>
  );
  const at = PHONE_TABS.includes(area) ? AREA_WORDS[area] : W.more;

  return (
    <View style={styles.page}>
      {/* Its own native view: Android gives a raised view the touch first, so the tab bar and the cards here would take a swipe on a page drawn over them (sc-224596). */}
      <View style={styles.grow} collapsable={false}>
        <View style={phone && sideInsets('phone', insets)}>
          {assistant == null ? (
            top(bell)
          ) : (
            <AssistantRows
              under={assistantUnder}
              top={top}
              bell={bell}
              assistant={
                <AssistantButton
                  assistant={assistant}
                  fitWidth={assistantUnder ? Math.max(0, room - headerInset * 2) : null}
                />
              }
              measureAssistant={<AssistantButton assistant={assistant} measure />}
              inset={phone ? styles.unavailablePhone : styles.unavailableUpright}
              onAssistantWidth={widthOf(setAssistantWidth)}
            />
          )}
          {assistant != null && (
            <View style={phone ? styles.unavailablePhone : styles.unavailableUpright}>
              <UnavailableLine assistant={assistant} />
            </View>
          )}
        </View>
        {!phone && <AreaPills area={area} onArea={onArea} badge={badge} without={without} />}
        {capped(
          fill ? (
            <View style={[styles.grow, phone && sideInsets('phone', insets)]}>{children}</View>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={styles.grow}
              contentContainerStyle={[
                styles.blocks,
                phone
                  ? {
                      ...sidePadding(tokens.spaceXxl, insets),
                      paddingBottom: foot + PHONE_TAB_BAR + tokens.space6xl * 2,
                    }
                  : {
                      paddingTop: tokens.space3xl,
                      paddingHorizontal: tokens.space5xl,
                      paddingBottom: insets.bottom + tokens.space6xl * 2,
                    },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          ),
        )}
        {phone && (
          <>
            <TabBarFade />
            <EventBar
              bottom={foot}
              at={at}
              badge={badge}
              onTab={(chosen) => (chosen == null ? onMore(true) : onArea(chosen))}
            />
            <MoreSheet
              open={more}
              onClose={() => onMore(false)}
              area={area}
              onArea={onArea}
              without={without}
            />
          </>
        )}
      </View>
      {overlay}
      {bellPlace}
      {told}
      <RootBack onBack={onBack} />
      {assistant != null && form === 'sheet' && !phone && (
        <RunBar open={assistant.open} onReview={() => assistant.setOpen(true)} />
      )}
      {assistant != null && form === 'sheet' && (
        <AssistantSheet
          assistant={assistant}
          layout={phone ? 'phone' : 'portrait'}
          eventName={event.name}
          area={area}
          areas={areas}
        />
      )}
    </View>
  );
}

export interface BesideBackStatus {
  node: ReactNode;
  onPlaced: (beside: boolean) => void;
}

/** Back, and beside it a status only where the pill stays whole with it, as on main where it fits; else the area draws the status under its heading (sc-71821). The drawn status is out of the row's flow, as the app's GivingWay draws it, so a pill that grows after the status is placed is never squeezed into reading as room for both (sc-74113). */
function BackSlot({
  beside,
  capped,
  children,
}: {
  beside: BesideBackStatus | undefined;
  capped: (node: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState(0);
  const [back, setBack] = useState(0);
  const [status, setStatus] = useState(0);
  const fits =
    beside != null && statusFits({ room: slot, lead: back, ends: [], status, gap: tokens.spaceMd });
  const placed = beside?.onPlaced;

  useEffect(() => {
    placed?.(fits);
  }, [fits, placed]);

  if (beside == null)
    return (
      <>
        {capped(children)}
        <View style={styles.grow} />
      </>
    );

  return (
    <View style={styles.backSlot} onLayout={widthOf(setSlot)}>
      <View style={styles.backWhole} onLayout={widthOf(setBack)}>
        {capped(children)}
      </View>
      <View
        style={styles.measure}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.offBell} onLayout={widthOf(setStatus)}>
          {capped(beside.node)}
        </View>
      </View>
      {fits && <View style={[styles.offBell, styles.atEnd]}>{capped(beside.node)}</View>}
    </View>
  );
}

export function MoreSheet({
  open,
  onClose,
  area,
  onArea,
  without,
}: {
  open: boolean;
  onClose: () => void;
  area: AreaKey;
  onArea: (area: AreaKey) => void;
  without: AreaKey | undefined;
}) {
  const opener = useRef<ViewInstance>(null);
  const insets = useSafeAreaInsets();
  const frameWord = useFrameWord();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      opener={opener}
      scrimLabel={frameWord('closeMore')}
      testID="event.more"
    >
      <View style={[styles.more, { paddingBottom: Math.max(MORE_FOOT - insets.bottom, 0) }]}>
        <View style={styles.moreHead}>
          <Text
            size={22}
            weight="bold"
            accessibilityRole="header"
            style={[styles.grow, styles.moreTitle]}
          >
            {frameWord('more')}
          </Text>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={frameWord('closeMore')}
            testID="event.more.close"
          >
            <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
          </Pressable>
        </View>
        <RowList
          items={MORE_AREAS.filter((one) => one !== without).map((one) => ({
            key: one,
            inset: 40,
            selected: one === area,
            row: (
              <Row
                title={frameWord(one)}
                lead={<MoreGlyph name={AREA_GLYPH[one]} on={one === area} />}
                opens
                selected={one === area}
                onPress={() => {
                  onClose();
                  onArea(one);
                }}
                testID={`event.more.${one}`}
              />
            ),
          }))}
        />
      </View>
    </Sheet>
  );
}

/** A More row's glyph, 20 pt, in its name's colour: accent on the chosen area, as in the sidebar. */
function MoreGlyph({ name, on }: { name: GlyphName; on: boolean }) {
  return (
    <View style={styles.moreGlyph}>
      <Glyph
        name={name}
        size={20}
        ink={on ? tokens.colorAccentText : tokens.colorInkSecondary}
        weight={2}
      />
    </View>
  );
}

/** The event's tab bar, its five labels at one size, stepped down to 10 where that keeps every word whole, and Messages' count on its tab (sc-71148). */
export function EventBar({
  bottom,
  at,
  badge,
  onTab,
}: {
  bottom: number;
  at: string;
  badge: AreaBadge | null;
  onTab: (area: AreaKey | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const [slot, setSlot] = useState(0);
  const frameWord = useFrameWord();
  const start = eventBarStart(fontScale);
  const words = wordsIn(PHONE_BAR.map(([, , key]) => frameWord(key)));
  const widths = words.map((word) => measured[`${start}|${word}`]);
  const widest = widths.every((width) => width != null) ? Math.max(...widths.map(Number)) : 0;
  const size = eventBarLabelSize(fontScale, widest, slot);
  const aside = useStepsAsideForKeys();
  const goesOn = useTouchesGoOn();

  return (
    <View
      style={[styles.tabBar, tabBarFit(width, insets), { bottom }, aside && styles.aside]}
      pointerEvents={goesOn ? 'box-none' : 'auto'}
      accessibilityRole="tablist"
    >
      <MeasuredWords
        words={words}
        size={start}
        weight="semibold"
        allowFontScaling={false}
        onWidth={(word, width) => {
          const key = `${start}|${word}`;
          setMeasured((now) => (now[key] === width ? now : { ...now, [key]: width }));
        }}
      />
      {PHONE_BAR.map(([label, glyph, key], index) => {
        const shown = frameWord(key);
        const on = label === at;
        const ink = on ? tokens.colorAccent : tokens.colorInkSecondary;
        const counted = badge != null && label === AREA_WORDS.messages;

        return (
          <Pressable
            key={label}
            onPress={() => onTab(PHONE_TABS.find((one) => AREA_WORDS[one] === label) ?? null)}
            style={[styles.tab, on && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={counted ? badge.name : shown}
            testID={`tab-${label.toLowerCase()}`}
            onLayout={
              index === 0
                ? (event) => {
                    const width = event.nativeEvent.layout.width;
                    setSlot((now) => (now === width ? now : width));
                  }
                : undefined
            }
          >
            <Glyph name={glyph} size={22} ink={ink} />
            <Text
              size={size}
              weight={on ? 'semibold' : 'medium'}
              allowFontScaling={false}
              accessible={false}
              style={[styles.tabLabel, { color: ink }]}
            >
              {shown}
            </Text>
            {counted && (
              <View
                style={styles.badge}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text
                  size={BADGE_FIGURE}
                  weight="bold"
                  allowFontScaling={false}
                  numberOfLines={1}
                  accessible={false}
                  style={styles.badgeFigure}
                >
                  {badge.count}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function AreaPills({
  area,
  onArea,
  badge,
  without,
}: {
  area: AreaKey;
  onArea: (area: AreaKey) => void;
  badge: AreaBadge | null;
  without: AreaKey | undefined;
}) {
  const strip = useRef<ScrollViewInstance>(null);
  const frameWord = useFrameWord();
  const ends = useRef<Partial<Record<AreaKey, number>>>({});
  const shown = useRef(0);
  const content = useRef(0);
  const reveal = (one: AreaKey) => {
    const end = ends.current[one];
    if (end != null && shown.current > 0 && content.current > 0)
      strip.current?.scrollTo({
        x: stripRest(end, shown.current, content.current),
        animated: false,
      });
  };
  // The chosen area's pill is kept in view, so Budget is never cut to "Bud" at the iPad's edge, and the strip
  // moves no further than that, so it opens at Overview wherever the chosen pill fits (sc-31370).
  useEffect(() => reveal(area), [area]);

  return (
    <View style={styles.pillsAt}>
      <ScrollView
        ref={strip}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={areaTrack.bar}
        contentContainerStyle={areaTrack.row}
        accessibilityRole="tablist"
        onLayout={(event: LayoutChangeEvent) => {
          shown.current = event.nativeEvent.layout.width;
          reveal(area);
        }}
        onContentSizeChange={(width: number) => {
          content.current = width;
          reveal(area);
        }}
      >
        {AREAS.filter((one) => one !== without).map((one) => {
          const on = one === area;
          const ink = on ? tokens.colorAccentText : tokens.colorInkSecondary;
          const counted = one === 'messages' && badge != null;

          return (
            <Pressable
              key={one}
              onPress={() => onArea(one)}
              onLayout={(event: LayoutChangeEvent) => {
                ends.current[one] = event.nativeEvent.layout.x + event.nativeEvent.layout.width;
                if (on) reveal(one);
              }}
              style={[areaTrack.tab, on && areaTrack.on]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={counted ? badge.name : frameWord(one)}
              testID={`event.area.${one}`}
            >
              <Glyph name={AREA_GLYPH[one]} size={18} ink={ink} />
              <Text size={15} weight="semibold" accessible={false} style={{ color: ink }}>
                {frameWord(one)}
              </Text>
              {counted && (
                <Text
                  size={15}
                  weight="medium"
                  accessible={false}
                  style={[styles.secondary, styles.figures]}
                >
                  {`· ${badge.words}`}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The event's own sidebar in the shell's place: back to the screen it was opened over, else Events, the event as a card, its ten areas, then Settings and you. */
export function EventSidebar({
  event,
  now,
  area,
  onArea,
  badge,
  without,
  loading,
  behind,
}: {
  event: Shown;
  now: Date;
  area: AreaKey;
  onArea: (area: AreaKey) => void;
  badge: AreaBadge | null;
  without: AreaKey | undefined;
  loading: boolean;
  behind: Behind | undefined;
}) {
  const shell = useShell();
  const frameWord = useFrameWord();
  const frameIn = useFrameIn();
  // The kit's card and Settings follow the frame's words, not the simulator's language (qa3's #193484).
  const words = useFrameI18n();
  const back = sidebarBackOf(behind, {
    label: frameWord('events'),
    heard: frameWord('backTo:events'),
    onPress: () => backToEventsIn(frameIn),
  });
  const goes =
    <Args extends unknown[]>(to: (...args: Args) => void) =>
    (...args: Args) => {
      putKeysAway();
      to(...args);
    };

  return (
    <TodayShellProvider value={{ ...demoShell(shell.tell), person: shell.looking }}>
      <I18nextProvider i18n={words}>
        <SidebarOverKeys>
          <SidebarHead search={false} />
          <SidebarRows>
            <SidebarBack {...back} onPress={goes(back.onPress)} testID="event.side.back" />
          </SidebarRows>
          <SidebarEventCard event={loading ? null : event} now={now} />
          <SidebarPlaces>
            <SidebarRows gap={tokens.spaceHair}>
              {AREAS.filter((one) => one !== without).map((one) =>
                one === 'messages' && badge != null ? (
                  <CountedPlace
                    key={one}
                    badge={badge}
                    on={one === area}
                    onPress={goes(() => onArea(one))}
                  />
                ) : (
                  <SidebarPlace
                    key={one}
                    label={frameWord(one)}
                    glyph={AREA_GLYPH[one]}
                    on={one === area}
                    onPress={goes(() => onArea(one))}
                    testID={`event.side.${one}`}
                  />
                ),
              )}
            </SidebarRows>
          </SidebarPlaces>
          <View style={styles.grow} />
          <SidebarRows gap={tokens.spacePillEnd}>
            <SidebarFoot
              onTab={goes(shell.onTab)}
              at={null}
              onPerson={goes(() => shell.openSection('account'))}
              person={shell.looking}
            />
          </SidebarRows>
        </SidebarOverKeys>
      </I18nextProvider>
    </TodayShellProvider>
  );
}

/** Messages in the sidebar as SidebarPlace draws a place, with its count in words under it. */
function CountedPlace({
  badge,
  on,
  onPress,
}: {
  badge: AreaBadge;
  on: boolean;
  onPress: () => void;
}) {
  const ink = on ? tokens.colorInk : tokens.colorInkSecondary;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.place, on && styles.placeOn, pressed && styles.pressed]}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={badge.name}
      testID="event.side.messages"
    >
      <Glyph name={AREA_GLYPH.messages} ink={ink} />
      <View style={styles.grow}>
        <Text
          size={14.5}
          weight={on ? 'semibold' : 'medium'}
          accessible={false}
          style={{ color: ink }}
        >
          {AREA_WORDS.messages}
        </Text>
        <Text
          size={12.5}
          weight="medium"
          accessible={false}
          style={[styles.secondary, styles.figures]}
        >
          {badge.words}
        </Text>
      </View>
    </Pressable>
  );
}

/** An area's title in the row the pane's bell ends; the event's loading and failed states keep it at an area's address, as the product's frame does (sc-133431). */
export function AreaTitle({ area }: { area: Exclude<AreaKey, 'overview'> }) {
  const { layout } = useShell();
  const { width, height } = useWindowDimensions();
  const phoneTitle = frameTitleSize(false, Math.min(width, height));
  const frameWord = useFrameWord();
  if (layout === 'phone' && area === 'staff') return <PhoneAreaTitle label={frameWord(area)} />;

  return (
    <Pinned>
      <BellRow>
        {layout === 'phone' ? (
          <Title size={phoneTitle} accessibilityRole="header" style={AREA_TITLE.phone}>
            {frameWord(area)}
          </Title>
        ) : (
          <Text
            size={30}
            weight="bold"
            accessibilityRole="header"
            style={[styles.title, styles.areaTitle, AREA_TITLE[layout]]}
          >
            {frameWord(area)}
          </Text>
        )}
      </BellRow>
    </Pinned>
  );
}

/** An area that is coming: its title, the event, and a Surface card that says so. */
export function AreaPage({
  area,
  event,
  locale,
  children,
  onRun = () => router.push('/demo/run-view'),
}: {
  area: Exclude<AreaKey, 'overview' | 'people'>;
  event: Shown;
  locale: string;
  /** Opens the Run view for an event that has one, in place of the one its sample is under way in. */
  onRun?: () => void;
  /** The area's own content in place of the card that says it is coming. */
  children?: ReactNode;
}) {
  return (
    <>
      <AreaTitle area={area} />
      <View style={styles.strip}>
        <EventThumb event={event} side={40} radius={12} />
        <View style={[styles.grow, styles.stripWords]}>
          <Text size={16} weight="semibold" style={styles.stripName}>
            {event.name}
          </Text>
          <Text size={14} weight="medium" style={[styles.secondary, styles.stripLine]}>
            {rowLine(event, locale, false)}
          </Text>
        </View>
      </View>
      {children ?? (
        <View style={styles.coming} testID={`event.coming.${area}`}>
          <Text size={17} weight="semibold" style={styles.comingTitle}>
            {AREA_WORDS[area]}
          </Text>
          <Text size={15} weight="medium" style={[styles.secondary, styles.comingLine]}>
            {COMING[area]}
          </Text>
          {area === 'schedule' && event.id === RUN_EVENT && (
            <View style={styles.comingAct}>
              {nightWayIn(event) && (
                <SecondaryButton
                  label={NW.title}
                  link
                  onPress={() => router.push('/demo/night')}
                  testID="event.schedule.night"
                />
              )}
              <SecondaryButton
                label={RUN_WORDS.openRun}
                link
                onPress={onRun}
                testID="event.schedule.run"
              />
            </View>
          )}
        </View>
      )}
    </>
  );
}

const MORE_FOOT = 116;

const AREA_TITLE = {
  phone: { paddingTop: 14, marginBottom: -tokens.spaceHair },
  portrait: { marginBottom: tokens.spaceXl },
  landscape: {},
};

export const areaTrack = StyleSheet.create({
  bar: { flexGrow: 0, borderRadius: 26, backgroundColor: tokens.colorInset },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceHair,
    paddingHorizontal: tokens.spaceXxs,
  },
  tab: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: 14,
    paddingRight: tokens.spaceXl,
    borderRadius: 22,
  },
  on: { backgroundColor: tokens.colorCard, ...tokens.elevationNative.raised.ios },
});

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  beside: { flex: 1, flexDirection: 'row' },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  unavailablePhone: { paddingHorizontal: tokens.spaceXxl },
  unavailableUpright: { paddingHorizontal: tokens.space5xl },
  unavailablePane: { paddingHorizontal: PANE_SIDE },
  figures: { fontVariant: ['tabular-nums'] },
  tabBar: {
    position: 'absolute',
    height: PHONE_TAB_BAR,
    borderRadius: tokens.space5xl,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    flexDirection: 'row',
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
  aside: { display: 'none' },
  tab: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabOn: { backgroundColor: tokens.colorAccentTint },
  tabLabel: { textAlign: 'center' },
  badge: {
    position: 'absolute',
    left: '50%',
    top: tokens.spaceXxs,
    marginLeft: 3,
    minWidth: 20,
    minHeight: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXs,
    borderRadius: tokens.spaceMd,
    borderWidth: 2,
    borderColor: tokens.colorCard,
    backgroundColor: tokens.colorAccent,
  },
  badgeFigure: { color: tokens.colorInkOnDark, fontVariant: ['tabular-nums'] },
  place: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.radiusRow,
  },
  placeOn: {
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.card.ios,
    elevation: tokens.elevationNative.card.android.elevation,
  },
  page: { flex: 1, backgroundColor: tokens.colorCard },
  secondary: { color: tokens.colorInkSecondary },
  moreGlyph: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  title: { letterSpacing: -0.6 },
  top: { flexDirection: 'row', alignItems: 'center' },
  backSlot: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceMd,
  },
  offBell: { paddingRight: tokens.spaceMd },
  atEnd: { position: 'absolute', top: 0, right: 0, bottom: 0, justifyContent: 'center' },
  backWhole: { flexShrink: 1, minWidth: 0 },
  measure: { position: 'absolute', opacity: 0 },
  natural: { alignSelf: 'flex-start' },
  bellRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg },
  besideBell: { flex: 1, minWidth: 0, minHeight: tokens.sizeHit, justifyContent: 'center' },
  blocks: { gap: 18 },
  pane: {
    paddingTop: 26,
    paddingHorizontal: PANE_SIDE,
    paddingBottom: tokens.space6xl * 2,
    gap: 18,
  },
  paneTop: { paddingTop: 26, paddingHorizontal: PANE_SIDE, paddingBottom: 18 },
  paneUnder: { paddingTop: 0 },
  more: { gap: tokens.spaceXl, paddingHorizontal: tokens.spaceXxl, paddingTop: 31 },
  moreTitle: { letterSpacing: 22 * -0.015, lineHeight: 22 * 1.2 },
  moreHead: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  pillsAt: { paddingHorizontal: tokens.space5xl, paddingTop: tokens.spaceSm },
  areaTitle: { lineHeight: 30 * 1.12 },
  strip: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXxs,
  },
  stripWords: { gap: 3 },
  stripName: { lineHeight: 16 * 1.3 },
  stripLine: { lineHeight: 14 * 1.4 },
  comingTitle: { lineHeight: 17 * 1.3 },
  comingLine: { lineHeight: 15 * 1.45 },
  comingAct: { paddingTop: tokens.spaceMd, alignItems: 'flex-start', gap: tokens.spaceSm },
  coming: {
    gap: tokens.spaceXxs,
    paddingVertical: 18,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorInset,
  },
});

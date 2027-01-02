import { type Href, router } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReadOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveKeysBack } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import type { FrameIn } from '../assistant/assistantModel.ts';
import { FrameLanguage } from '../events/frameLanguage.ts';
import { EventsShell } from '../events/Route.tsx';
import { MakeLiveQuestion } from '../makeLiveQuestion/MakeLiveQuestion.tsx';
import { CLOSED, opensAt } from '../makeLiveQuestion/makeLiveQuestionRules.ts';
import { useMakeLiveQuestion } from '../makeLiveQuestion/useMakeLiveQuestion.ts';
import { tabFoot } from '../tabFoot.ts';
import {
  ComingUpCard,
  FiguresCard,
  JewelButton,
  NeedsCard,
  type Open,
  PlainCard,
  RunCard,
  ServiceCard,
  SetUpCard,
  ThanksCard,
  WentCard,
} from './StageCards.tsx';
import { StageCover } from './StageCover.tsx';
import { DoorsCard, GuestsCard } from './StageDoors.tsx';
import { type FormPart, useEventForms } from './StageForms.tsx';
import { StageFrame } from './StageFrame.tsx';
import { Grown, JewelDisc, Words } from './StageMarks.tsx';
import { HeldSpot, type Spot } from './HeldSpot.tsx';
import { type Resume, StageStanding, useResume } from './StageStanding.tsx';
import { StageToast } from './StageToast.tsx';
import {
  CALLED_OFF_SECTIONS,
  type Door,
  SECTIONS,
  type Section,
  type StageState,
  WORDS,
  doorHref,
  largerTextGrowth,
} from './overviewStagesRules.ts';
import {
  ASKED,
  COVERING,
  type StageSample,
  VIEWER,
  VIEWER_LOOKING,
  WINDOWS,
  answered,
  shownSample,
  staged,
} from './overviewStagesSample.ts';
import { useCovering, useVisitEvent } from './StageCovering.tsx';
import { useCopying } from './StageCopying.tsx';
import { useToMessages } from './useEventWays.ts';
import { wayTo } from './overviewStagesLinks.ts';
import { BOARD } from './overviewStagesTokens.ts';
import { whosHereHref, whosHereView } from './overviewStagesWhosHere.ts';
import { type Seen, arrive, keepVisit, kept, readAgain, visitNow } from './overviewStagesVisit.ts';

export function OverviewStagesScreen({
  state,
  atEnd,
  event,
  language = 'en',
  over = null,
}: {
  state: StageState;
  atEnd: boolean;
  event: string | null;
  /** The frame's: the page's own words are English. */
  language?: FrameIn;
  /** What another demo opens over the page. */
  over?: ReactNode;
}) {
  const link = `${state}:${event ?? ''}:${atEnd}`;

  return (
    <FrameLanguage.Provider value={language}>
      <Arrived key={link} state={state} atEnd={atEnd} event={event} over={over} />
    </FrameLanguage.Provider>
  );
}

function Arrived({
  state,
  atEnd,
  event,
  over,
}: {
  state: StageState;
  atEnd: boolean;
  event: string | null;
  over: ReactNode;
}) {
  const [{ seen, fresh }] = useState(() => arrive(state, event));
  const page = (
    <>
      <InWindow state={seen.state}>
        <Page seen={seen} fresh={fresh} atEnd={atEnd} />
      </InWindow>
      {over}
    </>
  );

  return seen.told.reader === VIEWER ? (
    <EventsShell uplifted looking={VIEWER_LOOKING}>
      {page}
    </EventsShell>
  ) : (
    <EventsShell uplifted>{page}</EventsShell>
  );
}

function useStageWindow(state: StageState) {
  return useShell().layout === 'phone' ? WINDOWS[state] : undefined;
}

/** How far down the screen a state's own window stands. */
const WindowTop = createContext(0);

function InWindow({ state, children }: { state: StageState; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const box = useStageWindow(state);
  if (box == null) return children;

  return (
    <SafeAreaInsetsContext.Provider value={{ top: box.top, bottom: 0, left: 0, right: 0 }}>
      <View style={[styles.outside, { paddingTop: insets.top }]}>
        <View style={[styles.window, { width: box.width, height: box.height }]}>
          <WindowTop.Provider value={insets.top}>{children}</WindowTop.Provider>
        </View>
      </View>
    </SafeAreaInsetsContext.Provider>
  );
}

const FORMS: readonly FormPart[] = ['dates', 'hosts', 'venue', 'replyBy'];

function Page({ seen, fresh, atEnd }: { seen: Seen; fresh: boolean; atEnd: boolean }) {
  const { state } = seen;
  const id = seen.told.event.id;
  const { layout, tell } = useShell();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const box = useStageWindow(state);
  const windowTop = useContext(WindowTop);
  const asked = fresh ? ASKED[state] : undefined;
  const brings = useRef(asked?.brings ?? null);
  const needed = useRef<ViewInstance | null>(null);
  const askOpener = useRef<ViewInstance | null>(null);
  const { told, setTold, bar, setBar } = useVisitEvent(seen);
  const [barHeight, setBarHeight] = useState<number | null>(null);
  const [loads, setLoads] = useState(0);
  const [blocked, setBlocked] = useState(asked?.opens === 'blocked' ? 1 : 0);
  const [fromTop, setFromTop] = useState(blocked);
  const covering = useCovering({
    told,
    setTold,
    bar,
    setBar,
    start: fresh ? (COVERING[state] ?? null) : null,
    onBarGone: () => setBarHeight(null),
  });
  const { openForm, forms, covered, dated, fromTop: datedTop } = useEventForms(told, setTold);
  const toMessages = useToMessages(told, useContext(FrameLanguage));
  const copying = useCopying(told);
  const { buttonRef, statusRef, spotRef, ...resume } = useResume(id, setTold, setBar);
  const event = useMemo(() => staged(told), [told]);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const shown = useMemo(() => shownSample(told), [told]);
  const opens = asked == null || asked.opens === 'blocked' ? CLOSED : opensAt(asked.opens);
  const live = useMakeLiveQuestion(opens, () => {
    const { outcome, now: found } = answered(told, brings.current);
    brings.current = null;
    setTold(() => found);
    if (outcome === 'failed' || outcome === 'renamed') return outcome;
    setFromTop((times) => times + 1);
    if (outcome === 'made') tell(WORDS.madeLive);
    if (outcome === 'blocked') {
      askOpener.current = null;
      setBlocked((times) => times + 1);
    }

    return outcome;
  });
  useEffect(() => {
    if (blocked === 0) return undefined;
    const settled = setTimeout(() => moveKeysBack(needed.current), SETTLED_MS);

    return () => clearTimeout(settled);
  }, [blocked]);
  const phone = layout === 'phone';
  const loaded = told.load === 'loaded';

  const open: Open = (to, from = null) => {
    const part = FORMS.find((one) => one === to);
    if (part != null) openForm(part, from);
    else if (to === 'duplicate') copying.open(from);
    else if (to === 'makeLive') {
      askOpener.current = from;
      live.open();
    } else {
      const view = whosHereView(to, phone, told);
      router.push((view == null ? wayTo(to, told) : whosHereHref(id, view)) as Href);
    }
  };
  const onRetry = () => {
    setTold((was) => readAgain(seen, was));
    setLoads((count) => count + 1);
  };

  const barBottom = phone
    ? tabFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceLg
    : Math.max(insets.bottom, tokens.space3xl);

  return (
    <Grown.Provider
      value={
        box != null ? box.textScale / fontScale : told.largerText ? largerTextGrowth(fontScale) : 1
      }
    >
      <Behind covered={covered} style={styles.behind}>
        <StageFrame
          event={event}
          shown={shown}
          now={now}
          atEnd={atEnd && live.ask.at === 'closed'}
          loading={!loaded}
          loads={loads}
          covered={loaded}
          onRetry={onRetry}
          open={open}
          onMessages={toMessages}
          barTop={bar == null || barHeight == null ? null : barBottom + barHeight}
          fromTop={fromTop + datedTop}
          neededRef={needed}
          bar={
            bar != null && (
              <StageToast
                words={bar.words}
                {...(bar.heard == null ? {} : { heard: bar.heard })}
                onUndo={bar.move == null ? null : covering.undo}
                onClose={covering.closeBar}
                onHeight={setBarHeight}
                bottom={barBottom}
                wide={!phone}
              />
            )
          }
        >
          {told.load === 'loading' ? (
            <Loading />
          ) : told.load === 'failed' ? (
            <Failed onRetry={onRetry} />
          ) : (
            <Loaded
              state={state}
              event={event}
              allOpen={seen.allOpen}
              onAll={() => keepVisit(kept(visitNow(), id, { allOpen: true }))}
              open={open}
              onCover={covering.onCover}
              onRetry={onRetry}
              coverRef={covering.opener}
              dated={dated}
              resume={resume}
              resumeRef={buttonRef}
              statusRef={statusRef}
              spotRef={spotRef}
            />
          )}
        </StageFrame>
      </Behind>
      {forms}
      <MakeLiveQuestion
        ask={live.ask}
        name={told.event.name}
        opener={askOpener}
        atEnd={atEnd}
        drawnIn={box == null ? null : { ...box, y: windowTop }}
        onKeep={live.keep}
        onConfirm={live.confirm}
      />
      {covering.panel}
      {copying.screen}
    </Grown.Provider>
  );
}

function Loaded({
  state,
  event,
  allOpen,
  onAll,
  open,
  onCover,
  onRetry,
  coverRef,
  dated,
  resume,
  resumeRef,
  statusRef,
  spotRef,
}: {
  state: StageState;
  event: StageSample;
  allOpen: boolean;
  onAll: () => void;
  open: Open;
  onCover: (station: string) => void;
  onRetry: () => void;
  coverRef: RefObject<ViewInstance | null>;
  dated: ReactNode;
  resume: Resume;
  resumeRef: RefObject<ViewInstance | null>;
  statusRef: RefObject<ViewInstance | null>;
  spotRef: RefObject<Spot | null>;
}) {
  const { layout } = useShell();
  const phone = layout === 'phone';
  const across = layout === 'landscape';
  const { stage } = event;
  const openDoor = (door: Door) => router.push(doorHref(door, state, event.event.id) as Href);
  const off = event.standing === 'calledOff';
  const page = off ? CALLED_OFF_SECTIONS : SECTIONS[stage];
  const standing = (
    <StageStanding key="standing" event={event} resume={resume} resumeRef={resumeRef} />
  );

  const section = (key: Section) => {
    switch (key) {
      case 'standing':
        return standing;
      case 'setUp':
        return event.setUp != null && <SetUpCard key={key} setUp={event.setUp} open={open} />;
      case 'needs':
        return (
          <NeedsCard
            key={key}
            stage={stage}
            needs={event.needs}
            offline={event.offlineAsOf != null}
            startsOpen={allOpen}
            onAll={onAll}
            open={open}
            onCover={onCover}
            onRetry={onRetry}
            coverRef={coverRef}
          />
        );
      case 'thanks':
        return <ThanksCard key={key} open={open} />;
      case 'run':
        return (
          event.run != null && (
            <RunCard
              key={key}
              run={event.run}
              now={event.now}
              zone={event.zone}
              offlineAsOf={event.offlineAsOf}
              open={open}
            />
          )
        );
      case 'service':
        return event.service != null && <ServiceCard key={key} line={event.service} open={open} />;
      case 'went':
        return <WentCard key={key} event={event} open={open} />;
      case 'coming':
        return <ComingUpCard key={key} event={event} open={open} />;
      case 'guests':
        return <GuestsCard key={key} guests={event.guests} onPress={() => open('guests')} />;
    }
  };

  return (
    <HeldSpot ref={spotRef} buttonRef={resumeRef} style={styles.cards}>
      <View style={styles.top}>
        <StageCover event={event} layout={layout} statusRef={statusRef} />
        {dated}
        {(phone || !off) && standing}
        {event.figures.length > 0 && (
          <FiguresCard
            figures={event.figures}
            phone={phone}
            pairs={phone && stage === 'planning'}
            open={open}
          />
        )}
      </View>
      {phone ? (
        page.phone.map(section)
      ) : (
        <View style={[styles.columns, across && styles.columnsAcross]}>
          <View style={[styles.column, across && styles.wide]}>{page.left.map(section)}</View>
          <View style={[styles.column, across && styles.narrow]}>{page.right.map(section)}</View>
        </View>
      )}
      <DoorsCard event={event} across={across} open={openDoor} />
    </HeldSpot>
  );
}

const SHAPES = {
  phone: { cover: 145, figures: 78, doors: null },
  portrait: { cover: 124, figures: 89, doors: 240 },
  landscape: { cover: 92, figures: 89, doors: 108 },
} as const;

const SHAPE_ROWS = [
  [
    [62, 44],
    [70, 36],
    [48, 30],
  ],
  [
    [56, 40],
    [66, 34],
  ],
] as const;

function Loading() {
  const { layout } = useShell();
  const across = layout === 'landscape';
  const shape = SHAPES[layout];
  const cards = SHAPE_ROWS.map((rows, index) => (
    <View key={index} style={styles.shapeCard}>
      <View style={[styles.shape, styles.shapeTitle]} />
      {rows.map(([title, line]) => (
        <View key={title} style={styles.shapeRow}>
          <View style={[styles.shape, styles.shapeDisc]} />
          <View style={styles.shapeLines}>
            <View style={[styles.shape, styles.shapeWords, { width: `${title}%` }]} />
            <View style={[styles.shape, styles.shapeLine, { width: `${line}%` }]} />
          </View>
        </View>
      ))}
    </View>
  ));

  const top = (
    <>
      <View style={[styles.shape, styles.shapeCover, { height: shape.cover }]} />
      <View style={[styles.shape, styles.shapeBand, { height: shape.figures }]} />
    </>
  );

  return (
    <ReadOut words={WORDS.loading}>
      <View style={styles.cards} accessible accessibilityLabel={WORDS.loading}>
        {layout === 'phone' ? (
          <>
            {top}
            {cards}
          </>
        ) : (
          <>
            <View style={styles.top}>{top}</View>
            <View style={[styles.columns, across && styles.columnsAcross]}>
              <View style={[styles.column, across && styles.wide]}>{cards[0]}</View>
              <View style={[styles.column, across && styles.narrow]}>{cards[1]}</View>
            </View>
          </>
        )}
        {shape.doors != null && (
          <View style={[styles.shape, styles.shapeBand, { height: shape.doors }]} />
        )}
      </View>
    </ReadOut>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const { layout } = useShell();

  return (
    <ReadOut
      words={WORDS.failed}
      style={[styles.failedAt, layout !== 'phone' && styles.failedOnTablet]}
    >
      <PlainCard radius={BOARD.radiusFailed} testID="demo.overviewStages.failed">
        <View style={styles.failed}>
          <JewelDisc jewel="ruby" glyph="failed" size={48} glyphSize={24} />
          <Words
            size={17}
            line={1.4}
            weight="semibold"
            accessible
            textBreakStrategy="balanced"
            style={styles.centred}
          >
            {WORDS.failed}
          </Words>
          <View style={styles.failedButton}>
            <JewelButton label="Try again" glyph="refresh" onPress={onRetry} />
          </View>
        </View>
      </PlainCard>
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  behind: { flex: 1 },
  outside: { flex: 1, alignItems: 'center', backgroundColor: tokens.colorBorder },
  window: { overflow: 'hidden' },
  cards: { gap: BOARD.gapCards },
  top: { gap: BOARD.gapTop },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXxl },
  columnsAcross: { gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0, gap: BOARD.gapCards },
  wide: { flex: 495 },
  narrow: { flex: 359 },
  shape: { backgroundColor: BOARD.colorHairline },
  shapeCover: { borderRadius: BOARD.radiusCover },
  shapeBand: { borderRadius: BOARD.radiusCard },
  shapeCard: {
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceSm,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
  },
  shapeTitle: { width: '38%', height: 16, borderRadius: 8 },
  shapeRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  shapeDisc: { width: 28, height: 28, borderRadius: 14 },
  shapeLines: { flex: 1, gap: 7 },
  shapeWords: { height: 12, borderRadius: 6 },
  shapeLine: { height: 10, borderRadius: 5 },
  failedAt: { marginTop: 96 },
  failedOnTablet: { alignSelf: 'center', width: 440 },
  failed: {
    alignItems: 'center',
    gap: tokens.spacePillEnd,
    paddingTop: tokens.space4xl,
    paddingHorizontal: 22,
    paddingBottom: 22,
  },
  failedButton: { alignSelf: 'stretch' },
  centred: { textAlign: 'center' },
});

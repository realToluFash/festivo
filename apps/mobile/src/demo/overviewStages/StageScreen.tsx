import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type Href, router } from 'expo-router';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReadOut, useAnnounce } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { EditScreen } from '../events/EventEdits.tsx';
import type { EditPart } from '../events/EventsModel.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { reachOf } from '../events/MakeLive.ts';
import { MakeLiveAsk, useMakeLive } from '../events/MakeLiveAsk.tsx';
import { replyBySaved } from '../events/ReplyBy.ts';
import { EventsShell } from '../events/Route.tsx';
import { refusedWords, undoneWords } from '../whosHere/WhosHereModel.ts';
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
import { StageCoverPanel } from './StageCoverPanel.tsx';
import { DoorsCard, GuestsCard } from './StageDoors.tsx';
import { StageFrame } from './StageFrame.tsx';
import { Grown, JewelDisc, Words } from './StageMarks.tsx';
import { StageToast } from './StageToast.tsx';
import { type CoverPanel, coverChanges, coverPanelOf, moveWords } from './overviewStagesPanel.ts';
import {
  type Door,
  SECTIONS,
  type Section,
  type StageState,
  WORDS,
  cover,
  coveredWords,
  nameOf,
  doorHref,
  hrefOf,
  largerTextGrowth,
  undoCover,
} from './overviewStagesRules.ts';
import {
  ASKED,
  type BarStart,
  COVERING,
  type StageSample,
  VIEWER,
  VIEWER_LOOKING,
  retried,
  shownSample,
  staged,
  wentLive,
} from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';
import { type Seen, arrive, keepVisit, kept, visitNow } from './overviewStagesVisit.ts';

export function OverviewStagesScreen({
  state,
  atEnd,
  event,
}: {
  state: StageState;
  atEnd: boolean;
  event: string | null;
}) {
  return <Arrived key={`${state}:${event ?? ''}`} state={state} atEnd={atEnd} event={event} />;
}

function Arrived({
  state,
  atEnd,
  event,
}: {
  state: StageState;
  atEnd: boolean;
  event: string | null;
}) {
  const [{ seen, fresh }] = useState(() => arrive(state, event));
  const page = <Page seen={seen} fresh={fresh} atEnd={atEnd} />;

  return seen.told.reader === VIEWER ? (
    <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
  ) : (
    <EventsShell>{page}</EventsShell>
  );
}

const FORMS: readonly EditPart[] = ['dates', 'hosts', 'venue', 'replyBy'];

interface Covering {
  panel: CoverPanel;
  chosen: string | null;
  open: boolean;
  round: number;
}

function Page({ seen, fresh, atEnd }: { seen: Seen; fresh: boolean; atEnd: boolean }) {
  const { state } = seen;
  const id = seen.told.event.id;
  const { layout, tell } = useShell();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const say = useAnnounce();
  const coverOpener = useRef<ViewInstance | null>(null);
  const formOpener = useRef<ViewInstance | null>(null);
  const askOpener = useRef<ViewInstance | null>(null);
  const [told, setTold] = useState(seen.told);
  const [bar, setBar] = useState<BarStart | null>(seen.bar);
  const [barHeight, setBarHeight] = useState<number | null>(null);
  const [loads, setLoads] = useState(0);
  const [fromTop, setFromTop] = useState(0);
  const [covering, setCovering] = useState<Covering | null>(() => {
    const start = fresh ? COVERING[state] : undefined;
    const { staff, now: at, event: about } = seen.told;
    const panel = start == null ? null : coverPanelOf(staff, start.station, at, about.timeZone);

    return panel == null ? null : { panel, chosen: start?.chosen ?? null, open: true, round: 0 };
  });
  const [form, setForm] = useState<{ part: EditPart; round: number; open: boolean } | null>(null);
  const event = useMemo(() => staged(told), [told]);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const shown = useMemo(() => shownSample(told), [told]);
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const reach = reachOf(null, told.event);
  const live = useMakeLive(fresh ? (ASKED[state] ?? null) : null, reach, (host) => {
    setTold((draft) =>
      wentLive(host == null ? draft : { ...draft, event: { ...draft.event, hosts: [host] } }),
    );
    setFromTop((times) => times + 1);
    tell(WORDS.madeLive);
  });
  const phone = layout === 'phone';
  const loaded = told.load === 'loaded';
  const connected = told.offlineAsOf == null;

  useEffect(() => {
    keepVisit(kept(visitNow(), id, { told, bar }));
  }, [id, told, bar]);

  const openForm = (part: EditPart) =>
    setForm((last) => ({ part, round: (last?.round ?? 0) + 1, open: true }));
  const closeForm = () => setForm((last) => (last == null ? null : { ...last, open: false }));
  const open: Open = (to, from = null) => {
    const part = FORMS.find((one) => one === to);
    if (part != null) {
      formOpener.current = from;
      openForm(part);
    } else if (to === 'makeLive') {
      askOpener.current = from;
      live.open(told.event.hosts.length === 0);
    } else router.push(hrefOf(to, told.serviceDemo, id) as Href);
  };
  const saved = (next: SampleEvent, moved?: string) => {
    setTold((last) => ({ ...last, event: next, replyBy: moved ?? last.replyBy }));
    closeForm();
    tell(moved == null ? WORDS.saved : replyBySaved(moved, next.timeZone, locale, now));
  };
  const savedReplyBy = (date: string | null) => {
    setTold((last) => ({ ...last, replyBy: date }));
    closeForm();
    tell(replyBySaved(date, told.event.timeZone, locale, now));
  };
  const onRetry = () => {
    setTold(retried);
    setLoads((count) => count + 1);
  };

  const onCover = (station: string) => {
    const panel = coverPanelOf(told.staff, station, told.now, event.zone);
    if (panel != null)
      setCovering((last) => ({ panel, chosen: null, open: true, round: (last?.round ?? 0) + 1 }));
  };
  const closeCover = () => setCovering((last) => (last == null ? null : { ...last, open: false }));
  const moved = () => {
    if (covering?.chosen == null || !connected) return;
    const { station } = covering.panel;
    const move = cover(told.staff, covering.chosen, station, told.now);
    if (move == null) return;
    const name = nameOf(told.staff, covering.chosen);
    closeCover();
    setTold({ ...told, staff: move.staff });
    setBar({
      words: coveredWords(name.seen, station),
      heard: coveredWords(name.heard, station),
      move: move.move,
      since: null,
    });
  };
  const closeBar = () => {
    setBar(null);
    setBarHeight(null);
  };
  const undo = () => {
    const move = bar?.move;
    if (bar == null || move == null) return;
    const answer = undoCover(bar.since ?? told.staff, move);
    const name = nameOf(answer.staff, move.id);
    setTold({ ...told, staff: answer.staff });
    if (answer.refused == null) {
      closeBar();
      say(undoneWords(name.heard, move.from));
    } else
      setBar({
        words: refusedWords(answer.refused, name.seen),
        heard: refusedWords(answer.refused, name.heard),
        move: null,
        since: null,
      });
  };

  const barBottom = phone
    ? tabBarFoot(insets.bottom) + PHONE_TAB_BAR + tokens.spaceLg
    : Math.max(insets.bottom, tokens.space3xl);

  return (
    <Grown.Provider value={told.largerText ? largerTextGrowth(fontScale) : 1}>
      <StageFrame
        event={event}
        shown={shown}
        now={now}
        atEnd={atEnd}
        loading={!loaded}
        loads={loads}
        covered={loaded}
        onRetry={onRetry}
        open={open}
        barTop={bar == null || barHeight == null ? null : barBottom + barHeight}
        fromTop={fromTop}
        bar={
          bar != null && (
            <StageToast
              words={bar.words}
              {...(bar.heard == null ? {} : { heard: bar.heard })}
              onUndo={bar.move == null ? null : undo}
              onClose={closeBar}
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
            onCover={onCover}
            onRetry={onRetry}
            coverRef={coverOpener}
          />
        )}
      </StageFrame>
      {form != null && (
        <EditScreen
          key={`${form.part}:${form.round}`}
          part={form.part}
          open={form.open}
          event={told.event}
          start={null}
          locale={locale}
          opener={formOpener}
          onClose={closeForm}
          onSaved={saved}
          replyBy={told.replyBy}
          now={now}
          onReplyBy={savedReplyBy}
        />
      )}
      <MakeLiveAsk
        live={live.s}
        reach={reach}
        reminders={0}
        missed={0}
        whatsApp={{ reminders: 0, missed: 0 }}
        name={told.event.name}
        hosts={told.event.hosts}
        opener={askOpener}
        onKeep={live.keep}
        onConfirm={live.confirm}
        onTyped={live.typed}
        onSend={live.send}
        onChangeDates={() => {
          // The question gives way to the form, so only the form hands focus back, to what opened the question.
          formOpener.current = askOpener.current;
          askOpener.current = null;
          live.keep();
          openForm('dates');
        }}
      />
      {covering != null && (
        <StageCoverPanel
          key={covering.round}
          open={covering.open}
          panel={covering.panel}
          chosen={covering.chosen}
          changes={
            covering.open
              ? coverChanges(told.staff, covering.panel.station, covering.chosen, told.now)
              : []
          }
          move={moveWords(told.staff, covering.panel.station, covering.chosen)}
          connected={connected}
          opener={coverOpener}
          onChoose={(chosen) => setCovering({ ...covering, chosen })}
          onMove={moved}
          onClose={closeCover}
        />
      )}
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
}: {
  state: StageState;
  event: StageSample;
  allOpen: boolean;
  onAll: () => void;
  open: Open;
  onCover: (station: string) => void;
  onRetry: () => void;
  coverRef: RefObject<ViewInstance | null>;
}) {
  const { layout } = useShell();
  const phone = layout === 'phone';
  const across = layout === 'landscape';
  const { stage } = event;
  const openDoor = (door: Door) => router.push(doorHref(door, state) as Href);
  const page = SECTIONS[stage];

  const section = (key: Section) => {
    switch (key) {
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
        return <WentCard key={key} open={open} />;
      case 'coming':
        return <ComingUpCard key={key} event={event} open={open} />;
      case 'guests':
        return <GuestsCard key={key} guests={event.guests} onPress={() => open('guests')} />;
    }
  };

  return (
    <View style={styles.cards}>
      <View style={styles.top}>
        <StageCover event={event} layout={layout} />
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
    </View>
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

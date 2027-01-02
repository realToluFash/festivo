import { wallOf } from '@soirely/domain';
import { useLocalSearchParams } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { stacksOnTablet } from '../../layout/textSize.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NameOrBack } from '../../components/SettingsParts.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { goBack } from '../DemoScreen.tsx';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { BellRow, EventBellAt, EventFrame } from '../events/EventFrame.tsx';
import { type Shown, clockOf, shownEvent } from '../events/EventsModel.ts';
import { type AreaKey, sampleEvent } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { FrameLanguage } from '../events/frameLanguage.ts';
import { EventsShell } from '../events/Route.tsx';
import { NW } from '../night/nightModel.ts';
import { RUN_NOW, RUN_SHOWN, toArea } from '../night/NightScreen.tsx';
import { stacks } from '../overviewStages/overviewStagesFit.ts';
import { hiddenArea } from '../overviewStages/overviewStagesRules.ts';
import { shownSample } from '../overviewStages/overviewStagesSample.ts';
import { openEvent } from '../overviewStages/overviewStagesVisit.ts';
import { useBehind, useLanguageUnder } from '../overviewStages/useBehind.ts';
import { useEventWays, useToGuests } from '../overviewStages/useEventWays.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { Glyph } from '../queue/QueueParts.tsx';
import { type HomeRun, type HomeRunLink, homeRunOf } from '../todayHome/homeRun.ts';
import {
  type Answer,
  type Figure,
  type Row,
  type Run,
  type RunItem,
  type TrackView,
  RUN_EVENT,
  RW,
  answerTo,
  figureSaid,
  figureWords,
  finishItem,
  isOver,
  lengthAndOwner,
  nextLine,
  ownerWords,
  ranLine,
  later,
  runAt,
  startItem,
  trackView,
} from './runViewModel.ts';

const UNDER_WAY = { event: RUN_SHOWN, now: RUN_NOW };
const ENDED_NOW = clockOf('finished');
const ENDED = { event: shownEvent(sampleEvent(RUN_EVENT)!, ENDED_NOW), now: ENDED_NOW };

const PATHS = {
  tick: ['M20 6 9 17l-5-5'],
  clock: ['M12 7v5l3 2'],
  arrow: ['M5 12h14', 'm13 6 6 6-6 6'],
  strike: ['M5.6 18.4 18.4 5.6'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  warn: [
    'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    'M12 9v4',
    'M12 17h.01',
  ],
} as const;

const MARK = {
  now: { paths: PATHS.arrow, word: RW.now },
  done: { paths: PATHS.tick, word: RW.done },
  skipped: { paths: PATHS.strike, word: RW.skipped },
} as const;

export function RunViewRoute() {
  const params = useLocalSearchParams<
    { state?: string; as?: string; words?: string } & HomeRunLink
  >();
  const manage = params.as !== 'reader';
  const today = homeRunOf(params);
  const language = useLanguageUnder(params.words);
  const { event, state } = params;

  return (
    <EventsShell>
      <FrameLanguage.Provider value={language}>
        {today == null && state == null && event != null ? (
          <RunOfEvent key={event} id={event} manage={manage} language={language} />
        ) : (
          <RunViewBody
            key={`${state ?? ''}|${manage}|${params.today ?? ''}|${params.at ?? ''}`}
            first={today?.run ?? runAt(state)}
            today={today}
            manage={manage}
          />
        )}
      </FrameLanguage.Provider>
    </EventsShell>
  );
}

/** The Run view from an event's Schedule: the frame keeps the event as it stands there, its opener and its other areas (sc-190507). */
function RunOfEvent({ id, manage, language }: { id: string; manage: boolean; language: Language }) {
  const [seen] = useState(() => openEvent(id));
  const { told } = seen;
  const ways = useEventWays(seen, language);
  const toGuests = useToGuests(told);
  const bell = useStageBell(id);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const event = useMemo(() => shownSample(told), [told]);
  const [first] = useState(() =>
    now < new Date(told.event.startsAt)
      ? runAt('notStarted', wallOf(now.getTime(), told.event.timeZone).time)
      : runAt(null),
  );
  const onArea = (area: AreaKey) => {
    if (area === 'schedule') goBack();
    else if (area === 'guests') toGuests();
    else ways[AREA_WORDS[area]]?.();
  };

  return (
    <EventBellAt.Provider value={bell}>
      <RunViewBody
        first={first}
        today={null}
        manage={manage}
        inEvent={{
          event,
          now,
          onArea,
          without: hiddenArea(told.reader),
        }}
      />
    </EventBellAt.Provider>
  );
}

interface InEvent {
  event: Shown;
  now: Date;
  onArea: (area: AreaKey) => void;
  without: AreaKey | undefined;
}

function RunViewBody({
  first,
  today,
  manage,
  inEvent = null,
}: {
  first: Run;
  /** What Today had when it opened this, with no page of the event's between the two. */
  today: HomeRun | null;
  manage: boolean;
  /** The event whose Schedule opened this. */
  inEvent?: InEvent | null;
}) {
  const insets = useSafeAreaInsets();
  const { kind, width } = useLayout();
  const [run, setRun] = useState(first);
  const [trackId, setTrackId] = useState(first.tracks[0]?.id ?? '');
  const views = run.tracks.map((track) => trackView(track, run.clock));
  const [more, setMore] = useState(false);
  const behind = useBehind();
  const { event, now } = inEvent ?? today ?? (run.erased ? ENDED : UNDER_WAY);
  const onArea = (area: AreaKey) => {
    if (inEvent != null) inEvent.onArea(area);
    else if (today == null || area !== 'schedule') toArea(area);
  };
  const phone = kind === 'phone';
  const { fontScale } = useWindowDimensions();
  const large = phone ? stacks(fontScale) : stacksOnTablet(Platform.OS, fontScale);
  const bottom = phone
    ? Math.max(insets.bottom - tokens.spaceXxs, tokens.spaceLg) + PHONE_TAB_BAR + tokens.space4xl
    : insets.bottom + tokens.space4xl;

  useReadOut(views.map((view) => trackSaid(view, run.erased)).join('. '), {
    quietAtMount: true,
  });

  const reduced = useReducedMotion();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const nowCard = useRef<ViewInstance>(null);
  const answerLine = useRef<ViewInstance>(null);
  const act = (next: Run, track: string, item: string) => {
    setRun(next);
    setAnswer(answerTo(next, track, item));
  };
  const start = (track: string, item: string) => act(startItem(run, track, item), track, item);
  const finish = (track: string, item: string) => act(finishItem(run, track, item), track, item);

  const showAnswer = useEffectEvent(() => {
    const content = scroll.current?.getInnerViewRef();
    if (!large || content == null) return;
    nowCard.current?.measureLayout(content, (_x, y) =>
      scroll.current?.scrollTo({ y: Math.max(0, y - tokens.spaceLg), animated: !reduced }),
    );
    moveScreenReaderFocus(answerLine.current);
  });

  useEffect(() => {
    if (answer != null) showAnswer();
  }, [answer]);

  return (
    <EventFrame
      event={event}
      now={now}
      area="schedule"
      onArea={onArea}
      more={more}
      onMore={setMore}
      fill
      without={inEvent?.without}
      {...(today == null && inEvent == null ? {} : { behind })}
      {...(today == null && {
        phoneBack: { label: NW.backToEvent, onPress: goBack, plain: true },
      })}
    >
      <ScrollView
        ref={scroll}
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
        {!phone && today == null && (
          <NameOrBack place={null} plain={NW.backToEvent} onPress={goBack} testID="run.back" />
        )}
        <View style={[styles.top, phone && styles.topPhone]}>
          <BellRow>
            <Text size={28} weight="bold" accessibilityRole="header">
              {RW.title}
            </Text>
          </BellRow>
          {!run.erased && (
            <View style={[styles.head, large && styles.stack]} testID="run.head">
              <Text size={15} style={[styles.secondary, !large && styles.grow]}>
                {RW.sub}
              </Text>
              <View style={styles.clock}>
                <Glyph paths={PATHS.clock} ink={tokens.colorInk} side={16} circle />
                <Text size={14} weight="semibold" style={[styles.num, styles.shrink]}>
                  Now {run.clock}
                </Text>
              </View>
            </View>
          )}
        </View>
        {!manage && (
          <View style={styles.lock}>
            <Glyph paths={PATHS.lock} ink={tokens.colorInkSecondary} side={16} />
            <Text size={14} style={[styles.secondary, styles.grow]}>
              {RW.lock}
            </Text>
          </View>
        )}
        {run.refused != null && !large && (
          <Text
            size={15}
            weight="semibold"
            style={styles.attention}
            accessibilityRole="alert"
            testID="run.refused"
          >
            {run.refused}
          </Text>
        )}
        {!run.erased && (
          <DemoOnly title={RW.demoOnly}>
            <SecondaryButton
              label={RW.later}
              onPress={() => setRun(later(run, 5))}
              testID="run.later"
            />
          </DemoOnly>
        )}
        {phone || large ? (
          <StackedTrack
            phone={phone}
            large={large}
            answer={large ? answer : null}
            nowCard={nowCard}
            answerLine={answerLine}
            views={views}
            erased={run.erased}
            trackId={trackId}
            onTrack={setTrackId}
            manage={manage}
            onStart={start}
            onFinish={finish}
          />
        ) : (
          views.map((view) => (
            <TabletTrack
              key={view.track.id}
              view={view}
              erased={run.erased}
              ownerUnder={manage && width < OWNER_BESIDE_MIN_WIDTH}
              manage={manage}
              onStart={(item) => start(view.track.id, item)}
              onFinish={(item) => finish(view.track.id, item)}
            />
          ))
        )}
      </ScrollView>
    </EventFrame>
  );
}

function FigureMark({ figure }: { figure: Figure }) {
  const look =
    figure.kind === 'behind'
      ? styles.figureBehind
      : figure.kind === 'last'
        ? styles.figureLast
        : styles.figureOn;
  const ink =
    figure.kind === 'behind'
      ? tokens.colorAttentionText
      : figure.kind === 'last'
        ? tokens.colorAccentText
        : tokens.colorInkOnDark;

  return (
    <View style={[styles.figure, look]}>
      <Glyph
        paths={
          figure.kind === 'behind' ? PATHS.clock : figure.kind === 'last' ? PATHS.arrow : PATHS.tick
        }
        ink={ink}
        side={14}
        circle={figure.kind === 'behind'}
      />
      <Text size={14} weight="semibold" style={[styles.num, styles.shrink, { color: ink }]}>
        {figureWords(figure)}
      </Text>
    </View>
  );
}

/** An event whose names are erased ended long ago, so its tracks are not on time, behind or on their last item. */
function trackSaid(view: TrackView, erased: boolean): string {
  return erased && view.figure.kind !== 'done'
    ? view.track.name
    : figureSaid(view.track.name, view.figure);
}

function TrackTop({
  view,
  erased,
  large = false,
}: {
  view: TrackView;
  erased: boolean;
  large?: boolean;
}) {
  return (
    <>
      <View
        style={[styles.trackTop, large && styles.stack]}
        accessible
        accessibilityLabel={trackSaid(view, erased)}
      >
        <Text size={20} weight="bold" accessibilityRole="header" style={!large && styles.grow}>
          {view.track.name}
        </Text>
        {!erased && view.figure.kind !== 'done' && <FigureMark figure={view.figure} />}
      </View>
      {view.collisions.map((words) => (
        <View key={words} style={styles.collision}>
          <Glyph paths={PATHS.warn} ink={tokens.colorAttentionText} side={16} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.attention]}>
            {words}
          </Text>
        </View>
      ))}
    </>
  );
}

function TabletTrack({
  view,
  erased,
  ownerUnder,
  manage,
  onStart,
  onFinish,
}: {
  view: TrackView;
  erased: boolean;
  ownerUnder: boolean;
  manage: boolean;
  onStart: (id: string) => void;
  onFinish: (id: string) => void;
}) {
  return (
    <View style={styles.card}>
      <TrackTop view={view} erased={erased} />
      <View
        style={styles.tableHead}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {RW.columns.slice(0, ownerUnder ? 3 : 4).map((column, index) => (
          <Text
            key={column}
            accessible={false}
            size={12}
            weight="semibold"
            style={[styles.secondary, COLUMN[index] ?? styles.grow]}
          >
            {erased && index === 3 ? RW.role : column}
          </Text>
        ))}
        {manage && <View style={styles.actCol} />}
      </View>
      {view.rows.map((row) => (
        <TableRow
          key={row.item.id}
          row={row}
          ownerUnder={ownerUnder}
          manage={manage}
          onStart={onStart}
          onFinish={onFinish}
        />
      ))}
      {(!erased || view.figure.kind === 'done') && (
        <Text size={14} style={[styles.secondary, styles.nextLine]}>
          {nextLine(view, manage)}
        </Text>
      )}
    </View>
  );
}

function TableRow({
  row,
  ownerUnder,
  manage,
  onStart,
  onFinish,
}: {
  row: Row;
  ownerUnder: boolean;
  manage: boolean;
  onStart: (id: string) => void;
  onFinish: (id: string) => void;
}) {
  const { item, second } = row;
  const owner = ownerWords(item);
  const unowned = item.owner == null && !item.ownerErased;

  return (
    <View style={[styles.row, item.phase === 'now' && styles.rowNow]}>
      <View style={styles.startsCol} accessible accessibilityLabel={startsSaid(row)}>
        <Text size={16} weight="semibold" style={[styles.num, isOver(item) && styles.secondary]}>
          {item.planned}
        </Text>
        {second != null && <Second second={second} size={13} />}
      </View>
      <Text size={14} style={[styles.lastsCol, item.length == null ? styles.none : styles.num]}>
        {row.lasts}
      </Text>
      <View style={styles.grow}>
        <ItemLine item={item} />
        {row.before != null && (
          <Text size={13} style={styles.secondary}>
            {row.before}
          </Text>
        )}
        {ownerUnder && owner != null && (
          <Text size={14} style={unowned ? styles.none : styles.secondary}>
            {owner}
          </Text>
        )}
      </View>
      {!ownerUnder && (
        <Text size={14} style={[styles.ownerCol, unowned && styles.none]}>
          {owner}
        </Text>
      )}
      {manage && (
        <View style={styles.actCol}>
          <View>
            <Act item={item} room={ACT_WIDTH} onStart={onStart} onFinish={onFinish} />
          </View>
        </View>
      )}
    </View>
  );
}

function startsSaid({ item, second }: Row): string {
  return second == null
    ? `Planned ${item.planned}`
    : `Planned ${item.planned}, ${second.kind === 'expected' ? 'about' : 'started'} ${second.time}`;
}

function Second({ second, size }: { second: NonNullable<Row['second']>; size: 12 | 13 }) {
  return (
    <Text
      size={size}
      numberOfLines={1}
      weight="semibold"
      style={[styles.num, second.kind === 'expected' ? styles.attention : styles.secondary]}
    >
      {second.kind === 'expected' ? 'about' : 'started'} {second.time}
    </Text>
  );
}

function ItemLine({ item }: { item: RunItem }) {
  return (
    <View style={styles.itemLine}>
      <Text size={16} weight="semibold" style={isOver(item) && styles.secondary}>
        {item.title}
      </Text>
      {item.phase !== 'waiting' && (
        <View style={[styles.tag, item.phase === 'now' && styles.tagNow]}>
          <Glyph
            paths={MARK[item.phase].paths}
            ink={isOver(item) ? tokens.colorInkSecondary : tokens.colorAccentText}
            side={12}
            circle={item.phase === 'skipped'}
          />
          <Text
            size={12}
            weight="semibold"
            style={isOver(item) ? styles.secondary : styles.accentText}
          >
            {MARK[item.phase].word}
          </Text>
        </View>
      )}
      {item.fixed && (
        <View style={[styles.tag, styles.tagFixed]}>
          <Glyph paths={PATHS.lock} ink={tokens.colorInkSecondary} side={12} />
          <Text size={12} weight="semibold" style={styles.secondary}>
            {RW.fixed}
          </Text>
        </View>
      )}
    </View>
  );
}

function Act({
  item,
  room,
  onStart,
  onFinish,
}: {
  item: RunItem;
  room?: number;
  onStart: (id: string) => void;
  onFinish: (id: string) => void;
}) {
  if (item.phase === 'waiting')
    return (
      <SecondaryButton
        label={RW.start}
        accessibilityLabel={`${RW.start} ${item.title}`}
        room={room}
        onPress={() => onStart(item.id)}
        testID={`run.start.${item.id}`}
      />
    );
  if (item.phase === 'now')
    return (
      <PrimaryButton
        label={RW.finish}
        accessibilityLabel={`${RW.finish} ${item.title}`}
        onPress={() => onFinish(item.id)}
        testID={`run.finish.${item.id}`}
      />
    );

  return null;
}

function AnswerLine({ answer, at }: { answer: Answer; at: RefObject<ViewInstance | null> }) {
  return (
    <View
      ref={at}
      style={styles.answer}
      accessible
      accessibilityLabel={answer.words}
      testID="run.answer"
    >
      <Glyph
        paths={answer.refused ? PATHS.warn : PATHS.tick}
        ink={answer.refused ? tokens.colorAttentionText : tokens.colorAccentText}
        side={16}
      />
      <Text
        size={15}
        weight="semibold"
        style={[styles.grow, answer.refused ? styles.attention : styles.accentText]}
      >
        {answer.words}
      </Text>
    </View>
  );
}

function StackedTrack({
  phone,
  large,
  answer,
  nowCard,
  answerLine,
  views,
  erased,
  trackId,
  onTrack,
  manage,
  onStart,
  onFinish,
}: {
  phone: boolean;
  /** At the large text sizes, where on a tablet it stands in for the table and so keeps all the table shows (sc-210940). */
  large: boolean;
  answer: Answer | null;
  nowCard: RefObject<ViewInstance | null>;
  answerLine: RefObject<ViewInstance | null>;
  views: readonly TrackView[];
  erased: boolean;
  trackId: string;
  onTrack: (id: string) => void;
  manage: boolean;
  onStart: (track: string, item: string) => void;
  onFinish: (track: string, item: string) => void;
}) {
  const view = views.find((one) => one.track.id === trackId) ?? views[0];

  if (view == null) return null;

  const id = view.track.id;

  return (
    <>
      {views.length > 1 && (
        <View
          style={[styles.segments, large && styles.segmentsStacked]}
          accessibilityRole="tablist"
        >
          {views.map((one) => (
            <Pressable
              key={one.track.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: one.track.id === id }}
              onPress={() => onTrack(one.track.id)}
              style={[
                styles.segment,
                large && styles.segmentStacked,
                one.track.id === id && styles.segmentOn,
              ]}
              testID={`run.track.${one.track.id}`}
            >
              <Text
                size={15}
                weight="semibold"
                style={one.track.id === id ? styles.accentText : styles.secondary}
              >
                {one.track.name}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.card}>
        <TrackTop view={view} erased={erased} large={large} />
      </View>
      <View ref={nowCard} style={styles.card}>
        <Text size={13} weight="semibold" style={styles.secondary}>
          {RW.now.toUpperCase()}
        </Text>
        {answer?.track === id && <AnswerLine answer={answer} at={answerLine} />}
        {view.now.length === 0 ? (
          <Text size={18} weight="semibold" style={styles.secondary}>
            {view.figure.kind === 'done' ? RW.allDone : RW.nothingNow}
          </Text>
        ) : (
          view.now.map(({ item, before }, index) => (
            <View key={item.id} style={[styles.nowItem, index > 0 && styles.nowAlso]}>
              <ItemLine item={item} />
              <Text size={14} style={styles.secondary}>
                {ranLine(item)}
              </Text>
              {before != null && (
                <Text size={14} style={styles.secondary}>
                  {before}
                </Text>
              )}
              {ownerWords(item) != null && (
                <Text
                  size={14}
                  style={item.owner == null && !item.ownerErased ? styles.none : styles.secondary}
                >
                  {ownerWords(item)}
                </Text>
              )}
              {manage && (
                <Act item={item} onStart={() => undefined} onFinish={(one) => onFinish(id, one)} />
              )}
            </View>
          ))
        )}
      </View>
      {view.next != null && (
        <View style={styles.card}>
          <Text size={13} weight="semibold" style={styles.secondary}>
            {RW.next.toUpperCase()}
          </Text>
          <ItemLine item={view.next.item} />
          <View style={styles.itemLine}>
            <Text size={16} weight="semibold" style={styles.num}>
              {view.next.item.planned}
            </Text>
            {view.next.expected !== view.next.item.planned && (
              <Text size={16} weight="semibold" style={[styles.num, styles.attention]}>
                {`→ about ${view.next.expected}`}
              </Text>
            )}
          </View>
          <Text size={14} style={styles.secondary}>
            {lengthAndOwner(view.next.item)}
          </Text>
          {manage && (
            <Act
              item={view.next.item}
              onStart={(item) => onStart(id, item)}
              onFinish={() => undefined}
            />
          )}
        </View>
      )}
      {view.figure.kind !== 'done' && (
        <View style={styles.card}>
          <Text size={13} weight="semibold" style={styles.secondary}>
            {RW.then.toUpperCase()}
          </Text>
          {view.then.length === 0 ? (
            <Text size={15} style={styles.secondary}>
              {RW.nothingThen}
            </Text>
          ) : (
            view.then.map((row) =>
              large ? (
                <LargeRow key={row.item.id} row={row} withOwner={!phone}>
                  {manage && !phone && (
                    <Act
                      item={row.item}
                      onStart={(item) => onStart(id, item)}
                      onFinish={() => undefined}
                    />
                  )}
                </LargeRow>
              ) : (
                <View key={row.item.id} style={styles.thenRow}>
                  <View style={styles.thenTime} accessible accessibilityLabel={startsSaid(row)}>
                    <Text size={15} weight="semibold" style={styles.num}>
                      {row.item.planned}
                    </Text>
                    {row.second != null && <Second second={row.second} size={12} />}
                  </View>
                  <View style={styles.grow}>
                    <ItemLine item={row.item} />
                    <Text
                      size={13}
                      style={row.item.length == null ? styles.none : styles.secondary}
                    >
                      {row.lasts}
                    </Text>
                  </View>
                </View>
              ),
            )
          )}
        </View>
      )}
      {large && !phone && view.over.length > 0 && (
        <View style={styles.card} testID="run.over">
          <Text size={13} weight="semibold" style={styles.secondary}>
            {RW.over.toUpperCase()}
          </Text>
          {view.over.map((row) => (
            <LargeRow key={row.item.id} row={row} withOwner />
          ))}
        </View>
      )}
    </>
  );
}

/** One item of Later, or of Done and skipped, at the large text sizes: every line has the card's whole width. */
function LargeRow({
  row,
  withOwner,
  children,
}: {
  row: Row;
  /** A phone's Later names no owner at the usual size, so it names none here. */
  withOwner: boolean;
  children?: ReactNode;
}) {
  const { item, second, before } = row;
  const owner = withOwner ? ownerWords(item) : null;

  return (
    <View style={styles.largeRow}>
      <ItemLine item={item} />
      {isOver(item) ? (
        <Text size={14} style={[styles.num, styles.secondary]}>
          {ranLine(item)}
        </Text>
      ) : (
        <>
          <View style={styles.itemLine} accessible accessibilityLabel={startsSaid(row)}>
            <Text size={16} weight="semibold" style={styles.num}>
              {item.planned}
            </Text>
            {second != null && (
              <Text size={16} weight="semibold" style={[styles.num, styles.attention]}>
                {`→ about ${second.time}`}
              </Text>
            )}
          </View>
          <Text size={14} style={item.length == null ? styles.none : styles.secondary}>
            {row.lasts}
          </Text>
        </>
      )}
      {before != null && (
        <Text size={14} style={styles.secondary}>
          {before}
        </Text>
      )}
      {owner != null && (
        <Text
          size={14}
          style={item.owner == null && !item.ownerErased ? styles.none : styles.secondary}
        >
          {owner}
        </Text>
      )}
      {children}
    </View>
  );
}

/** Holds Commencer, the widest Start, whole at the largest text below the accessibility sizes. */
const ACT_WIDTH = 148;

/** An iPad mini on its side: any narrower, and the owner's column beside the buttons leaves titles too little room. */
const OWNER_BESIDE_MIN_WIDTH = 1133;

const styles = StyleSheet.create({
  body: { gap: tokens.spaceLg },
  bodyPhone: { paddingHorizontal: tokens.spaceLg },
  bodyTablet: { paddingHorizontal: tokens.space3xl },
  bodyUpright: { paddingHorizontal: tokens.space5xl },
  top: { gap: tokens.spaceSm },
  topPhone: { paddingHorizontal: tokens.spaceSm },
  accentText: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  none: { color: tokens.colorInkSecondary, fontStyle: 'italic' },
  num: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceMd,
    minHeight: tokens.sizePill,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
  },
  trackTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: tokens.spaceMd },
  figure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    minHeight: tokens.sizePill,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    borderWidth: 1.5,
  },
  figureOn: { backgroundColor: tokens.colorAccent, borderColor: tokens.colorAccent },
  figureBehind: {
    backgroundColor: tokens.colorAttentionTint,
    borderColor: tokens.colorAttentionBorder,
  },
  figureLast: {
    backgroundColor: tokens.colorAccentTint,
    borderColor: tokens.colorAccentTintBorder,
  },
  collision: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorAttentionTint,
  },
  tableHead: {
    flexDirection: 'row',
    gap: tokens.spaceMd,
    paddingBottom: tokens.spaceXs,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXs,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  rowNow: { backgroundColor: tokens.colorAccentTint, borderRadius: tokens.radiusSmall },
  startsCol: { width: 160 },
  lastsCol: { width: 104 },
  ownerCol: { width: 150 },
  actCol: { width: ACT_WIDTH, alignItems: 'flex-end' },
  itemLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
    borderRadius: tokens.radiusPill,
  },
  tagNow: {
    borderWidth: 1,
    borderColor: tokens.colorAccentTintBorder,
    backgroundColor: tokens.colorCard,
  },
  tagFixed: {
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  segments: {
    flexDirection: 'row',
    gap: tokens.spaceHair,
    padding: tokens.spaceHair,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    flex: 1,
    minHeight: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusPill,
  },
  segmentsStacked: { flexDirection: 'column', borderRadius: tokens.radiusCardPhone },
  segmentStacked: {
    flex: 0,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusCardPhone,
  },
  segmentOn: { backgroundColor: tokens.colorCard },
  thenRow: {
    flexDirection: 'row',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  thenTime: { width: 112 },
  largeRow: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  answer: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  nowItem: { gap: tokens.spaceMd },
  nowAlso: {
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  nextLine: { paddingTop: tokens.spaceSm },
  lock: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
});

const COLUMN = [styles.startsCol, styles.lastsCol, styles.grow, styles.ownerCol];

import {
  ApiError,
  type OrganisationEvent,
  type Schedule,
  type ScheduleItem,
  pressedAtOf,
  realtimeTopic,
} from '@soirely/api-client';
import {
  type RunFigure,
  type RunRow,
  type RunTrackShown,
  type RunWords,
  asksNextStep,
  collisionWords,
  figureSaid,
  figureWords,
  formatWallClock,
  nextWords,
  runItemOf,
  runShown,
  serverClock,
  timeSlot,
  wallOfZoned,
  zonedAt,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import type { TFunction } from 'i18next';
import {
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { api } from '../api.ts';
import { followReadingAgain } from '../followTopic.ts';
import { dateLocale } from '../i18n/index.ts';
import { useServerNow } from '../kit/serverNow.ts';
import type { LayoutKind } from '../layout/classify.ts';
import { useLayout } from '../layout/useLayout.ts';
import { stacksOnTablet } from '../layout/textSize.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Glyph as KitGlyph } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { PushedTitle } from './PushedTop.tsx';
import { ScreenScroll } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text, type TextHandle } from './Text.tsx';

/** Read again this often while the hub is not delivering, so a mark reaches every viewer within 10 seconds (sc-1404). */
const READ_AGAIN_MS = 10_000;

type RunItem = ScheduleItem & { planned: string };
type TrackView = RunTrackShown<RunItem>;
/** What a press did, or why it was refused, and the track it was pressed on. */
interface Answer {
  track: string | null;
  words: string;
  refused: boolean;
}
type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; schedule: Schedule };

const PATHS = {
  tick: ['M20 6 9 17l-5-5'],
  clock: ['M12 7v5l3 2'],
  arrow: ['M5 12h14', 'm13 6 6 6-6 6'],
  strike: ['M5.6 18.4 18.4 5.6'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
} as const;

const MARK = {
  now: { paths: PATHS.arrow, word: 'runView.now' },
  done: { paths: PATHS.tick, word: 'runView.done' },
  skipped: { paths: PATHS.strike, word: 'runView.skipped' },
} as const;

const isOver = (row: RunRow<RunItem>) => row.phase === 'done' || row.phase === 'skipped';

/** Once an event's names are erased it ended long ago (sc-206777), so nothing on it is about to start, late or run into. */
function longOver(view: TrackView): TrackView {
  const { track } = view;

  return {
    ...view,
    track: {
      ...track,
      collisions: [],
      rows: track.rows.map((row) => ({ ...row, expected: null })),
    },
  };
}

function trackSaid(view: TrackView, erased: boolean, t: TFunction): string {
  const name = said(t, view.name);

  return erased && view.track.figure.kind !== 'done'
    ? name
    : said(t, figureSaid(name, view.track.figure));
}

/** Who owns an item: on an erased event the role alone, and nothing where it has none. */
function ownerOf(item: RunItem, erased: boolean, t: TFunction): string | null {
  return erased ? item.ownerRole : (item.ownerName ?? t('runView.noOwner'));
}

function said(t: TFunction, [key, values]: RunWords): string {
  return values == null ? t(key) : t(key, values);
}

function dayName(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${day}T12:00:00Z`));
}

/** The run view (sc-1404), as its demo draws it: a table per track on a tablet; on a phone, and on a tablet at the large text sizes (sc-210940), Now, Next and Later for one track at a time. */
export function RunView({
  eventId,
  kind,
  title,
  titleRef,
  onEvent,
}: {
  eventId: string;
  kind: LayoutKind;
  title: string;
  titleRef: RefObject<TextHandle | null>;
  onEvent: (event: OrganisationEvent) => void;
}) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [event, setEvent] = useState<OrganisationEvent | null>(null);

  useEffect(() => {
    let current = true;
    const read = () =>
      void api.schedule(eventId).then(
        (schedule) => current && setLoad({ kind: 'loaded', schedule }),
        () => current && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
      );

    read();
    void api.event(eventId).then(
      (one) => {
        if (!current) return;
        setEvent(one);
        onEvent(one);
      },
      () => undefined,
    );
    const stop = followReadingAgain(
      realtimeTopic('EventSchedule', eventId),
      () => api.scheduleSubscription(eventId),
      read,
      READ_AGAIN_MS,
    );

    return () => {
      current = false;
      stop();
    };
  }, [eventId, onEvent]);

  if (load.kind === 'loading')
    return (
      <PushedTitle kind={kind} title={title} titleRef={titleRef}>
        <Text size={15} style={styles.secondary} testID="run.loading">
          {t('runView.loading')}
        </Text>
      </PushedTitle>
    );
  if (load.kind === 'failed')
    return (
      <PushedTitle kind={kind} title={title} titleRef={titleRef}>
        <Text size={15} style={styles.secondary} accessibilityRole="alert" testID="run.failed">
          {t('runView.failed')}
        </Text>
      </PushedTitle>
    );

  return (
    <Loaded
      eventId={eventId}
      schedule={load.schedule}
      manage={event?.permissions.includes('run_of_show.manage') ?? false}
      reader={event != null && !event.permissions.includes('run_of_show.manage')}
      kind={kind}
      title={title}
      titleRef={titleRef}
      onSchedule={(schedule) => setLoad({ kind: 'loaded', schedule })}
    />
  );
}

function Loaded({
  eventId,
  schedule,
  manage,
  reader,
  kind,
  title,
  titleRef,
  onSchedule,
}: {
  eventId: string;
  title: string;
  titleRef: RefObject<TextHandle | null>;
  schedule: Schedule;
  manage: boolean;
  /** Known to read and not manage, so the lock line says why there is nothing to press; unset until the event has loaded. */
  reader: boolean;
  kind: LayoutKind;
  onSchedule: (schedule: Schedule) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const now = zonedAt(useServerNow(), schedule.timeZone);
  const erased = schedule.staffingErased === true;
  const live = runShown(
    schedule.items.map(runItemOf),
    now,
    schedule.timeZone,
    t('runView.main'),
    (day) => dayName(day, locale),
  );
  const views = erased ? live.map(longOver) : live;
  const [trackKey, setTrackKey] = useState(views[0]?.key ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const phone = kind === 'phone';
  const { width } = useLayout();
  const { fontScale } = useWindowDimensions();
  const large = !phone && stacksOnTablet(Platform.OS, fontScale);
  const scroll = useContext(ScreenScroll);
  const nowCard = useRef<ViewInstance>(null);
  const answerLine = useRef<ViewInstance>(null);

  useReadOut(views.map((view) => trackSaid(view, erased, t)).join('. '), {
    quietAtMount: true,
  });

  const showAnswer = useEffectEvent(() => {
    const content = scroll?.ref.current?.getInnerViewRef();
    if (!large || content == null || answerLine.current == null) return;
    nowCard.current?.measureLayout(content, (_x, y) =>
      scroll?.ref.current?.scrollTo({
        y: Math.max(0, y - tokens.spaceLg),
        animated: !scroll.jumps.current,
      }),
    );
    moveScreenReaderFocus(answerLine.current);
  });

  useEffect(() => {
    if (answer != null) showAnswer();
  }, [answer]);

  const mark = (item: RunItem, how: 'start' | 'finish') => {
    const track =
      views.find((view) => view.track.rows.some((row) => row.item.id === item.id))?.key ?? null;
    const refuse = (words: string) => {
      setAnswer({ track, words, refused: true });
      if (!phone && track != null) setTrackKey(track);
    };

    setBusy(item.id);
    if (!large) setAnswer(null);
    api
      .pressScheduleItem(eventId, item.id, how === 'finish' ? 'done' : 'start', {
        key: randomUUID(),
        pressedAt: pressedAtOf(serverClock.now()),
      })
      .then(
        (next) => {
          const words = pressedWords(next, item.id, how, t);

          setBusy(null);
          setAnswer(words == null ? null : { track, words, refused: false });
          onSchedule(next);
        },
        (error: unknown) => {
          setBusy(null);
          if (error instanceof ApiError && error.status === 409) {
            refuse(
              error.is('item_started') && error.problem.superseded_by == null
                ? t('runView.alreadyStarted')
                : error.problem.title,
            );
            api.schedule(eventId).then(onSchedule, () => undefined);
          } else {
            refuse(t('runView.markFailed'));
          }
        },
      );
  };
  const act = { erased, manage, busy, onMark: mark };

  return (
    <View style={styles.body}>
      <PushedTitle kind={kind} title={title} titleRef={titleRef}>
        {!erased && (
          <View style={[styles.head, large && styles.stack]}>
            <Text size={15} style={[styles.secondary, !large && styles.grow]}>
              {t('runView.sub')}
            </Text>
            <View style={styles.clock}>
              <Glyph paths={PATHS.clock} ink={tokens.colorInk} side={16} circle />
              <Text size={14} weight="semibold" style={styles.num}>
                {t('runView.clock', timeSlot(now, locale))}
              </Text>
            </View>
          </View>
        )}
      </PushedTitle>
      {reader && (
        <View style={styles.lock}>
          <Glyph paths={PATHS.lock} ink={tokens.colorInkSecondary} side={16} />
          <Text size={14} style={[styles.secondary, styles.grow]}>
            {t('runView.lock')}
          </Text>
        </View>
      )}
      {answer?.refused === true && !large && (
        <Text size={15} weight="semibold" style={styles.attention} accessibilityRole="alert">
          {answer.words}
        </Text>
      )}
      {views.length === 0 && (
        <Text size={15} style={styles.secondary}>
          {t('runView.empty')}
        </Text>
      )}
      {phone || large ? (
        <StackedTrack
          large={large}
          answer={large ? answer : null}
          nowCard={nowCard}
          answerLine={answerLine}
          views={views}
          trackKey={trackKey}
          onTrack={setTrackKey}
          act={act}
        />
      ) : (
        views.map((view) => (
          <TabletTrack
            key={view.key}
            view={view}
            ownerUnder={manage && width < OWNER_BESIDE_MIN_WIDTH}
            act={act}
          />
        ))
      )}
    </View>
  );
}

/** "First dance started 19:20", at the time the server kept. */
function pressedWords(
  schedule: Schedule,
  id: string,
  how: 'start' | 'finish',
  t: TFunction,
): string | null {
  const item = schedule.items.find((one) => one.id === id);
  const at = how === 'start' ? item?.startedAt : item?.endedAt;

  if (item == null || at == null) return null;

  return t(how === 'start' ? 'runView.itemStarted' : 'runView.itemFinished', {
    title: item.title,
    ...timeSlot(at, dateLocale()),
  });
}

interface ActProps {
  erased: boolean;
  manage: boolean;
  busy: string | null;
  onMark: (item: RunItem, how: 'start' | 'finish') => void;
}

function Glyph({
  paths,
  ink,
  side = 18,
  circle = false,
}: {
  paths: readonly string[];
  ink: string;
  side?: number;
  circle?: boolean;
}) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg
        width={side}
        height={side}
        viewBox="0 0 24 24"
        fill="none"
        stroke={ink}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {circle && <Circle cx={12} cy={12} r={9} />}
        {paths.map((d) => (
          <Path key={d} d={d} />
        ))}
      </Svg>
    </View>
  );
}

function FigureMark({ figure }: { figure: RunFigure }) {
  const { t } = useTranslation();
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
      <Text size={14} weight="semibold" style={[styles.num, { color: ink }]}>
        {said(t, figureWords(figure))}
      </Text>
    </View>
  );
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
  const { t } = useTranslation();
  const locale = dateLocale();
  const name = said(t, view.name);

  return (
    <>
      <View
        style={[styles.trackTop, large && styles.stack]}
        accessible
        accessibilityLabel={trackSaid(view, erased, t)}
      >
        <Text size={20} weight="bold" accessibilityRole="header" style={!large && styles.grow}>
          {name}
        </Text>
        {!erased && view.track.figure.kind !== 'done' && <FigureMark figure={view.track.figure} />}
      </View>
      {view.track.collisions.map(({ before, fixed }) => (
        <View key={`${before.id}|${fixed.id}`} style={styles.collision}>
          <KitGlyph name="warn" ink={tokens.colorAttentionText} size={16} weight={2.4} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.attention]}>
            {said(t, collisionWords(before, fixed, locale))}
          </Text>
        </View>
      ))}
    </>
  );
}

function TabletTrack({
  view,
  ownerUnder,
  act,
}: {
  view: TrackView;
  ownerUnder: boolean;
  act: ActProps;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const columns = [
    t('runView.starts'),
    t('runView.lasts'),
    t('runView.item'),
    ...(ownerUnder ? [] : [t(act.erased ? 'runView.role' : 'runView.owner')]),
  ];

  return (
    <View style={styles.card}>
      <TrackTop view={view} erased={act.erased} />
      <View
        style={styles.tableHead}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {columns.map((column, index) => (
          <Text
            key={column}
            accessible={false}
            size={12}
            weight="semibold"
            style={[styles.secondary, COLUMN[index] ?? styles.grow]}
          >
            {column}
          </Text>
        ))}
        {act.manage && <View style={styles.actCol} />}
      </View>
      {view.track.rows.map((row) => (
        <TableRow key={row.item.id} row={row} ownerUnder={ownerUnder} act={act} />
      ))}
      {(!act.erased || view.track.figure.kind === 'done') && (
        <Text size={14} style={[styles.secondary, styles.nextLine]}>
          {said(t, nextWords(view.track, locale))}
          {asksNextStep(view.track, act.manage) && ` ${t('runView.nextStep')}`}
        </Text>
      )}
    </View>
  );
}

function lastsOf(item: RunItem, t: TFunction): string {
  return item.lengthMinutes == null
    ? t('runView.noLength')
    : t('runView.minutes', { count: item.lengthMinutes });
}

function TableRow({
  row,
  ownerUnder,
  act,
}: {
  row: RunRow<RunItem>;
  ownerUnder: boolean;
  act: ActProps;
}) {
  const { t } = useTranslation();
  const { item, phase } = row;

  return (
    <View style={[styles.row, phase === 'now' && styles.rowNow]}>
      <View style={styles.startsCol} accessible accessibilityLabel={startsSaid(row, t)}>
        <Text size={16} weight="semibold" style={[styles.num, isOver(row) && styles.secondary]}>
          {formatWallClock(wallOfZoned(item.planned), dateLocale())}
        </Text>
        <Second row={row} size={13} />
      </View>
      <Text
        size={14}
        style={[styles.lastsCol, item.lengthMinutes == null ? styles.none : styles.num]}
      >
        {lastsOf(item, t)}
      </Text>
      <View style={styles.grow}>
        <ItemLine row={row} />
        {row.startedBefore != null && (
          <Text size={13} style={styles.secondary}>
            {t('runView.startedBefore', { title: row.startedBefore.title })}
          </Text>
        )}
        {ownerUnder && <OwnerLine item={item} erased={act.erased} />}
      </View>
      {!ownerUnder && (
        <Text
          size={14}
          style={[styles.ownerCol, !act.erased && item.ownerName == null && styles.none]}
        >
          {ownerOf(item, act.erased, t)}
        </Text>
      )}
      {act.manage && (
        <View style={styles.actCol}>
          <View>
            <Act row={row} act={act} room={ACT_WIDTH} />
          </View>
        </View>
      )}
    </View>
  );
}

function secondOf(row: RunRow<RunItem>): { kind: 'expected' | 'started'; time: string } | null {
  if (row.phase !== 'waiting' && row.item.startedAt != null)
    return { kind: 'started', time: row.item.startedAt };

  return row.expected == null ? null : { kind: 'expected', time: row.expected };
}

function startsSaid(row: RunRow<RunItem>, t: TFunction): string {
  const locale = dateLocale();
  const planned = formatWallClock(wallOfZoned(row.item.planned), locale);
  const second = secondOf(row);

  if (second == null) return t('runView.saidPlanned', { planned });

  const slot = { planned, ...timeSlot(second.time, locale) };

  return second.kind === 'expected'
    ? t('runView.saidPlannedAbout', slot)
    : t('runView.saidPlannedStarted', slot);
}

function Second({ row, size }: { row: RunRow<RunItem>; size: 12 | 13 }) {
  const { t } = useTranslation();
  const second = secondOf(row);

  if (second == null) return null;

  const slot = timeSlot(second.time, dateLocale());

  return (
    <Text
      size={size}
      numberOfLines={1}
      weight="semibold"
      style={[styles.num, second.kind === 'expected' ? styles.attention : styles.secondary]}
    >
      {second.kind === 'expected' ? t('runView.about', slot) : t('runView.started', slot)}
    </Text>
  );
}

function ItemLine({ row }: { row: RunRow<RunItem> }) {
  const { t } = useTranslation();
  const { item, phase } = row;

  return (
    <View style={styles.itemLine}>
      <Text size={16} weight="semibold" style={isOver(row) && styles.secondary}>
        {item.title}
      </Text>
      {phase !== 'waiting' && (
        <View style={[styles.tag, phase === 'now' && styles.tagNow]}>
          <Glyph
            paths={MARK[phase].paths}
            ink={isOver(row) ? tokens.colorInkSecondary : tokens.colorAccentText}
            side={12}
            circle={phase === 'skipped'}
          />
          <Text
            size={12}
            weight="semibold"
            style={isOver(row) ? styles.secondary : styles.accentText}
          >
            {t(MARK[phase].word)}
          </Text>
        </View>
      )}
      {item.fixedTime && (
        <View style={[styles.tag, styles.tagFixed]}>
          <Glyph paths={PATHS.lock} ink={tokens.colorInkSecondary} side={12} />
          <Text size={12} weight="semibold" style={styles.secondary}>
            {t('runView.fixed')}
          </Text>
        </View>
      )}
    </View>
  );
}

function Act({ row, act, room }: { row: RunRow<RunItem>; act: ActProps; room?: number }) {
  const { t } = useTranslation();
  const { item, phase } = row;

  if (!act.manage) return null;
  if (phase === 'waiting')
    return (
      <SecondaryButton
        label={t('runView.start')}
        accessibilityLabel={t('runView.startNamed', { title: item.title })}
        off={act.busy === item.id}
        room={room}
        onPress={() => act.onMark(item, 'start')}
        testID={`run.start.${item.id}`}
      />
    );
  if (phase === 'now')
    return (
      <PrimaryButton
        label={t('runView.finish')}
        accessibilityLabel={t('runView.finishNamed', { title: item.title })}
        busy={act.busy === item.id}
        onPress={() => act.onMark(item, 'finish')}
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
      {answer.refused ? (
        <KitGlyph name="warn" ink={tokens.colorAttentionText} size={16} weight={2.4} />
      ) : (
        <Glyph paths={PATHS.tick} ink={tokens.colorAccentText} side={16} />
      )}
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

function OwnerLine({ item, erased }: { item: RunItem; erased: boolean }) {
  const { t } = useTranslation();
  const owner = ownerOf(item, erased, t);

  return (
    owner != null && (
      <Text size={14} style={!erased && item.ownerName == null ? styles.none : styles.secondary}>
        {owner}
      </Text>
    )
  );
}

function PlannedAndAbout({ row }: { row: RunRow<RunItem> }) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <View style={styles.itemLine} accessible accessibilityLabel={startsSaid(row, t)}>
      <Text size={16} weight="semibold" style={styles.num}>
        {formatWallClock(wallOfZoned(row.item.planned), locale)}
      </Text>
      {row.expected != null && (
        <Text size={16} weight="semibold" style={[styles.num, styles.attention]}>
          {t('runView.arrowAbout', timeSlot(row.expected, locale))}
        </Text>
      )}
    </View>
  );
}

/** "Started 17:30 · planned 17:30 · 45 min", or the planned time and length alone for an item that never started. */
function ranLine(item: RunItem, t: TFunction): string {
  const locale = dateLocale();
  const planned = formatWallClock(wallOfZoned(item.planned), locale);
  const lasts = lastsOf(item, t);

  return item.startedAt == null
    ? t('runView.plannedLine', { planned, lasts })
    : t('runView.nowLine', {
        started: formatWallClock(wallOfZoned(item.startedAt), locale),
        planned,
        lasts,
      });
}

/** One item of Later, or of Done and skipped, on a tablet at the large text sizes: every line has the card's whole width. */
function LargeRow({
  row,
  erased,
  children,
}: {
  row: RunRow<RunItem>;
  erased: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { item } = row;

  return (
    <View style={styles.largeRow}>
      <ItemLine row={row} />
      {isOver(row) ? (
        <Text size={14} style={[styles.num, styles.secondary]}>
          {ranLine(item, t)}
        </Text>
      ) : (
        <>
          <PlannedAndAbout row={row} />
          <Text size={14} style={item.lengthMinutes == null ? styles.none : styles.secondary}>
            {lastsOf(item, t)}
          </Text>
        </>
      )}
      {row.startedBefore != null && (
        <Text size={14} style={styles.secondary}>
          {t('runView.startedBefore', { title: row.startedBefore.title })}
        </Text>
      )}
      <OwnerLine item={item} erased={erased} />
      {children}
    </View>
  );
}

function StackedTrack({
  large,
  answer,
  nowCard,
  answerLine,
  views,
  trackKey,
  onTrack,
  act,
}: {
  /** The tablet at the large text sizes, where it stands in for the table and so keeps all the table shows (sc-210940). */
  large: boolean;
  answer: Answer | null;
  nowCard: RefObject<ViewInstance | null>;
  answerLine: RefObject<ViewInstance | null>;
  views: readonly TrackView[];
  trackKey: string;
  onTrack: (key: string) => void;
  act: ActProps;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const view = views.find((one) => one.key === trackKey) ?? views[0];

  if (view == null) return null;

  const { track } = view;
  const nowRows = track.rows.filter((row) => row.phase === 'now');
  const nextRow =
    track.next == null ? null : (track.rows.find((row) => row.item === track.next?.item) ?? null);
  const nextOwner = nextRow == null ? null : ownerOf(nextRow.item, act.erased, t);
  const then = track.rows.filter((row) => row.phase === 'waiting' && row !== nextRow);
  const over = track.rows.filter(isOver);
  const upper = (key: string) => t(key).toLocaleUpperCase(locale);

  return (
    <>
      {views.length > 1 && (
        <View
          style={[styles.segments, large && styles.segmentsStacked]}
          accessibilityRole="tablist"
        >
          {views.map((one) => (
            <Pressable
              key={one.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: one.key === view.key }}
              onPress={() => onTrack(one.key)}
              style={[
                styles.segment,
                large && styles.segmentStacked,
                one.key === view.key && styles.segmentOn,
              ]}
              testID={`run.track.${one.key}`}
            >
              <Text
                size={15}
                weight="semibold"
                style={one.key === view.key ? styles.accentText : styles.secondary}
              >
                {said(t, one.name)}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.card}>
        <TrackTop view={view} erased={act.erased} large={large} />
      </View>
      <View ref={nowCard} style={styles.card}>
        <Text size={13} weight="semibold" style={styles.secondary}>
          {upper('runView.now')}
        </Text>
        {answer?.track === view.key && <AnswerLine answer={answer} at={answerLine} />}
        {nowRows.length === 0 ? (
          <Text size={18} weight="semibold" style={styles.secondary}>
            {track.figure.kind === 'done' ? t('runView.allDone') : t('runView.nothingNow')}
          </Text>
        ) : (
          nowRows.map((nowRow, index) => (
            <View key={nowRow.item.id} style={[styles.nowItem, index > 0 && styles.nowAlso]}>
              <ItemLine row={nowRow} />
              <Text size={14} style={styles.secondary}>
                {ranLine(nowRow.item, t)}
              </Text>
              {nowRow.startedBefore != null && (
                <Text size={14} style={styles.secondary}>
                  {t('runView.startedBefore', { title: nowRow.startedBefore.title })}
                </Text>
              )}
              <OwnerLine item={nowRow.item} erased={act.erased} />
              <Act row={nowRow} act={act} />
            </View>
          ))
        )}
      </View>
      {nextRow != null && track.next != null && (
        <View style={styles.card}>
          <Text size={13} weight="semibold" style={styles.secondary}>
            {upper('runView.next')}
          </Text>
          <ItemLine row={nextRow} />
          <PlannedAndAbout row={nextRow} />
          <Text size={14} style={styles.secondary}>
            {nextOwner == null
              ? lastsOf(nextRow.item, t)
              : t('runView.lastsAndOwner', { lasts: lastsOf(nextRow.item, t), owner: nextOwner })}
          </Text>
          <Act row={nextRow} act={act} />
        </View>
      )}
      {track.figure.kind !== 'done' && (
        <View style={styles.card}>
          <Text size={13} weight="semibold" style={styles.secondary}>
            {upper('runView.then')}
          </Text>
          {then.length === 0 ? (
            <Text size={15} style={styles.secondary}>
              {t('runView.nothingAfter')}
            </Text>
          ) : (
            then.map((row) =>
              large ? (
                <LargeRow key={row.item.id} row={row} erased={act.erased}>
                  <Act row={row} act={act} />
                </LargeRow>
              ) : (
                <View key={row.item.id} style={styles.thenRow}>
                  <View style={styles.thenTime} accessible accessibilityLabel={startsSaid(row, t)}>
                    <Text size={15} weight="semibold" style={styles.num}>
                      {formatWallClock(wallOfZoned(row.item.planned), locale)}
                    </Text>
                    <Second row={row} size={12} />
                  </View>
                  <View style={styles.grow}>
                    <ItemLine row={row} />
                    <Text
                      size={13}
                      style={row.item.lengthMinutes == null ? styles.none : styles.secondary}
                    >
                      {lastsOf(row.item, t)}
                    </Text>
                  </View>
                </View>
              ),
            )
          )}
        </View>
      )}
      {large && over.length > 0 && (
        <View style={styles.card} testID="run.over">
          <Text size={13} weight="semibold" style={styles.secondary}>
            {upper('runView.over')}
          </Text>
          {over.map((row) => (
            <LargeRow key={row.item.id} row={row} erased={act.erased} />
          ))}
        </View>
      )}
    </>
  );
}

/** Holds Commencer, the widest Start, whole at the largest text below the accessibility sizes. */
const ACT_WIDTH = 148;

/** An iPad mini on its side: any narrower, and the owner's column beside the buttons leaves titles too little room. */
const OWNER_BESIDE_MIN_WIDTH = 1133;

const styles = StyleSheet.create({
  body: { gap: tokens.spaceLg },
  accentText: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  none: { color: tokens.colorInkSecondary, fontStyle: 'italic' },
  num: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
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

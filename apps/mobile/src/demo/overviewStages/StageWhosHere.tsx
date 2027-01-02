import { type Href, router } from 'expo-router';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { MeasuredWords, Title, useTitleCap } from '../../components/Title.tsx';
import { tabBarFoot } from '../../components/TodayCover.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { W } from '../whosHere/WhosHereModel.ts';
import { useCovering, useVisitEvent } from './StageCovering.tsx';
import { StageDestination } from './StageDestination.tsx';
import {
  BarWords,
  DottedParts,
  Hairline,
  Mark,
  Words,
  useMarkSize,
  useStacked,
} from './StageMarks.tsx';
import { StageToast } from './StageToast.tsx';
import { WhosHereOnePane } from './StageWhosHereOnePane.tsx';
import { COUNT_CELL, STATION_ROW, capUnderName } from './overviewStagesFit.ts';
import {
  type Destination,
  type StageState,
  WORDS,
  hrefOf,
  timeWords,
} from './overviewStagesRules.ts';
import { COVERING, NARROWED } from './overviewStagesSample.ts';
import { BOARD, JEWELS, type Jewel, jewelFill } from './overviewStagesTokens.ts';
import { type Seen, arrive } from './overviewStagesVisit.ts';
import {
  FILTERS,
  type Filter,
  GROUP_JEWEL,
  type People,
  type PersonRow,
  STANDINGS,
  STANDING_WORDS,
  type Standing,
  type StationRow,
  WHOS_WORDS,
  filterCounts,
  holdsRoster,
  listsOf,
  type WhosAt,
  type WhosView,
  padGroups,
  peopleOf,
  standingCounts,
  stationRows,
  switchHeard,
} from './overviewStagesWhosHere.ts';
import { useCountsFit } from './useCountsFit.ts';
import { useStationFit } from './useStationFit.ts';
import { Narrowed, useWhosWindow } from './useWhosWindow.ts';

const SECONDARY = tokens.colorInkSecondary;
const HEED = JEWELS.topaz[0];
const NEED = JEWELS.ruby[0];

type Go = (to: Destination) => void;

interface Opened {
  state: StageState;
  event: string | null;
  view: WhosView;
  at: WhosAt | null;
}

/** Who's here for the event the Overview shows, from the same roster the visit keeps: the phone's Stations view, and on an iPad people beside stations, or one of the two behind a switch when it is upright. */
export function WhosHereScreen(opened: Opened) {
  const { state, event, view, at } = opened;

  return (
    <InNarrowWindow state={state}>
      <Arrived key={[state, event, view, at].join(':')} {...opened} />
    </InNarrowWindow>
  );
}

/** An iPad draws a narrow window's states in one of that width, over the app's grey, as beside another app. */
function InNarrowWindow({ state, children }: { state: StageState; children: ReactNode }) {
  const across = NARROWED[state] ?? null;
  if (useLayout().kind === 'phone' || across == null) return children;

  return (
    <Narrowed.Provider value={across}>
      <View style={styles.outside}>
        <View style={[styles.grow, { width: across }]}>{children}</View>
      </View>
    </Narrowed.Provider>
  );
}

function Arrived({ state, event, view, at }: Opened) {
  const [{ seen, fresh }] = useState(() => arrive(state, event));

  return holdsRoster(seen.told) ? (
    <Page
      seen={fresh ? { ...seen, bar: null } : seen}
      first={view}
      at={fresh ? at : null}
      start={fresh ? (COVERING[state] ?? null) : null}
    />
  ) : (
    <StageDestination to="whosHere" event={seen.told.event.id} />
  );
}

function Page({
  seen,
  first,
  at,
  start,
}: {
  seen: Seen;
  first: WhosView;
  at: WhosAt | null;
  start: Parameters<typeof useCovering>[0]['start'];
}) {
  const { kind, page } = useWhosWindow();
  const onePane = page === 'onePane';
  const insets = useSafeAreaInsets();
  const { told, setTold, bar, setBar } = useVisitEvent(seen);
  const [barHeight, setBarHeight] = useState(0);
  const covering = useCovering({
    told,
    setTold,
    bar,
    setBar,
    start,
    onBarGone: () => setBarHeight(0),
    fills: onePane,
    atEnd: at === 'end',
  });
  const [view, setView] = useState(first);
  const [filter, setFilter] = useState<Filter>('everyone');
  const { fontScale } = useWindowDimensions();
  const title = useTitleCap(`overviewStages.whosHere|${kind}`, TITLE);
  const zone = told.event.timeZone;
  const { covers } = told.reader;
  const rows = useMemo(
    () => stationRows(told.staff, told.now, zone, covers),
    [told.staff, told.now, zone, covers],
  );
  const people = useMemo(
    () => peopleOf(told.staff, told.now, zone, covers),
    [told.staff, told.now, zone, covers],
  );
  const phone = page === 'phone';
  const offline = told.offlineAsOf != null;
  const live = offline ? null : W.live(timeWords(told.now, zone));
  const notice = told.offlineAsOf != null && (
    <NotLive words={W.stale(told.offlineAsOf)} foot={phone ? 12 : 0} />
  );
  const go: Go = (to) => router.push(hrefOf(to, null, told.event.id) as Href);
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(`/demo/overview-stages?event=${encodeURIComponent(told.event.id)}` as Href);
  };
  const foot = tabBarFoot(insets.bottom);
  const barBottom = phone ? foot + NAV + tokens.spaceLg : Math.max(insets.bottom, tokens.space3xl);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="demo.whosHere">
      <TitleCap.Provider value={capUnderName(fontScale, title.cap)}>
        {onePane ? (
          <WhosHereOnePane
            name={told.event.name}
            live={live}
            stale={told.offlineAsOf == null ? null : W.stale(told.offlineAsOf)}
            rows={rows}
            people={people}
            view={view}
            onView={setView}
            filter={filter}
            onFilter={setFilter}
            opensAt={at}
            room={bar == null || barHeight === 0 ? 0 : barBottom + barHeight}
            onTitle={title.onDrawn}
            onBack={back}
            onCover={covering.onCover}
            go={go}
          />
        ) : phone ? (
          <Phone
            name={told.event.name}
            live={live}
            offline={offline}
            notice={notice}
            rows={rows}
            foot={foot}
            onTitle={title.onDrawn}
            onBack={back}
            onCover={covering.onCover}
            go={go}
          />
        ) : (
          <Pad
            side={kind === 'tabletLandscape'}
            name={told.event.name}
            live={live}
            offline={offline}
            notice={notice}
            rows={rows}
            people={people}
            view={view}
            onView={setView}
            filter={filter}
            onFilter={setFilter}
            onTitle={title.onDrawn}
            onBack={back}
            onCover={covering.onCover}
            go={go}
          />
        )}
      </TitleCap.Provider>
      {bar != null && (
        <StageToast
          words={bar.words}
          {...(bar.heard == null ? {} : { heard: bar.heard })}
          onUndo={bar.move == null ? null : covering.undo}
          onClose={covering.closeBar}
          onHeight={setBarHeight}
          bottom={barBottom}
          wide={kind !== 'phone'}
        />
      )}
      {covering.panel}
    </View>
  );
}

function Status({ words, strong }: { words: string; strong: boolean }) {
  return (
    <View style={styles.status} accessible accessibilityRole="text" accessibilityLabel={words}>
      <View style={styles.liveDot} />
      <Words
        size={strong ? 15 : 14}
        weight={strong ? 'medium' : 'regular'}
        ink={strong ? tokens.colorInk : SECONDARY}
        figures
      >
        {words}
      </Words>
    </View>
  );
}

/** Stands in place of Live while the roster is not refreshing. The page reconnects by itself, so it offers no Try again. */
function NotLive({ words, foot }: { words: string; foot: number }) {
  const stacked = useStacked();
  const mark = useMarkSize(16);
  useReadOut(words);

  return (
    <View
      style={[styles.notLive, stacked && styles.column, jewelFill('topaz'), { marginBottom: foot }]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={words}
      testID="demo.whosHere.notLive"
    >
      <Glyph name="wifiOff" size={mark} ink={tokens.colorCard} weight={2.6} />
      <Words
        size={13}
        line={1.35}
        weight="semibold"
        ink={tokens.colorCard}
        figures
        style={styles.shrinks}
      >
        {words}
      </Words>
    </View>
  );
}

function BackPill({
  words,
  label,
  onPress,
}: {
  words: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="demo.whosHere.back"
    >
      <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
      <BarWords size={15} weight="semibold" style={styles.shrinks}>
        {words}
      </BarWords>
    </Pressable>
  );
}

function Pill({
  words,
  glyph,
  look,
  tight = false,
  bar = false,
  off = false,
  label,
  onPress,
  testID,
}: {
  words: string;
  glyph: GlyphName;
  look: 'filled' | 'soft' | 'jewel';
  tight?: boolean;
  bar?: boolean;
  off?: boolean;
  label?: string;
  onPress: () => void;
  testID?: string;
}) {
  const ink = off ? SECONDARY : look === 'soft' ? tokens.colorAccent : tokens.colorCard;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.pill,
        tight && styles.pillTight,
        look === 'soft' ? styles.pillSoft : look === 'jewel' ? jewelFill('violet') : styles.pillOn,
        off && styles.pillOff,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label ?? words}
      accessibilityState={{ disabled: off }}
      {...(off ? { accessibilityHint: WORDS.needsConnection } : {})}
      testID={testID}
    >
      <Glyph name={glyph} size={16} ink={ink} weight={2.4} />
      {bar ? (
        <BarWords size={15} weight="semibold" ink={ink}>
          {words}
        </BarWords>
      ) : (
        <Words size={15} weight="semibold" ink={ink}>
          {words}
        </Words>
      )}
    </Pressable>
  );
}

/** Cover for a station: off with the no-connection mark while the app is offline, with NeedsConnection under its row. */
function CoverPill({
  station,
  look,
  tight = false,
  offline,
  onCover,
  testID,
}: {
  station: string;
  look: 'filled' | 'soft';
  tight?: boolean;
  offline: boolean;
  onCover: (station: string) => void;
  testID: string;
}) {
  return (
    <Pill
      words="Cover"
      glyph={offline ? 'wifiOff' : 'arrow'}
      look={look}
      tight={tight}
      off={offline}
      label={W.cover(station)}
      onPress={() => onCover(station)}
      testID={testID}
    />
  );
}

function NeedsConnection({ inset = 0 }: { inset?: number }) {
  return (
    <Words
      size={15}
      line={1.35}
      ink={SECONDARY}
      accessible
      style={[styles.needsConnection, { marginLeft: inset }]}
    >
      {WORDS.needsConnection}
    </Words>
  );
}

function Phone({
  name,
  live,
  offline,
  notice,
  rows,
  foot,
  onTitle,
  onBack,
  onCover,
  go,
}: {
  name: string;
  live: string | null;
  offline: boolean;
  notice: ReactNode;
  rows: readonly StationRow[];
  foot: number;
  onTitle: (size: number) => void;
  onBack: () => void;
  onCover: (station: string) => void;
  go: Go;
}) {
  const page = useRef<ScrollViewInstance | null>(null);
  const tops = useRef<Partial<Record<Standing, number>>>({});
  const stacked = useStacked();
  const [opened, setOpened] = useState<string | null>(null);
  const counts = standingCounts(rows);
  const fit = useCountsFit();
  const countsUnder = stacked || fit.under;
  const groups = STANDINGS.map((standing) => ({
    standing,
    rows: rows.filter((row) => row.standing === standing),
  })).filter((group) => group.rows.length > 0);

  return (
    <>
      <View style={styles.phoneBar}>
        <BackPill words={name} label={`${name}, back`} onPress={onBack} />
        <Pill
          words={WHOS_WORDS.addStaff}
          glyph="plus"
          look="filled"
          bar
          onPress={() => go('addStaff')}
          testID="demo.whosHere.addStaff"
        />
      </View>
      <ScrollView
        ref={page}
        style={styles.grow}
        contentContainerStyle={[styles.phonePage, { paddingBottom: foot + NAV + FADE }]}
      >
        <View style={styles.phoneHead}>
          <Title
            size={TITLE}
            line={1.2}
            onDrawn={onTitle}
            accessible
            accessibilityRole="header"
            style={styles.title}
          >
            {WHOS_WORDS.stations}
          </Title>
          {live != null && <Status words={live} strong />}
        </View>
        {notice}
        <View
          style={[styles.counts, countsUnder && styles.countsStacked]}
          onLayout={fit.onCard}
          accessibilityRole="summary"
        >
          <MeasuredWords words={fit.words} size={13} weight="medium" onWidth={fit.onWidth} />
          {STANDINGS.map((standing, index) => (
            <Pressable
              key={standing}
              onPress={() => page.current?.scrollTo({ y: tops.current[standing] ?? 0 })}
              style={({ pressed }) => [
                styles.count,
                index > 0 && (countsUnder ? styles.countUnder : styles.countBeside),
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${counts[standing]} ${STANDING_WORDS[standing].count.join(' ')}`}
              testID={`demo.whosHere.count.${standing}`}
            >
              <Words
                size={24}
                line={1.15}
                weight="bold"
                tracking={-0.01}
                ink={COUNT_INK[standing]}
                figures
              >
                {String(counts[standing])}
              </Words>
              {(countsUnder
                ? [STANDING_WORDS[standing].count.join(' ')]
                : STANDING_WORDS[standing].count
              ).map((word) => (
                <Words key={word} size={13} weight="medium" ink={SECONDARY}>
                  {word}
                </Words>
              ))}
            </Pressable>
          ))}
        </View>
        {groups.map((group) => (
          <View
            key={group.standing}
            style={styles.group}
            onLayout={(e) => {
              tops.current[group.standing] = e.nativeEvent.layout.y;
            }}
            testID={`demo.whosHere.group.${group.standing}`}
          >
            <View style={styles.groupWord}>
              <Words size={15} weight="bold" accessible accessibilityRole="header">
                {STANDING_WORDS[group.standing].group}
              </Words>
            </View>
            <View style={styles.phoneCard}>
              {group.rows.map((row, index) => (
                <View key={row.station}>
                  {index > 0 && <Hairline inset={0} />}
                  <PhoneStation
                    row={row}
                    stacked={stacked}
                    open={opened === row.station}
                    onOpen={() => setOpened(opened === row.station ? null : row.station)}
                    offline={offline}
                    onCover={onCover}
                  />
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={[styles.fade, { height: foot + NAV + FADE - 20 }]} pointerEvents="none" />
      <View style={[styles.nav, { bottom: foot }]} accessibilityRole="tablist">
        <NavPlace words={WHOS_WORDS.people} glyph="users" onPress={() => go('whosPeople')} />
        <NavPlace words={WHOS_WORDS.stations} glyph="pin" on badge={counts.unstaffed} />
        <NavPlace words={WHOS_WORDS.hours} glyph="clock" onPress={() => go('whosHours')} />
      </View>
    </>
  );
}

const COUNT_INK: Record<Standing, string> = {
  unstaffed: NEED,
  part: HEED,
  full: JEWELS.emerald[0],
  none: SECONDARY,
};

function NavPlace({
  words,
  glyph,
  on = false,
  badge = 0,
  onPress,
}: {
  words: string;
  glyph: GlyphName;
  on?: boolean;
  badge?: number;
  onPress?: () => void;
}) {
  const ink = on ? tokens.colorAccent : SECONDARY;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.place, on && styles.placeOn, pressed && styles.pressed]}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={
        badge > 0 ? `${words} · ${badge} ${WHOS_WORDS.unstaffed.toLowerCase()}` : words
      }
      testID={`demo.whosHere.place.${words.toLowerCase()}`}
    >
      <View>
        <Glyph name={glyph} size={22} ink={ink} weight={2} />
        {badge > 0 && (
          <View style={[styles.badge, jewelFill('ruby')]}>
            <Words
              size={12}
              line={1}
              weight="bold"
              ink={tokens.colorCard}
              figures
              maxFontSizeMultiplier={1}
            >
              {String(badge)}
            </Words>
          </View>
        )}
      </View>
      <Words
        size={12}
        line={1.1}
        weight={on ? 'semibold' : 'medium'}
        ink={ink}
        maxFontSizeMultiplier={1.3}
      >
        {words}
      </Words>
    </Pressable>
  );
}

function countWeight({ standing }: StationRow): 'semibold' | 'medium' {
  return standing === 'unstaffed' || standing === 'part' ? 'semibold' : 'medium';
}

function CountWords({ row }: { row: StationRow }) {
  if (row.count == null) return null;

  return (
    <Words
      size={14}
      line={1.2}
      weight={countWeight(row)}
      ink={row.standing === 'unstaffed' ? NEED : row.standing === 'part' ? HEED : SECONDARY}
      figures
    >
      {row.count}
    </Words>
  );
}

function NoLead({ words, size }: { words: string; size: number }) {
  return (
    <View style={styles.warn}>
      <Mark name="failed" size={size} ink={HEED} weight={2.4} />
      <Words size={15} line={1.35} weight="semibold" ink={HEED} style={styles.shrinks}>
        {words}
      </Words>
    </View>
  );
}

function PhoneStation({
  row,
  stacked,
  open,
  offline,
  onOpen,
  onCover,
}: {
  row: StationRow;
  stacked: boolean;
  open: boolean;
  offline: boolean;
  onOpen: () => void;
  onCover: (station: string) => void;
}) {
  const opens = row.standing !== 'none';
  const fit = useStationFit(row, opens);
  const countUnder = stacked || fit.countUnder;
  const coverUnder = stacked || fit.coverUnder;
  const names = [
    { words: WHOS_WORDS.here, names: row.here },
    { words: WHOS_WORDS.notHere, names: row.absent },
  ].filter((one) => one.names.length > 0);

  return (
    <View style={styles.phoneRow}>
      <MeasuredWords words={fit.words} size={17} weight="semibold" onWidth={fit.onWidth} />
      {row.count != null && (
        <MeasuredWords
          words={[row.count]}
          size={14}
          weight={countWeight(row)}
          style={styles.figures}
          onWidth={fit.onWidth}
        />
      )}
      <View style={!coverUnder && styles.besideCover} onLayout={fit.onRow}>
        <Pressable
          onPress={onOpen}
          disabled={!opens}
          style={!coverUnder && styles.grow}
          accessible
          accessibilityRole={opens ? 'button' : 'text'}
          accessibilityState={opens ? { expanded: open } : {}}
          accessibilityLabel={row.heard}
          testID={`demo.whosHere.station.${row.station}`}
        >
          <View style={countUnder ? styles.nameStacked : styles.nameLine}>
            <View style={[styles.nameAndMark, countUnder && styles.nameAlone]}>
              <Words size={17} weight="semibold" style={styles.shrinks}>
                {row.station}
              </Words>
              {opens && (
                <View style={open && styles.turned}>
                  <Glyph
                    name="down"
                    size={STATION_ROW.chevron}
                    ink={tokens.colorInkTertiary}
                    weight={2.4}
                  />
                </View>
              )}
            </View>
            <CountWords row={row} />
          </View>
          {row.line != null && (
            <View style={!stacked && styles.under}>
              <DottedParts parts={row.line.split(' · ')} size={15} />
            </View>
          )}
          {row.warn != null && <NoLead words={row.warn} size={15} />}
        </Pressable>
        {row.cover && (
          <View
            style={coverUnder ? styles.coverUnder : styles.coverBeside}
            onLayout={fit.onCoverPill}
          >
            <CoverPill
              station={row.station}
              look="filled"
              tight
              offline={offline}
              onCover={onCover}
              testID={`demo.whosHere.cover.${row.station}`}
            />
          </View>
        )}
      </View>
      {row.cover && offline && <NeedsConnection />}
      {open && names.length > 0 && (
        <View style={styles.opened} testID={`demo.whosHere.opened.${row.station}`}>
          {names.map((one) => (
            <Words key={one.words} size={14} line={1.45} ink={SECONDARY}>
              <Words size={14} line={1.45} weight="semibold">
                {one.words}
              </Words>
              {`${stacked ? '\n' : ' · '}${one.names.join(', ')}`}
            </Words>
          ))}
        </View>
      )}
    </View>
  );
}

function Chip({
  count,
  jewel,
  filter = false,
}: {
  count: number;
  jewel: Jewel | null;
  filter?: boolean;
}) {
  return (
    <View
      style={[
        styles.chip,
        filter && styles.chipFilter,
        jewel == null ? styles.chipPlain : jewelFill(jewel),
      ]}
    >
      <Words
        size={13}
        line={1}
        weight="bold"
        ink={jewel == null ? SECONDARY : tokens.colorCard}
        figures
      >
        {String(count)}
      </Words>
    </View>
  );
}

function Pad({
  side,
  name,
  live,
  offline,
  notice,
  rows,
  people,
  view,
  onView,
  filter,
  onFilter,
  onTitle,
  onBack,
  onCover,
  go,
}: {
  side: boolean;
  name: string;
  live: string | null;
  offline: boolean;
  notice: ReactNode;
  rows: readonly StationRow[];
  people: People;
  view: WhosView;
  onView: (view: WhosView) => void;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onTitle: (size: number) => void;
  onBack: () => void;
  onCover: (station: string) => void;
  go: Go;
}) {
  const groups = padGroups(rows);
  const nobody = groups.find((group) => group.key === 'nobody')?.rows.length ?? 0;
  const sizes = filterCounts(people);
  const head = (
    <View style={styles.padHead}>
      <View style={styles.padTitle}>
        <Title
          size={TITLE}
          line={1.1}
          onDrawn={onTitle}
          accessible
          accessibilityRole="header"
          style={styles.title}
        >
          {W.title}
        </Title>
        {live != null && <Status words={live} strong={false} />}
      </View>
      <Pressable
        onPress={() => go('staffSearch')}
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}
        accessibilityRole="search"
        accessibilityLabel={WHOS_WORDS.search}
        testID="demo.whosHere.search"
      >
        <Glyph name="search" size={18} ink={SECONDARY} weight={2} />
        <Words size={16} ink={SECONDARY} numberOfLines={1} style={styles.shrinks}>
          {WHOS_WORDS.search}
        </Words>
      </Pressable>
    </View>
  );
  const peopleCards = (
    <>
      <View style={styles.track} accessibilityRole="radiogroup">
        {FILTERS.map((one) => (
          <Pressable
            key={one.key}
            onPress={() => onFilter(one.key)}
            style={[styles.segment, filter === one.key && styles.segmentOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: filter === one.key }}
            accessibilityLabel={`${one.words}, ${sizes[one.key]}`}
            testID={`demo.whosHere.filter.${one.key}`}
          >
            <Chip count={sizes[one.key]} jewel={one.jewel} filter />
            <Words size={14} line={1.2} weight="semibold" numberOfLines={1} style={styles.shrinks}>
              {one.words}
            </Words>
          </Pressable>
        ))}
      </View>
      {listsOf(people, filter).map((list) => (
        <Card key={list.key} title={list.title} count={list.people.length} jewel={null}>
          {list.people.map((person, index) => (
            <View key={person.id}>
              {index > 0 && <Hairline inset={AVATAR + 12} />}
              <Person person={person} offline={offline} onCover={onCover} go={go} />
            </View>
          ))}
        </Card>
      ))}
    </>
  );
  const stationCards = groups.map((group) => (
    <Card
      key={group.key}
      title={group.title}
      count={group.rows.length}
      jewel={GROUP_JEWEL[group.key]}
    >
      {group.rows.map((row, index) => (
        <View key={row.station}>
          {index > 0 && <Hairline inset={0} />}
          <PadStation row={row} offline={offline} onCover={onCover} />
        </View>
      ))}
    </Card>
  ));

  return (
    <>
      <View style={[styles.padBar, !side && styles.upright]}>
        <View style={styles.padBarLeft}>
          <BackPill words={WHOS_WORDS.staff} label={`${WHOS_WORDS.staff}, back`} onPress={onBack} />
          <Words size={15} weight="semibold" numberOfLines={1} style={styles.shrinks}>
            {name}
          </Words>
        </View>
        <View style={styles.padBarRight}>
          <Pill words={W.hoursWorked} glyph="clock" look="soft" bar onPress={() => go('hours')} />
          <Pill words={W.door} glyph="plus" look="jewel" bar onPress={() => go('door')} />
        </View>
      </View>
      <ScrollView
        style={styles.grow}
        contentContainerStyle={[styles.padPage, !side && styles.upright]}
      >
        {side ? (
          <View style={styles.sidePage}>
            <View style={styles.columns}>
              <View style={styles.main}>{head}</View>
              <View style={[styles.aside, styles.asideHead]}>
                <View style={[styles.asideTile, jewelFill('plum')]}>
                  <Glyph name="pin" size={16} ink={tokens.colorCard} weight={2.2} />
                </View>
                <Words
                  size={20}
                  weight="bold"
                  tracking={-0.01}
                  accessible
                  accessibilityRole="header"
                >
                  {WHOS_WORDS.stations}
                </Words>
              </View>
            </View>
            {notice}
            <View style={styles.columns}>
              <View style={styles.main}>{peopleCards}</View>
              <View style={styles.aside}>{stationCards}</View>
            </View>
          </View>
        ) : (
          <View style={styles.main}>
            {head}
            {notice}
            <View style={styles.switch} accessibilityRole="tablist">
              <Switch
                words={WHOS_WORDS.people}
                heard={switchHeard('people', people.notHere.length)}
                glyph="users"
                on={view === 'people'}
                count={people.notHere.length}
                jewel="topaz"
                mark="clock"
                onPress={() => onView('people')}
              />
              <Switch
                words={WHOS_WORDS.stations}
                heard={switchHeard('stations', nobody)}
                glyph="pin"
                on={view === 'stations'}
                count={nobody}
                jewel="ruby"
                mark="userX"
                onPress={() => onView('stations')}
              />
            </View>
            {view === 'people' ? peopleCards : stationCards}
          </View>
        )}
      </ScrollView>
    </>
  );
}

function Switch({
  words,
  heard,
  glyph,
  on,
  count,
  jewel,
  mark,
  onPress,
}: {
  words: string;
  heard: string;
  glyph: GlyphName;
  on: boolean;
  count: number;
  jewel: Jewel;
  mark: GlyphName;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.segment, styles.switchSide, on && styles.segmentOn]}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={heard}
      testID={`demo.whosHere.view.${words.toLowerCase()}`}
    >
      <Glyph name={glyph} size={18} ink={on ? tokens.colorInk : SECONDARY} weight={2} />
      <Words size={15} weight="semibold" ink={on ? tokens.colorInk : SECONDARY}>
        {words}
      </Words>
      {count > 0 && (
        <View style={[styles.switchChip, jewelFill(jewel)]}>
          <Glyph name={mark} size={12} ink={tokens.colorCard} weight={2.8} />
          <Words size={12} line={1} weight="bold" ink={tokens.colorCard} figures>
            {String(count)}
          </Words>
        </View>
      )}
    </Pressable>
  );
}

function Card({
  title,
  count,
  jewel,
  children,
}: {
  title: string;
  count: number;
  jewel: Jewel | null;
  children: ReactNode;
}) {
  return (
    <View style={styles.padCard}>
      <View style={styles.cardHead}>
        <Words size={15} weight="bold" accessible accessibilityRole="header">
          {title}
        </Words>
        <Chip count={count} jewel={jewel} />
      </View>
      {children}
    </View>
  );
}

const AVATAR = 36;

function Person({
  person,
  offline,
  onCover,
  go,
}: {
  person: PersonRow;
  offline: boolean;
  onCover: (station: string) => void;
  go: Go;
}) {
  const { cover } = person;

  return (
    <View style={person.pills.length > 0 ? styles.personTall : styles.person}>
      <View style={styles.personLine}>
        <View style={[styles.avatar, jewelFill('violet')]}>
          <Words size={13} line={1} weight="bold" ink={tokens.colorCard}>
            {person.initials}
          </Words>
        </View>
        <View
          style={[styles.personWords, person.pills.length > 0 && styles.clearOfPills]}
          accessible
          accessibilityLabel={[
            person.heard,
            person.facts,
            ...person.pills.map((pill) => pill.words),
          ]
            .concat(person.clockedIn ?? [])
            .join('. ')}
        >
          <Words size={16} weight="semibold" style={styles.personName}>
            {person.name}
          </Words>
          <View style={styles.grow}>
            <DottedParts parts={person.facts.split(' · ')} size={15} />
          </View>
        </View>
        {person.clockedIn != null && (
          <View style={styles.clocked}>
            <Glyph name="tick" size={15} ink={BOARD.colorDone} weight={3} />
            <Words size={15} ink={SECONDARY} figures>
              {person.clockedIn}
            </Words>
          </View>
        )}
        {person.addMobile && (
          <Pill words={W.addMobile} glyph="plus" look="soft" onPress={() => go('addMobile')} />
        )}
        {person.call && (
          <Pill
            words={W.call}
            glyph="device"
            look="soft"
            label={`${W.call} ${person.heard}`}
            onPress={() => go('call')}
          />
        )}
        {cover != null && (
          <CoverPill
            station={cover}
            look="soft"
            offline={offline}
            onCover={onCover}
            testID={`demo.whosHere.person.cover.${person.id}`}
          />
        )}
      </View>
      {person.pills.length > 0 && (
        <View style={styles.pills}>
          {person.pills.map((pill) => (
            <View key={pill.words} style={[styles.statePill, jewelFill(pill.tone)]}>
              <Glyph name={pill.mark} size={12} ink={tokens.colorCard} weight={2.8} />
              <Words size={12} line={1} weight="bold" ink={tokens.colorCard} figures>
                {pill.words}
              </Words>
            </View>
          ))}
        </View>
      )}
      {cover != null && offline && <NeedsConnection inset={AVATAR + 12} />}
    </View>
  );
}

function PadStation({
  row,
  offline,
  onCover,
}: {
  row: StationRow;
  offline: boolean;
  onCover: (station: string) => void;
}) {
  const lines = [
    ...(row.line != null && row.standing !== 'full' ? [row.line] : []),
    ...(row.here.length > 0 ? [row.here.join(', ')] : []),
    ...(row.covering != null ? [row.covering] : []),
  ];

  return (
    <View style={styles.padStation}>
      <View style={styles.padStationLine}>
        <View style={styles.grow}>
          <View style={styles.padStationName}>
            <Words
              size={16}
              weight="semibold"
              accessible
              accessibilityLabel={row.heard}
              testID={`demo.whosHere.station.${row.station}`}
            >
              {row.station}
            </Words>
          </View>
          <View style={styles.padStationUnder}>
            {lines.map((line) => (
              <DottedParts key={line} parts={line.split(' · ')} size={15} />
            ))}
            {row.warn != null && <NoLead words={row.warn} size={14} />}
          </View>
        </View>
        {row.cover && (
          <CoverPill
            station={row.station}
            look="soft"
            offline={offline}
            onCover={onCover}
            testID={`demo.whosHere.cover.${row.station}`}
          />
        )}
      </View>
      {row.cover && offline && <NeedsConnection />}
    </View>
  );
}

const TITLE = 28;
const NAV = 64;
const FADE = 44;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BOARD.colorPage },
  outside: { flex: 1, alignItems: 'center', backgroundColor: tokens.colorBorder },
  grow: { flex: 1, minWidth: 0 },
  shrinks: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  column: { flexDirection: 'column', alignItems: 'flex-start' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingBottom: 3 },
  notLive: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: BOARD.colorDone },
  backPill: {
    flexShrink: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 16,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 13,
    paddingRight: 16,
    borderRadius: 22,
  },
  pillTight: { gap: 6, paddingLeft: 11, paddingRight: 14 },
  pillOn: { backgroundColor: tokens.colorAccent },
  pillOff: { backgroundColor: BOARD.colorHairline },
  needsConnection: { marginTop: 6 },
  pillSoft: { backgroundColor: tokens.colorAccentTint },
  phoneBar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 20,
  },
  phonePage: { paddingTop: 4, paddingHorizontal: 20 },
  phoneHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    columnGap: 10,
    marginBottom: 10,
  },
  counts: {
    flexDirection: 'row',
    marginBottom: 16,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
    overflow: 'hidden',
  },
  countsStacked: { flexDirection: 'column' },
  count: {
    flex: 1,
    minHeight: 75,
    paddingVertical: 7,
    paddingLeft: COUNT_CELL.left,
    paddingRight: COUNT_CELL.right,
  },
  countBeside: { borderLeftWidth: COUNT_CELL.rule, borderLeftColor: tokens.colorBorder },
  countUnder: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  group: { marginBottom: 16, gap: 8 },
  groupWord: { minHeight: 24, paddingHorizontal: 4, justifyContent: 'center' },
  phoneCard: {
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  phoneRow: { paddingVertical: 12 },
  figures: { fontVariant: ['tabular-nums'] },
  besideCover: { flexDirection: 'row', alignItems: 'flex-start', gap: STATION_ROW.gap },
  nameLine: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: STATION_ROW.gap,
  },
  nameStacked: { alignItems: 'flex-start', gap: 2 },
  nameAlone: { flex: 0, alignSelf: 'stretch' },
  title: { letterSpacing: -0.56 },
  nameAndMark: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: STATION_ROW.chevronGap,
  },
  under: { marginTop: 2 },
  warn: { marginTop: 2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  coverBeside: { marginTop: 1 },
  turned: { transform: [{ rotate: '180deg' }] },
  opened: { marginTop: 8, gap: 4 },
  coverUnder: { marginTop: 8, alignSelf: 'flex-start' },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: BOARD.footFade,
  },
  nav: {
    position: 'absolute',
    left: 18,
    right: 18,
    height: NAV,
    flexDirection: 'row',
    padding: 4,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: 32,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 2px 10px rgba(13,13,18,0.06)',
  },
  place: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 27 },
  placeOn: { backgroundColor: tokens.colorAccentTint },
  badge: {
    position: 'absolute',
    left: 13,
    top: -6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minWidth: 28,
    height: 22,
    paddingHorizontal: 8,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipFilter: { minWidth: 30, height: 24, borderRadius: 12 },
  chipPlain: { backgroundColor: tokens.colorNeutralFill },
  padBar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 28,
  },
  padBarLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  padBarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  padPage: { paddingTop: 4, paddingHorizontal: 28, paddingBottom: 96 },
  upright: { paddingHorizontal: 32 },
  sidePage: { gap: 12 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  main: { flex: 1, minWidth: 0, gap: 12 },
  aside: { width: 380, gap: 12 },
  asideHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  asideTile: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padHead: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  padTitle: { flexShrink: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 14 },
  search: {
    width: 300,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 12,
    backgroundColor: tokens.colorCard,
  },
  track: {
    flexDirection: 'row',
    gap: 2,
    padding: 2,
    borderRadius: 16,
    backgroundColor: tokens.colorNeutralFill,
  },
  segment: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 6,
    borderRadius: 14,
  },
  segmentOn: {
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(20,22,28,0.10), 0 2px 8px rgba(20,22,28,0.06)',
  },
  switch: {
    flexDirection: 'row',
    gap: 2,
    padding: 4,
    borderRadius: 26,
    backgroundColor: tokens.colorNeutralFill,
  },
  switchSide: { borderRadius: 22 },
  switchChip: {
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 6,
    paddingRight: 8,
    borderRadius: 12,
  },
  padCard: {
    paddingVertical: 4,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  cardHead: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8 },
  person: { paddingVertical: 4 },
  personTall: { paddingTop: 4, paddingBottom: 8 },
  personLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personWords: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  clearOfPills: { paddingVertical: 10 },
  personName: { width: 168 },
  clocked: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pills: { marginTop: -6, marginLeft: AVATAR + 12, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statePill: {
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 7,
    paddingRight: 9,
    borderRadius: 12,
  },
  padStation: { paddingTop: 4, paddingBottom: 8 },
  padStationLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  padStationName: { minHeight: 44, justifyContent: 'center' },
  padStationUnder: { marginTop: -8 },
});

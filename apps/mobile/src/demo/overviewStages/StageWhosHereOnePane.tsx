import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Title } from '../../components/Title.tsx';
import { capInDisc, wordsIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { W } from '../whosHere/WhosHereModel.ts';
import { AtFirstLine, DottedParts, Hairline, Mark, Words } from './StageMarks.tsx';
import { StageNotLive } from './StageNotLive.tsx';
import {
  BAR_GAP,
  SWITCH,
  TRACK,
  filterColumns,
  nameBeside,
  scrollClear,
  shareRow,
  unitsKept,
} from './overviewStagesFit.ts';
import { type Destination, WORDS } from './overviewStagesRules.ts';
import { BOARD, JEWELS, type Jewel, jewelFill } from './overviewStagesTokens.ts';
import {
  FILTERS,
  type Filter,
  GROUP_JEWEL,
  type People,
  type PersonRow,
  type StationRow,
  WHOS_WORDS,
  type WhosAt,
  type WhosView,
  filterCounts,
  listsOf,
  padGroups,
  switchHeard,
} from './overviewStagesWhosHere.ts';
import { type RowKept, rowKept } from './rowKept.ts';
import { useBeside } from './useBeside.ts';
import { UnderFade, useFadedFoot, usePressClear } from './usePressClear.ts';
import { useWhosWindow } from './useWhosWindow.ts';
import { useWidths } from './useWidths.ts';

const SECONDARY = tokens.colorInkSecondary;
const HEED = JEWELS.topaz[0];
const TITLE = 28;
const AVATAR = 40;
const INITIALS = 14;
const LINE = 1.3;
const FADE = 28;
const ROOM = 28;
const FOOT = 96;
const SIDE_PAD = 6;
const SETTLES_MS = 400;

type OnCover = (station: string, from: ViewInstance | null) => void;

/** Who's here on an iPad from the first accessibility size on: People or Stations, whichever way up, every word at the chosen size. The bar keeps its two actions on as many rows as they need; in a narrow window they lead the page instead. */
export function WhosHereOnePane({
  name,
  live,
  stale,
  rows,
  people,
  view,
  onView,
  filter,
  onFilter,
  opensAt,
  room,
  onTitle,
  onBack,
  onCover,
  go,
}: {
  name: string;
  live: string | null;
  stale: string | null;
  rows: readonly StationRow[];
  people: People;
  view: WhosView;
  onView: (view: WhosView) => void;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  opensAt: WhosAt | null;
  /** What a message at the foot takes of the page. */
  room: number;
  onTitle: (size: number) => void;
  onBack: () => void;
  onCover: OnCover;
  go: (to: Destination) => void;
}) {
  const { narrow, edge } = useWhosWindow();
  const insets = useSafeAreaInsets();
  const frame = useRef<ViewInstance | null>(null);
  const page = useRef<ScrollViewInstance | null>(null);
  const cover = useRef<ViewInstance | null>(null);
  const fade = FADE + Math.max(insets.bottom, 20);
  const foot = useFadedFoot(frame, fade);
  const offline = stale != null;
  const groups = padGroups(rows);
  const nobody = groups.find((group) => group.key === 'nobody')?.rows.length ?? 0;
  const sides = { paddingHorizontal: edge };
  const bar = useWidths();
  const named = useWidths();
  const beside = nameBeside({
    across: (bar.widths.across ?? Infinity) - 2 * edge,
    staff: bar.widths.staff ?? 0,
    words: Object.values(named.widths),
  });
  const first =
    view === 'people'
      ? people.notHere.find((one) => one.cover != null)?.id
      : rows.find((row) => row.cover)?.station;
  const [spot] = useState(rowKept);
  useReadOut(stale);
  useEffect(() => spot.moves((y) => page.current?.scrollTo({ y, animated: false })), [spot]);
  useEffect(() => spot.relisted(), [spot, view, filter]);
  useOpensClear({ on: opensAt === 'cover', page, frame, cover, fade });

  const actions = (
    <View style={styles.actions}>
      <BarPill words={W.hoursWorked} glyph="clock" look="soft" onPress={() => go('hours')} />
      <BarPill words={W.door} glyph="plus" look="jewel" onPress={() => go('door')} />
    </View>
  );

  return (
    <>
      <View style={[styles.bar, sides]} onLayout={bar.onWidth('across')} testID="demo.whosHere.bar">
        <View style={[styles.named, !beside && styles.nameUnder]} testID="demo.whosHere.named">
          <View style={styles.whole} onLayout={bar.onWidth('staff')}>
            <BarPill
              words={WHOS_WORDS.staff}
              glyph="back"
              look="card"
              label={`${WHOS_WORDS.staff}, back`}
              onPress={onBack}
              testID="demo.whosHere.back"
            />
          </View>
          <Words size={15} weight="semibold" accessible style={styles.shrinks}>
            {name}
          </Words>
          <Unseen>
            {wordsIn([name]).map((word) => (
              <View key={word} onLayout={named.onWidth(word)}>
                <Words size={15} weight="semibold">
                  {word}
                </Words>
              </View>
            ))}
          </Unseen>
        </View>
        {!narrow && actions}
      </View>
      <UnderFade.Provider value={foot.covered}>
        <View ref={frame} collapsable={false} onLayout={foot.onLaid} style={styles.fill}>
          <ScrollView
            ref={page}
            style={styles.fill}
            contentContainerStyle={[
              styles.page,
              sides,
              { paddingBottom: room > 0 ? room + ROOM : FOOT },
            ]}
            onScroll={({ nativeEvent }) =>
              spot.scrolled(nativeEvent.contentOffset.y, nativeEvent.layoutMeasurement.width)
            }
            onLayout={({ nativeEvent }) =>
              spot.laidOut(nativeEvent.layout.width, nativeEvent.layout.height)
            }
            onContentSizeChange={(_width, tall) => spot.grew(tall)}
            onTouchStart={spot.touched}
            scrollEventThrottle={16}
            testID="demo.whosHere.onePane"
          >
            {narrow && actions}
            <View style={styles.head}>
              <Title
                size={TITLE}
                line={LINE}
                onDrawn={onTitle}
                accessible
                accessibilityRole="header"
                style={styles.title}
              >
                {W.title}
              </Title>
              {live != null && <Live words={live} />}
            </View>
            {stale != null && <StageNotLive words={stale} testID="demo.whosHere.notLive" />}
            <Search onPress={() => go('staffSearch')} />
            <Switch view={view} onView={onView} notHere={people.notHere.length} nobody={nobody} />
            {view === 'people' && (
              <>
                <Filters counts={filterCounts(people)} filter={filter} onFilter={onFilter} />
                {listsOf(people, filter).map((list) => (
                  <Card
                    key={list.key}
                    id={list.key}
                    spot={spot}
                    title={list.title}
                    count={list.people.length}
                    jewel={null}
                    inset={AVATAR + 12}
                  >
                    {list.people.map((person) => (
                      <Person
                        key={person.id}
                        person={person}
                        offline={offline}
                        coverRef={person.id === first ? cover : null}
                        onCover={onCover}
                        go={go}
                      />
                    ))}
                  </Card>
                ))}
              </>
            )}
            {view === 'stations' &&
              groups.map((group) => (
                <Card
                  key={group.key}
                  id={group.key}
                  spot={spot}
                  title={group.title}
                  count={group.rows.length}
                  jewel={GROUP_JEWEL[group.key]}
                >
                  {group.rows.map((row) => (
                    <Station
                      key={row.station}
                      row={row}
                      offline={offline}
                      coverRef={row.station === first ? cover : null}
                      onCover={onCover}
                    />
                  ))}
                </Card>
              ))}
          </ScrollView>
          <View style={[styles.fade, { height: fade }]} pointerEvents="none" />
        </View>
      </UnderFade.Provider>
    </>
  );
}

/** Opens a page scrolled to where the first Cover ends clear of the fade. */
function useOpensClear({
  on,
  page,
  frame,
  cover,
  fade,
}: {
  on: boolean;
  page: RefObject<ScrollViewInstance | null>;
  frame: RefObject<ViewInstance | null>;
  cover: RefObject<ViewInstance | null>;
  fade: number;
}) {
  useEffect(() => {
    if (!on) return undefined;
    const later = setTimeout(
      () =>
        frame.current?.measureInWindow((_x, top, _wide, tall) =>
          cover.current?.measureInWindow((_left, at, _across, high) =>
            page.current?.scrollTo({
              y: scrollClear({ bottom: at + high, fade: top + tall - fade, room: ROOM }),
              animated: false,
            }),
          ),
        ),
      SETTLES_MS,
    );

    return () => clearTimeout(later);
  }, [on, page, frame, cover, fade]);
}

function BarPill({
  words,
  glyph,
  look,
  label = words,
  onPress,
  testID,
}: {
  words: string;
  glyph: GlyphName;
  look: 'card' | 'soft' | 'jewel';
  label?: string;
  onPress: () => void;
  testID?: string;
}) {
  const beside = useBeside(15);
  const ink = {
    card: tokens.colorInk,
    soft: tokens.colorAccent,
    jewel: tokens.colorCard,
  }[look];

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.barPill,
        look === 'card' && styles.backPill,
        look === 'soft' && styles.soft,
        look === 'jewel' && jewelFill('violet'),
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name={glyph} size={beside()} ink={ink} weight={2.4} />
      <Words size={15} weight="semibold" ink={ink} style={styles.shrinks}>
        {words}
      </Words>
    </Pressable>
  );
}

function Live({ words }: { words: string }) {
  const dot = useBeside(14)(0.5);

  return (
    <View style={styles.live} accessible accessibilityRole="text" accessibilityLabel={words}>
      <AtFirstLine on words={14} mark={dot}>
        <View style={[styles.liveDot, { width: dot, height: dot, borderRadius: dot / 2 }]} />
      </AtFirstLine>
      <Words size={14} ink={SECONDARY} figures style={styles.shrinks}>
        {words}
      </Words>
    </View>
  );
}

function Search({ onPress }: { onPress: () => void }) {
  const mark = useBeside(16)();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.search, pressed && styles.pressed]}
      accessibilityRole="search"
      accessibilityLabel={WHOS_WORDS.search}
      testID="demo.whosHere.search"
    >
      <Glyph name="search" size={mark} ink={SECONDARY} weight={2} />
      <Words size={16} ink={SECONDARY} style={styles.shrinks}>
        {WHOS_WORDS.search}
      </Words>
    </Pressable>
  );
}

/** People or Stations, side by side while both words are whole there and one over the other where they are not. */
function Switch({
  view,
  onView,
  notHere,
  nobody,
}: {
  view: WhosView;
  onView: (view: WhosView) => void;
  notHere: number;
  nobody: number;
}) {
  const { widths, onWidth } = useWidths();
  const { track = Infinity, ...drawn } = widths;
  const beside = shareRow({ track, widest: Math.max(0, ...Object.values(drawn)), of: SWITCH });

  return (
    <View
      style={[styles.switch, !beside && styles.switchUnder]}
      accessibilityRole="tablist"
      onLayout={onWidth('track')}
      testID="demo.whosHere.switch"
    >
      <Unseen>
        {[WHOS_WORDS.people, WHOS_WORDS.stations].map((words) => (
          <View key={words} style={styles.sideWord} onLayout={onWidth(words)}>
            <Words size={15} weight="semibold">
              {words}
            </Words>
          </View>
        ))}
      </Unseen>
      <Side
        words={WHOS_WORDS.people}
        heard={switchHeard('people', notHere)}
        glyph="users"
        on={view === 'people'}
        shares={beside}
        count={notHere}
        jewel="topaz"
        mark="clock"
        onPress={() => onView('people')}
      />
      <Side
        words={WHOS_WORDS.stations}
        heard={switchHeard('stations', nobody)}
        glyph="pin"
        on={view === 'stations'}
        shares={beside}
        count={nobody}
        jewel="ruby"
        mark="userX"
        onPress={() => onView('stations')}
      />
    </View>
  );
}

function Side({
  words,
  heard,
  glyph,
  on,
  shares,
  count,
  jewel,
  mark,
  onPress,
}: {
  words: string;
  heard: string;
  glyph: GlyphName;
  on: boolean;
  shares: boolean;
  count: number;
  jewel: Jewel;
  mark: GlyphName;
  onPress: () => void;
}) {
  const beside = useBeside(15);
  const inChip = useBeside(12);
  const ink = on ? tokens.colorInk : SECONDARY;

  return (
    <Pressable
      onPress={onPress}
      style={[styles.side, shares && styles.shares, on && styles.on]}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={heard}
      testID={`demo.whosHere.view.${words.toLowerCase()}`}
    >
      <Glyph name={glyph} size={beside()} ink={ink} weight={2} />
      <Words size={15} weight="semibold" ink={ink}>
        {words}
      </Words>
      {count > 0 && (
        <View style={[styles.markChip, jewelFill(jewel)]}>
          <Glyph name={mark} size={inChip()} ink={tokens.colorCard} weight={2.8} />
          <Figure size={12} count={count} ink={tokens.colorCard} />
        </View>
      )}
    </Pressable>
  );
}

const inRows = (columns: number) =>
  FILTERS.flatMap((_one, index) =>
    index % columns === 0 ? [FILTERS.slice(index, index + columns)] : [],
  );

function Filters({
  counts,
  filter,
  onFilter,
}: {
  counts: Record<Filter, number>;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  const { widths, onWidth } = useWidths();
  const { track, ...drawn } = widths;
  const columns =
    track == null ? 2 : filterColumns({ track, widest: Math.max(0, ...Object.values(drawn)) });

  return (
    <View style={styles.track} accessibilityRole="radiogroup" onLayout={onWidth('track')}>
      <Unseen>
        {FILTERS.map((one) => (
          <View key={one.key} style={styles.segment} onLayout={onWidth(one.key)}>
            <Chip count={counts[one.key]} jewel={one.jewel} />
            <Words size={14} weight="semibold">
              {one.words}
            </Words>
          </View>
        ))}
      </Unseen>
      {inRows(columns).map((row) => (
        <View key={row[0]?.key} style={styles.trackRow}>
          {row.map((one) => (
            <Pressable
              key={one.key}
              onPress={() => onFilter(one.key)}
              style={[styles.segment, styles.shares, filter === one.key && styles.on]}
              accessibilityRole="radio"
              accessibilityState={{ checked: filter === one.key }}
              accessibilityLabel={`${one.words}, ${counts[one.key]}`}
              testID={`demo.whosHere.filter.${one.key}`}
            >
              <Chip count={counts[one.key]} jewel={one.jewel} />
              <Words size={14} weight="semibold" style={styles.shrinks}>
                {one.words}
              </Words>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Drawn to be measured, on one line however narrow the page. */
function Unseen({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.unseen}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}

function Chip({ count, jewel }: { count: number; jewel: Jewel | null }) {
  return (
    <View style={[styles.chip, jewel == null ? styles.chipPlain : jewelFill(jewel)]}>
      <Figure size={13} count={count} ink={jewel == null ? SECONDARY : tokens.colorCard} />
    </View>
  );
}

/** A chip's number, in the middle of a chip less tall than a line of its size. */
function Figure({ size, count, ink }: { size: number; count: number; ink: string }) {
  const trim = useBeside(size)((LINE - 1) / 2);

  return (
    <Words size={size} weight="bold" ink={ink} figures style={{ marginVertical: -trim }}>
      {String(count)}
    </Words>
  );
}

function Card({
  id,
  spot,
  title,
  count,
  jewel,
  inset = 0,
  children,
}: {
  id: string;
  spot: RowKept;
  title: string;
  count: number;
  jewel: Jewel | null;
  inset?: number;
  children: readonly ReactElement[];
}) {
  useEffect(() => () => spot.cardGone(id), [spot, id]);

  return (
    <View
      style={styles.card}
      onLayout={({ nativeEvent }) => spot.cardLaid(id, nativeEvent.layout)}
      testID={`demo.whosHere.card.${id}`}
    >
      <View style={styles.cardHead}>
        <Words size={15} weight="bold" accessible accessibilityRole="header" style={styles.shrinks}>
          {title}
        </Words>
        <Chip count={count} jewel={jewel} />
      </View>
      {children.map((child, index) => (
        <CardRow key={child.key} id={String(child.key)} card={id} spot={spot}>
          {index > 0 && <Hairline inset={inset} />}
          {child}
        </CardRow>
      ))}
    </View>
  );
}

function CardRow({
  id,
  card,
  spot,
  children,
}: {
  id: string;
  card: string;
  spot: RowKept;
  children: ReactNode;
}) {
  useEffect(() => () => spot.rowGone(id), [spot, id]);

  return (
    <View
      style={styles.row}
      onLayout={({ nativeEvent }) => spot.rowLaid(id, { ...nativeEvent.layout, card })}
      testID={`demo.whosHere.row.${id}`}
    >
      {children}
    </View>
  );
}

/** A labelled action. Its words and mark take no touches, so what is touched is always the button itself. */
function Action({
  words,
  glyph,
  label = words,
  off = false,
  viewRef,
  onPress,
  testID,
}: {
  words: string;
  glyph: GlyphName;
  label?: string;
  off?: boolean;
  viewRef?: RefObject<ViewInstance | null> | null;
  onPress: (from: ViewInstance | null) => void;
  testID?: string;
}) {
  const mark = useBeside(15)();
  const button = useRef<ViewInstance | null>(null);
  const clear = usePressClear();
  const ink = off ? SECONDARY : tokens.colorAccent;

  return (
    <View ref={viewRef ?? null} collapsable={false} style={styles.whole} {...clear}>
      <Pressable
        ref={button}
        onPress={() => onPress(button.current)}
        disabled={off}
        style={({ pressed }) => [
          styles.action,
          off ? styles.off : styles.soft,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off }}
        testID={testID}
      >
        <View style={styles.actionWords} pointerEvents="none">
          <Glyph name={glyph} size={mark} ink={ink} weight={2.4} />
          <Words size={15} weight="semibold" ink={ink} style={styles.actionLabel}>
            {words}
          </Words>
        </View>
      </Pressable>
    </View>
  );
}

/** Cover for a station. Off while there is no connection, with the reason beside it where both fit on one row and under it where they do not, and said with it. */
function CoverAction({
  station,
  offline,
  viewRef,
  onCover,
  testID,
}: {
  station: string;
  offline: boolean;
  viewRef: RefObject<ViewInstance | null> | null;
  onCover: OnCover;
  testID: string;
}) {
  return (
    <>
      <Action
        words="Cover"
        glyph={offline ? 'wifiOff' : 'arrow'}
        label={offline ? `${W.cover(station)}. ${WORDS.needsConnection}` : W.cover(station)}
        off={offline}
        viewRef={viewRef}
        onPress={(from) => onCover(station, from)}
        testID={testID}
      />
      {offline && (
        <Words
          size={15}
          ink={SECONDARY}
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.whole}
          testID="demo.whosHere.needsConnection"
        >
          {WORDS.needsConnection}
        </Words>
      )}
    </>
  );
}

function StatePill({ jewel, mark, words }: { jewel: Jewel; mark: GlyphName; words: string }) {
  const side = useBeside(12)();

  return (
    <View style={[styles.statePill, jewelFill(jewel)]}>
      <AtFirstLine on words={12} line={1.25} mark={side}>
        <Glyph name={mark} size={side} ink={tokens.colorCard} weight={2.8} />
      </AtFirstLine>
      <Words
        size={12}
        line={1.25}
        weight="bold"
        ink={tokens.colorCard}
        figures
        style={styles.shrinks}
      >
        {unitsKept(words)}
      </Words>
    </View>
  );
}

function Person({
  person,
  offline,
  coverRef,
  onCover,
  go,
}: {
  person: PersonRow;
  offline: boolean;
  coverRef: RefObject<ViewInstance | null> | null;
  onCover: OnCover;
  go: (to: Destination) => void;
}) {
  const { cover, clockedIn, nobodyOn } = person;
  const tick = useBeside(15)();
  const pills = [
    ...person.pills.map((pill) => ({ jewel: pill.tone, mark: pill.mark, words: pill.words })),
    ...(nobodyOn == null
      ? []
      : [{ jewel: 'ruby' as const, mark: 'userX' as const, words: W.nobodyHereOn(nobodyOn) }]),
  ];

  return (
    <View style={styles.person}>
      <AtFirstLine on words={16} mark={AVATAR}>
        <View style={[styles.avatar, jewelFill('violet')]}>
          <Words
            size={INITIALS}
            weight="bold"
            ink={tokens.colorCard}
            maxFontSizeMultiplier={capInDisc(AVATAR, INITIALS)}
            importantForAccessibility="no"
          >
            {person.initials}
          </Words>
        </View>
      </AtFirstLine>
      <View style={styles.fill}>
        <View
          accessible
          accessibilityLabel={[
            person.heard,
            person.facts,
            ...pills.map((pill) => pill.words),
            ...(clockedIn == null ? [] : [clockedIn]),
          ].join('. ')}
        >
          <Words size={16} weight="semibold">
            {person.name}
          </Words>
          <View style={styles.under}>
            <DottedParts parts={person.facts.split(' · ')} size={15} line={LINE} />
          </View>
          {clockedIn != null && (
            <View style={[styles.under, styles.clocked]}>
              <AtFirstLine on words={15} mark={tick}>
                <Glyph name="tick" size={tick} ink={BOARD.colorDone} weight={3} />
              </AtFirstLine>
              <Words size={15} ink={SECONDARY} figures style={styles.shrinks}>
                {unitsKept(clockedIn)}
              </Words>
            </View>
          )}
          {pills.length > 0 && (
            <View style={styles.pills}>
              {pills.map((pill) => (
                <StatePill key={pill.words} {...pill} />
              ))}
            </View>
          )}
        </View>
        {(person.addMobile || person.call || cover != null) && (
          <View style={styles.does}>
            {person.addMobile && (
              <Action words={W.addMobile} glyph="plus" onPress={() => go('addMobile')} />
            )}
            {person.call && (
              <Action
                words={W.call}
                glyph="device"
                label={`${W.call} ${person.heard}`}
                onPress={() => go('call')}
              />
            )}
            {cover != null && (
              <CoverAction
                station={cover}
                offline={offline}
                viewRef={coverRef}
                onCover={onCover}
                testID={`demo.whosHere.person.cover.${person.id}`}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

function Station({
  row,
  offline,
  coverRef,
  onCover,
}: {
  row: StationRow;
  offline: boolean;
  coverRef: RefObject<ViewInstance | null> | null;
  onCover: OnCover;
}) {
  const mark = useBeside(15)();
  const lines = [
    ...(row.line != null && row.standing !== 'full' ? [row.line] : []),
    ...(row.here.length > 0 ? [row.here.join(', ')] : []),
    ...(row.covering != null ? [row.covering] : []),
  ];

  return (
    <View style={styles.station}>
      <Words
        size={16}
        weight="semibold"
        accessible
        accessibilityLabel={row.heard}
        testID={`demo.whosHere.station.${row.station}`}
      >
        {row.station}
      </Words>
      {lines.map((line) => (
        <View key={line} style={styles.under} accessible accessibilityLabel={line}>
          <DottedParts parts={line.split(' · ')} size={15} line={LINE} />
        </View>
      ))}
      {row.warn != null && (
        <View style={[styles.under, styles.clocked]}>
          <AtFirstLine on words={15} mark={mark}>
            <Mark name="failed" size={mark} ink={HEED} weight={2.4} />
          </AtFirstLine>
          <Words size={15} weight="semibold" ink={HEED} style={styles.shrinks}>
            {row.warn}
          </Words>
        </View>
      )}
      {row.cover && (
        <View style={styles.stationDoes}>
          <CoverAction
            station={row.station}
            offline={offline}
            viewRef={coverRef}
            onCover={onCover}
            testID={`demo.whosHere.cover.${row.station}`}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrinks: { flexShrink: 1, minWidth: 0 },
  whole: { maxWidth: '100%' },
  pressed: { opacity: 0.7 },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 24,
    rowGap: 8,
    paddingVertical: 6,
  },
  named: {
    maxWidth: '100%',
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: BAR_GAP,
  },
  nameUnder: { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  actions: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  barPill: {
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingLeft: 14,
    paddingRight: 18,
    borderRadius: 22,
  },
  backPill: { backgroundColor: tokens.colorCard },
  soft: { backgroundColor: tokens.colorAccentTint },
  off: { backgroundColor: BOARD.colorHairline },
  page: { gap: 12 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16 },
  title: { letterSpacing: -0.56 },
  live: { maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  liveDot: { backgroundColor: BOARD.colorDone },
  search: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 12,
    backgroundColor: tokens.colorCard,
  },
  switch: {
    flexDirection: 'row',
    gap: SWITCH.gap,
    padding: SWITCH.pad,
    borderRadius: 26,
    backgroundColor: tokens.colorNeutralFill,
  },
  switchUnder: { flexDirection: 'column' },
  side: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'center',
    columnGap: 8,
    rowGap: 2,
    paddingVertical: 7,
    paddingHorizontal: SIDE_PAD,
    borderRadius: 22,
  },
  sideWord: { paddingHorizontal: SIDE_PAD },
  on: {
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(20,22,28,0.10), 0 2px 8px rgba(20,22,28,0.06)',
  },
  markChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 100,
  },
  track: {
    gap: TRACK.gap,
    padding: TRACK.pad,
    borderRadius: 16,
    backgroundColor: tokens.colorNeutralFill,
  },
  trackRow: { flexDirection: 'row', gap: TRACK.gap },
  unseen: { position: 'absolute', width: 4000, flexDirection: 'row', opacity: 0 },
  segment: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  shares: { flex: 1, minWidth: 0 },
  chip: {
    minWidth: 30,
    alignItems: 'center',
    paddingVertical: 3,
    paddingHorizontal: 14,
    borderRadius: 100,
  },
  chipPlain: { backgroundColor: tokens.colorNeutralFill },
  card: {
    paddingTop: 8,
    paddingHorizontal: 18,
    paddingBottom: 4,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { alignSelf: 'stretch' },
  person: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingTop: 14,
    paddingBottom: 14,
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  under: { marginTop: 2 },
  clocked: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  pills: { marginTop: 4, alignItems: 'flex-start', gap: 6 },
  statePill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 32,
  },
  does: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  action: { minHeight: 44, paddingVertical: 7, paddingHorizontal: 18, borderRadius: 22 },
  actionWords: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionLabel: { flexShrink: 1, minWidth: 0, textAlign: 'center' },
  station: { paddingTop: 11, paddingBottom: 12 },
  stationDoes: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 4,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: BOARD.footFade,
  },
});

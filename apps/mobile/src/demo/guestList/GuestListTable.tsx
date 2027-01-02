import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { stacksOnTablet } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { CheckInButton } from './CheckInButton.tsx';
import { EventKept, restsAt } from './EventKept.tsx';
import {
  AllergyChip,
  Avatar,
  CountLine,
  DraftCard,
  EmptyCard,
  Fold,
  LOOK,
  NeedTag,
  NoMatch,
  OVER_PRESS,
  ReminderButton,
  RowPress,
  SearchField,
  StatusWord,
  Summary,
} from './GuestListParts.tsx';
import { GuestRows } from './GuestListGrown.tsx';
import { ChangedFailed, GuestsTitle } from './GuestListRead.tsx';
import { Filter, type ListProps } from './GuestListPhone.tsx';
import {
  type Capabilities,
  type Found,
  companionStandings,
  foldOpen,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import { useListWords } from './GuestListSpeech.tsx';
import { NotRepliedLine } from './NotRepliedLine.tsx';
import type { ListWords } from './guestListWords.ts';
import { placeOf } from './grownRows.ts';
import type { Shape } from './rowHeights.ts';
import { restsOver, useKeysOver, useRestsThere } from './rowsOverKeys.ts';
import { LIST_TOP, useTabletList } from './useTabletList.ts';

const SECONDARY = tokens.colorInkSecondary;
const NOBODY: readonly Found[] = [];
const SEARCH = 48;
const PIN_TOP = 8;
const PIN_FOOT = 10;
const PINNED = PIN_TOP + SEARCH + PIN_FOOT;
const NAMES = 44;
const KEPT_ABOVE = 2;
const SIDE = tokens.space5xl;

const BESIDE_PRESS = { pointerEvents: 'box-none' } as const;

type Column = keyof ListWords['COLUMNS'];

/** Each column's share of the table: its side, upright, and for a member who reads no needs. */
function sharesOf(
  upright: boolean,
  caps: Capabilities,
  grown: boolean,
): Partial<Record<Column, number>> {
  if (!caps.readsNeeds) return { name: 36, status: 18, group: 22, companions: 24 };
  if (upright && grown) return { name: 26, status: 16, group: 14, needs: 17.5, companions: 26.5 };

  return upright
    ? { name: 29.5, status: 16, group: 15, needs: 14.5, companions: 25 }
    : { name: 27, status: 16, group: 15, needs: 18, companions: 24 };
}

function Cell({
  share,
  first = false,
  overPress = false,
  children,
}: {
  share: number | undefined;
  first?: boolean;
  overPress?: boolean;
  children?: React.ReactNode;
}) {
  if (share == null) return null;

  return (
    <View
      style={[styles.cell, first && styles.cellFirst, { flex: share }]}
      {...(overPress ? OVER_PRESS : BESIDE_PRESS)}
    >
      {children}
    </View>
  );
}

function Names({ shares }: { shares: Partial<Record<Column, number>> }) {
  const { COLUMNS } = useListWords();
  return (
    <View style={styles.names}>
      {(Object.keys(COLUMNS) as Column[]).map((column) => (
        <Cell key={column} share={shares[column]} first={column === 'name'}>
          <Words size={13} line={1.25} weight="semibold" ink={SECONDARY} accessibilityRole="header">
            {COLUMNS[column]}
          </Words>
        </Cell>
      ))}
    </View>
  );
}

function TableRow({
  row,
  open,
  caps,
  shares,
  last,
  anchor,
  pressable,
  onOpen,
  onFold,
}: {
  row: Found;
  open: boolean;
  caps: Capabilities;
  shares: Partial<Record<Column, number>>;
  last: boolean;
  anchor?: RefObject<ViewInstance | null> | undefined;
  pressable: RefObject<ViewInstance | null> | undefined;
  onOpen: ListProps['onOpen'];
  onFold: ListProps['onFold'];
}) {
  const {
    guestSaid,
    companionName,
    companionSaid,
    aloneSaid,
    guestOf,
    WORDS,
    allergyWords,
    needWords,
    opensGuest,
  } = useListWords();
  const { guest } = row;
  const shown = row.own
    ? open
      ? guest.companions
      : []
    : guest.companions.filter((companion) => row.companions.includes(companion.id));

  return (
    <View
      ref={anchor}
      style={[styles.slice, last && styles.sliceLast]}
      testID={`demo.guestList.row.${guest.id}`}
    >
      {row.own && (
        <RowPress
          opener={pressable}
          said={guestSaid(guest, caps.readsNeeds, true)}
          onPress={() => onOpen(guest, null)}
          style={styles.row}
          testID={`demo.guestList.guest.${guest.id}`}
        >
          <Cell share={shares.name} first overPress>
            <View style={styles.who}>
              <Avatar name={guest.name} />
              <Words size={17} style={styles.grow}>
                {guest.name}
              </Words>
            </View>
          </Cell>
          <Cell share={shares.status} overPress>
            <StatusWord standing={stateOf(guest)} />
          </Cell>
          <Cell share={shares.group} overPress>
            {guest.group != null && (
              <Words size={15} line={1.35}>
                {guest.group}
              </Words>
            )}
          </Cell>
          <Cell share={shares.needs} overPress>
            <View style={styles.needs}>
              {allergyWords(guest.allergies).map((allergy) => (
                <AllergyChip key={allergy} word={allergy} />
              ))}
              {needWords(guest.needs).map((need) => (
                <NeedTag key={need} word={need} />
              ))}
            </View>
          </Cell>
          <Cell share={shares.companions}>
            {caps.folds && guest.companions.length > 0 && (
              <View style={styles.foldCell} pointerEvents="box-none">
                <Fold
                  guest={guest}
                  open={open}
                  readsNeeds={caps.readsNeeds}
                  onPress={() => onFold(row, !open)}
                  testID={`demo.guestList.fold.${guest.id}`}
                />
              </View>
            )}
          </Cell>
        </RowPress>
      )}
      {shown.map((companion) => {
        const name = companionName(guest, companion);
        const standing = standingOf(guest, companion);

        return (
          <Pressable
            key={companion.id}
            ref={row.own ? undefined : pressable}
            onPress={() => onOpen(guest, companion)}
            style={({ pressed }) => [
              styles.row,
              row.own ? styles.under : styles.alone,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              row.own
                ? `${companionSaid(guest, companion, caps.readsNeeds)}.${opensGuest(guest)}`
                : aloneSaid(guest, companion, caps.readsNeeds)
            }
            testID={`demo.guestList.${row.own ? 'companion' : 'alone'}.${companion.id}`}
          >
            <Cell share={shares.name} first>
              <View style={styles.who}>
                {row.own ? <View style={styles.indent} /> : <Avatar name={name} />}
                <View style={styles.grow}>
                  <Words size={row.own ? 15 : 17}>{name}</Words>
                  {!row.own && (
                    <Words size={13} ink={SECONDARY}>
                      {guestOf(guest.name)}
                    </Words>
                  )}
                  {standing === 'held' && (
                    <Words size={13} line={1.35} ink={SECONDARY}>
                      {WORDS.heldLine}
                    </Words>
                  )}
                </View>
              </View>
            </Cell>
            <Cell share={shares.status}>
              <StatusWord standing={standing} />
            </Cell>
            <Cell share={shares.group} />
            <Cell share={shares.needs}>
              <View style={styles.needs}>
                {allergyWords(companion.allergies).map((allergy) => (
                  <AllergyChip key={allergy} word={allergy} />
                ))}
              </View>
            </Cell>
            <Cell share={shares.companions} />
          </Pressable>
        );
      })}
    </View>
  );
}

const TALL = { row: 53, opened: 40, held: 34 };

function shapeOf(row: Found, open: boolean, caps: Capabilities): Shape {
  const { guest } = row;
  const standings = companionStandings(row);
  const held = standings.filter((one) => one === 'held').length * TALL.held;
  if (!row.own)
    return {
      shape: `alone ${standings.join(' ')}`,
      guess: standings.length * TALL.row + held,
    };
  const chips = caps.readsNeeds ? guest.allergies.length + guest.needs.length : 0;

  return {
    shape: `own ${chips}${open ? ` open ${standings.join(' ')}` : ''}`,
    guess: TALL.row + (open ? standings.length * TALL.opened + held : 0),
  };
}

/** The list on an iPad: a table, and rows from iOS's first accessibility size or above 130% on Android. */
export function GuestTable({ props, upright }: { props: ListProps; upright: boolean }) {
  const large = stacksOnTablet(Platform.OS, useTextScale());
  const [place] = useState(() => placeOf(props.startAt, props.startAtEnd));
  const placed = {
    ...props,
    ...place.opens(props.view),
    onPlace: (guest: string | null) => {
      place.leaves(guest);
      props.onPlace(guest);
    },
  };

  return large && !props.empty ? (
    <GuestRows props={placed} upright={upright} />
  ) : (
    <Table props={placed} upright={upright} />
  );
}

/** The table: one run by name, with Find a guest, the filter and the column names staying as it scrolls. */
function Table({ props, upright }: { props: ListProps; upright: boolean }) {
  const { WORDS, pillWords } = useListWords();
  const { view, counts, totals, caps, stage, pressed } = props;
  const reminder = useRef<ViewInstance>(null);
  const makeLive = useRef<ViewInstance>(null);
  const [tops, setTops] = useState<{ search: number; names: number } | null>(null);
  const [asked, setAsked] = useState(0);
  const { list, y, scale, frame, target, kept, opensAt, scrolled, ...placed } = useTabletList(
    props,
    upright,
    shapeOf,
    { above: KEPT_ABOVE, controls: PINNED + NAMES, late: NAMES, field: true },
  );
  const {
    Cell: TurnedCell,
    back,
    field,
    lands,
    reveals,
    onTouched,
    onSized,
    headed,
    layout,
    onRow,
  } = placed;
  const [noticed, setNoticed] = useState(0);
  const [dated, setDated] = useState(0);
  const [nobodyTall, setNobodyTall] = useState(0);
  const under = kept.tall;
  const searchAt = Math.max(under + 1, tops?.search ?? 0);
  const namesAt = Math.max(under + PINNED + 1, tokens.spaceSm + (tops?.names ?? 0));
  const { over, onPage } = useKeysOver(frame, view.typed.trim() !== '');
  const last = layout(Math.max(0, view.rows.length - 1));
  const rest = restsOver(over, {
    starts: [searchAt - under, namesAt - PINNED - under],
    ends: last.offset + (view.rows.length > 0 ? last.length : nobodyTall),
  });
  const onMoved = useRestsThere(list, scrolled.scrolls, rest.offset, props.resets);
  const [opens, setOpens] = useState({ resets: props.resets, at: 0 });
  if (opens.resets !== props.resets) setOpens({ resets: props.resets, at: rest.offset });
  const drawn = `${props.resets}.${props.empty}`;
  const drawnAnew = useRef(drawn);
  useEffect(() => {
    if (drawnAnew.current === drawn) return;
    drawnAnew.current = drawn;
    scrolled.mountsAt(opens.at);
  }, [scrolled, drawn, opens.at]);
  const grown = scale >= 1.2;
  const large = stacksOnTablet(Platform.OS, scale);
  const shares = useMemo(() => sharesOf(upright, caps, grown), [upright, caps, grown]);
  const second = props.reminder != null || stage === 'day' || view.narrowed;
  const some = view.rows.length > 0;

  const draftLine = stage === 'draft' && (
    <View style={styles.draft}>
      <DraftCard inRow={!large} onMakeLive={() => props.onMakeLive(makeLive)} opener={makeLive} />
    </View>
  );
  const checkIn = stage === 'day' && <CheckInButton full={false} onElse={props.onElse} />;

  if (props.empty)
    return (
      <View key="nobody" ref={frame} style={styles.grow}>
        <Animated.FlatList
          ref={list as never}
          data={NOBODY}
          renderItem={() => null}
          ListHeaderComponent={
            <View onStartShouldSetResponderCapture={props.tapGoesOn}>
              <GuestsTitle
                phone={false}
                size={34}
                refreshing={props.refreshing}
                titleRef={props.titleRef}
                event={props.event}
              />
              {draftLine}
              {checkIn && <View style={styles.second}>{checkIn}</View>}
              {props.notices?.(lands, reveals)}
              <EmptyCard
                wide
                adds={caps.adds}
                contactsNote={props.contactsNote}
                onWay={(way) =>
                  props.onElse(
                    way === 'add'
                      ? WORDS.add
                      : way === 'contacts'
                        ? WORDS.fromContacts
                        : WORDS.paste,
                  )
                }
              />
            </View>
          }
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl {...props.pull} />}
          onScroll={scrolled.onScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={onTouched}
          testID="demo.guestList.nobody"
        />
      </View>
    );

  const place =
    (part: 'search' | 'names') =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const top = nativeEvent.layout.y;
      setTops((was) => (was?.[part] === top ? was : { search: 0, names: 0, ...was, [part]: top }));
    };

  const head = (
    <View
      onLayout={({ nativeEvent }: LayoutChangeEvent) => headed(nativeEvent.layout.height)}
      onStartShouldSetResponderCapture={props.tapGoesOn}
    >
      <GuestsTitle
        phone={false}
        size={34}
        refreshing={props.refreshing}
        titleRef={props.titleRef}
        event={props.event}
        onEvent={kept.onEvent}
      />
      <View style={styles.summary}>
        <Summary
          totals={totals}
          counts={counts}
          size={17}
          barAtMost={462}
          expanded={false}
          onPress={() => setAsked((times) => times + 1)}
        />
      </View>
      {props.dates != null && (
        <View onLayout={({ nativeEvent }) => setDated(nativeEvent.layout.height)}>
          {props.dates.figures}
          {props.dates.card}
        </View>
      )}
      {draftLine}
      <View
        key={`${stage}.${dated}`}
        style={styles.searchRoom}
        onLayout={place('search')}
        testID="demo.guestList.room.search"
      />
      {props.notReplied != null && (
        <View style={styles.notReplied}>
          <NotRepliedLine notReplied={props.notReplied} size={16} />
        </View>
      )}
      {second && (
        <View style={styles.second}>
          {props.reminder != null && (
            <ReminderButton
              count={props.reminder}
              full={false}
              onPress={() => props.onReminder(reminder)}
              opener={reminder}
            />
          )}
          {checkIn}
          <View style={styles.grow} />
          {view.narrowed && (
            <CountLine view={view} guests={totals.guests} onChoice={props.onChoice} />
          )}
        </View>
      )}
      {props.onChangedAgain != null && <ChangedFailed onRetry={props.onChangedAgain} />}
      {props.notices != null && (
        <View onLayout={({ nativeEvent }) => setNoticed(nativeEvent.layout.height)}>
          {props.notices(lands, reveals)}
        </View>
      )}
      <View
        key={`${stage}.${dated}.${second}.${view.narrowed}.${props.reminder != null}.${props.notReplied != null}.${props.onChangedAgain != null}.${props.notices == null ? 0 : noticed}`}
        style={some ? styles.namesRoom : styles.noNames}
        onLayout={place('names')}
        testID="demo.guestList.room.names"
      />
    </View>
  );

  return (
    <View
      ref={frame}
      style={styles.grow}
      onLayout={(event: LayoutChangeEvent) => {
        kept.onFrame(event);
        onPage();
      }}
    >
      <Animated.FlatList
        removeClippedSubviews={false}
        key={props.resets}
        ref={list as never}
        data={view.rows as Found[]}
        keyExtractor={(row: Found) => row.guest.id}
        getItemLayout={(_: unknown, index: number) => layout(index)}
        renderItem={({ item, index }: { item: Found; index: number }) => (
          <View
            key={scale}
            onStartShouldSetResponderCapture={props.tapGoesOn}
            onLayout={({ nativeEvent }: LayoutChangeEvent) => onRow(index, nativeEvent.layout)}
          >
            <TableRow
              row={item}
              open={foldOpen(item, view.choice, pressed)}
              caps={caps}
              shares={shares}
              last={index === view.rows.length - 1}
              anchor={item.guest.id === opensAt.key ? target : undefined}
              pressable={item.guest.id === props.returned?.guest ? back : undefined}
              onOpen={props.onOpen}
              onFold={props.onFold}
            />
          </View>
        )}
        refreshControl={<RefreshControl {...props.pull} />}
        ListHeaderComponent={head}
        ListEmptyComponent={
          view.narrowed ? (
            <View
              onStartShouldSetResponderCapture={props.tapGoesOn}
              onLayout={({ nativeEvent }: LayoutChangeEvent) =>
                setNobodyTall(nativeEvent.layout.height)
              }
            >
              <NoMatch view={view} onTyped={props.onTyped} onChoice={props.onChoice} />
            </View>
          ) : undefined
        }
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(tokens.space6xl, rest.foot) },
        ]}
        {...(opens.at > 0 && { contentOffset: { x: 0, y: opens.at } })}
        onScroll={scrolled.onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          onMoved();
          onTouched();
        }}
        onScrollToTop={onTouched}
        onContentSizeChange={onSized}
        CellRendererComponent={TurnedCell}
        initialScrollIndex={
          props.resets === 0 && opensAt.index != null && opensAt.index > 0
            ? opensAt.index
            : undefined
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={16}
        windowSize={11}
        testID="demo.guestList.table"
      />
      {some && (
        <Animated.View
          style={[
            styles.pinnedNames,
            tops == null && styles.unplaced,
            {
              transform: [
                {
                  translateY: y.interpolate({
                    inputRange: [0, namesAt - PINNED - under],
                    outputRange: [namesAt, PINNED + under],
                    extrapolateRight: 'clamp',
                  }),
                },
              ],
            },
          ]}
          pointerEvents="none"
        >
          <Names shares={shares} />
        </Animated.View>
      )}
      <Animated.View
        style={[
          styles.pinnedSearch,
          tops == null && styles.unplaced,
          {
            transform: [
              {
                translateY: y.interpolate({
                  inputRange: [0, searchAt - under],
                  outputRange: [searchAt, under],
                  extrapolateRight: 'clamp',
                }),
              },
            ],
          },
        ]}
        pointerEvents="box-none"
      >
        <SearchField value={view.typed} onChange={props.onTyped} field={field} />
        <Filter
          words={pillWords(view.choice, counts)}
          choice={view.choice}
          counts={counts}
          lines={props.lines}
          align="end"
          startsOpen={props.menuStartsOpen}
          asked={asked}
          onChoice={props.onChoice}
          testID="demo.guestList.filter"
        />
      </Animated.View>
      {under > 0 && (
        <EventKept
          event={props.event}
          above={KEPT_ABOVE}
          side={SIDE}
          style={restsAt(y, LIST_TOP - KEPT_ABOVE)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  content: { paddingTop: LIST_TOP, paddingHorizontal: SIDE, paddingBottom: tokens.space6xl },
  summary: { alignSelf: 'stretch' },
  draft: { marginTop: tokens.spaceLg },
  searchRoom: { height: SEARCH, marginTop: tokens.spaceXl },
  notReplied: { marginTop: tokens.spaceLg },
  second: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    marginTop: PIN_FOOT,
  },
  namesRoom: { height: NAMES, marginTop: tokens.spaceXl },
  noNames: { height: 0 },
  pinnedSearch: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingTop: PIN_TOP,
    paddingBottom: PIN_FOOT,
    paddingHorizontal: SIDE,
    backgroundColor: BOARD.colorPage,
  },
  pinnedNames: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: SIDE,
    backgroundColor: BOARD.colorPage,
  },
  unplaced: { opacity: 0 },
  names: {
    height: NAMES,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: tokens.colorBorder,
    borderTopLeftRadius: BOARD.radiusCard,
    borderTopRightRadius: BOARD.radiusCard,
    backgroundColor: LOOK.tableHead,
  },
  slice: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  sliceLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: BOARD.radiusCard,
    borderBottomRightRadius: BOARD.radiusCard,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  under: { minHeight: 40, backgroundColor: tokens.colorInset },
  alone: { minHeight: 64 },
  cell: { flexBasis: 0, minWidth: 0, paddingVertical: 8, paddingHorizontal: 8 },
  cellFirst: { paddingLeft: tokens.spaceXl },
  who: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  indent: { width: 36 },
  needs: { alignItems: 'flex-start', gap: 6 },
  foldCell: { alignItems: 'flex-start' },
});

import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  type FlatListInstance,
  type LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import {
  AllergyChip,
  Avatar,
  CountLine,
  DraftCard,
  EmptyCard,
  FilledButton,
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
  companionSaid,
  guestSaid,
} from './GuestListParts.tsx';
import { ChangedFailed, GuestsTitle } from './GuestListRead.tsx';
import { Filter, type ListProps, useStartsAt } from './GuestListPhone.tsx';
import {
  type Capabilities,
  type Found,
  companionName,
  foldOpen,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import { COLUMNS, WORDS, aloneSaid, guestOf, pillWords } from './guestListWords.ts';
import { holdingOf, scrollsOf } from './holds.ts';
import { useReturnsToRow } from './returnsToRow.ts';
import { type Shape, guessedAt, rowHeightsOf } from './rowHeights.ts';
import { useTurnKeepsRow } from './useTurnKeepsRow.tsx';

const SECONDARY = tokens.colorInkSecondary;
const SEARCH = 48;
const PIN_TOP = 8;
const PIN_FOOT = 10;
const PINNED = PIN_TOP + SEARCH + PIN_FOOT;
const NAMES = 44;
const SIDE = tokens.space5xl;

const BESIDE_PRESS = { pointerEvents: 'box-none' } as const;

type Column = keyof typeof COLUMNS;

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
  const { guest } = row;
  const held = standingOf(guest) === 'held';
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
              {guest.allergies.map((allergy) => (
                <AllergyChip key={allergy} word={allergy} />
              ))}
              {guest.needs.map((need) => (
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
                ? `${companionSaid(guest, companion, caps.readsNeeds)}. Opens ${guest.name}`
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
                  {held && (
                    <Words size={13} line={1.35} ink={SECONDARY}>
                      {WORDS.heldLine}
                    </Words>
                  )}
                </View>
              </View>
            </Cell>
            <Cell share={shares.status}>
              <StatusWord standing={standingOf(guest)} />
            </Cell>
            <Cell share={shares.group} />
            <Cell share={shares.needs}>
              <View style={styles.needs}>
                {companion.allergies.map((allergy) => (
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

const LIST_TOP = tokens.spaceSm;
const TALL = { row: 53, opened: 40, held: 34 };

function shapeOf(row: Found, open: boolean, caps: Capabilities): Shape {
  const { guest } = row;
  const { length } = guest.companions;
  const standing = standingOf(guest);
  const each = standing === 'held' ? TALL.held : 0;
  if (!row.own)
    return {
      shape: `alone ${row.companions.length} ${standing}`,
      guess: row.companions.length * (TALL.row + each),
    };
  const chips = caps.readsNeeds ? guest.allergies.length + guest.needs.length : 0;

  return {
    shape: `own ${chips}${open ? ` open ${length} ${standing}` : ''}`,
    guess: TALL.row + (open ? length * (TALL.opened + each) : 0),
  };
}

/** The table on an iPad: one run by name, with Find a guest, the filter and the column names staying as it scrolls. */
export function GuestTable({ props, upright }: { props: ListProps; upright: boolean }) {
  const { view, counts, totals, caps, stage, pressed } = props;
  const list = useRef<FlatListInstance>(null);
  const reminder = useRef<ViewInstance>(null);
  const makeLive = useRef<ViewInstance>(null);
  const [y] = useState(() => new Animated.Value(0));
  const [tops, setTops] = useState<{ search: number; names: number } | null>(null);
  const [asked, setAsked] = useState(0);
  const scale = useTextScale();
  const grown = scale >= 1.2;
  const shares = useMemo(() => sharesOf(upright, caps, grown), [upright, caps, grown]);
  const frame = useRef<ViewInstance>(null);
  const target = useRef<ViewInstance | null>(null);
  const room = useRef(PINNED + NAMES);
  const tall = useRef(0);
  const [returning] = useState(holdingOf);

  const [scrolled] = useState(() => {
    const offset = { current: 0 };
    const scrolls = scrollsOf();

    return {
      offset,
      scrolls,
      /** A list mounted anew is already at its top, so it sends no scroll to say so. */
      atTop: () => {
        offset.current = 0;
        y.setValue(0);
      },
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: false,
        listener: ({ nativeEvent }: { nativeEvent: { contentOffset: { y: number } } }) => {
          offset.current = nativeEvent.contentOffset.y;
        },
      }),
    };
  });
  const placing = useMemo(
    () => ({
      frame,
      target,
      offset: scrolled.offset,
      room,
      tall,
      scrolls: scrolled.scrolls,
      returning,
      foot: tokens.space6xl,
    }),
    [returning, scrolled],
  );
  const [opensAt] = useState(() => {
    const index = props.startAtEnd ? view.rows.length - 1 : props.startAt;

    return { index, key: index == null ? null : (view.rows[index]?.guest.id ?? null) };
  });
  const starts = useStartsAt(list, placing, opensAt.index, props.startAtEnd, props.resets);
  const shaped = useMemo(
    () =>
      view.rows.map((row) => {
        const { shape, guess } = shapeOf(row, foldOpen(row, view.choice, pressed), caps);

        return { key: row.guest.id, shape, guess: guessedAt(guess, scale) };
      }),
    [view, pressed, caps, scale],
  );
  const [heights] = useState(() => rowHeightsOf(LIST_TOP));
  const { Cell: TurnedCell, onTouched: turnTouched } = useTurnKeepsRow(
    list,
    placing,
    y,
    upright,
    starts.letsGo,
  );
  const { row: back, onTouched: backTouched } = useReturnsToRow(
    list,
    placing,
    props,
    () => {
      starts.onTouched();
      turnTouched();
    },
    (guest) => view.rows.findIndex((row) => row.guest.id === guest),
  );
  const onTouched = () => {
    starts.onTouched();
    turnTouched();
    backTouched();
  };
  useEffect(() => {
    const heard = y.addListener(() => {
      if (scrolled.scrolls.heard()) onTouched();
    });

    return () => y.removeListener(heard);
  });
  const narrowedAt = useRef(props.resets);
  useEffect(() => {
    if (narrowedAt.current === props.resets) return;
    narrowedAt.current = props.resets;
    scrolled.atTop();
    turnTouched();
  }, [scrolled, props.resets, turnTouched]);
  const second = props.reminder != null || stage === 'day' || view.narrowed;
  const some = view.rows.length > 0;

  if (props.empty)
    return (
      <ScrollView
        style={styles.grow}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...props.pull} />}
      >
        <GuestsTitle
          phone={false}
          size={34}
          refreshing={props.refreshing}
          titleRef={props.titleRef}
        />
        <EmptyCard
          wide
          adds={caps.adds}
          onWay={(way) =>
            props.onElse(
              way === 'add' ? WORDS.add : way === 'contacts' ? WORDS.fromContacts : WORDS.paste,
            )
          }
        />
      </ScrollView>
    );

  const place =
    (part: 'search' | 'names') =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const top = nativeEvent.layout.y;
      setTops((was) => (was?.[part] === top ? was : { search: 0, names: 0, ...was, [part]: top }));
    };
  const searchAt = Math.max(1, tops?.search ?? 0);
  const namesAt = Math.max(PINNED + 1, tokens.spaceSm + (tops?.names ?? 0));

  const head = (
    <View
      onLayout={({ nativeEvent }: LayoutChangeEvent) => heights.headed(nativeEvent.layout.height)}
    >
      <GuestsTitle
        phone={false}
        size={34}
        refreshing={props.refreshing}
        titleRef={props.titleRef}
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
      {stage === 'draft' && (
        <View style={styles.draft}>
          <DraftCard inRow onMakeLive={() => props.onMakeLive(makeLive)} opener={makeLive} />
        </View>
      )}
      <View key={stage} style={styles.searchRoom} onLayout={place('search')} />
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
          {stage === 'day' && (
            <FilledButton
              label={WORDS.checkIn}
              glyph="tick"
              full={false}
              onPress={() => props.onElse(WORDS.checkIn)}
              testID="demo.guestList.checkIn"
            />
          )}
          <View style={styles.grow} />
          {view.narrowed && (
            <CountLine shown={view.shown} guests={totals.guests} onClear={props.onClear} />
          )}
        </View>
      )}
      {props.onChangedAgain != null && <ChangedFailed onRetry={props.onChangedAgain} />}
      <View
        key={`${stage}.${second}.${view.narrowed}.${props.reminder != null}.${props.onChangedAgain != null}`}
        style={some ? styles.namesRoom : styles.noNames}
        onLayout={place('names')}
      />
    </View>
  );

  return (
    <View ref={frame} style={styles.grow}>
      <Animated.FlatList
        key={props.resets}
        ref={list as never}
        data={view.rows as Found[]}
        keyExtractor={(row: Found) => row.guest.id}
        getItemLayout={(_: unknown, index: number) => heights.layout(shaped, index)}
        renderItem={({ item, index }: { item: Found; index: number }) => (
          <View
            onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) => {
              const row = shaped[index];
              if (row != null) heights.measured(row, layout.height, layout.width);
            }}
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
        ListEmptyComponent={view.narrowed ? <NoMatch onClear={props.onClear} /> : undefined}
        contentContainerStyle={styles.content}
        onScroll={scrolled.onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={onTouched}
        onScrollToTop={onTouched}
        onContentSizeChange={(_wide: number, height: number) => {
          tall.current = height;
        }}
        CellRendererComponent={TurnedCell}
        initialScrollIndex={
          props.resets === 0 && opensAt.index != null && opensAt.index > 0
            ? opensAt.index
            : undefined
        }
        onScrollToIndexFailed={({
          index,
          averageItemLength,
        }: {
          index: number;
          averageItemLength: number;
        }) => {
          scrolled.scrolls.asked();
          list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
        }}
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
                    inputRange: [0, namesAt - PINNED],
                    outputRange: [namesAt, PINNED],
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
                  inputRange: [0, searchAt],
                  outputRange: [searchAt, 0],
                  extrapolateRight: 'clamp',
                }),
              },
            ],
          },
        ]}
        pointerEvents="box-none"
      >
        <SearchField value={view.typed} onChange={props.onTyped} />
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

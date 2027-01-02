import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { AtFirstLine, Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { CheckInButton } from './CheckInButton.tsx';
import { EventKept, restsAt } from './EventKept.tsx';
import {
  AllergyChip,
  Avatar,
  CountLine,
  DraftCard,
  Fold,
  NeedTag,
  NoMatch,
  OVER_PRESS,
  ReminderButton,
  ReplyMark,
  RoundControl,
  RowPress,
  SearchField,
  Summary,
} from './GuestListParts.tsx';
import { Filter, type ListProps } from './GuestListPhone.tsx';
import { ChangedFailed, GuestsTitle } from './GuestListRead.tsx';
import { foldBrings, namesStandAbove } from './grownRows.ts';
import {
  type Capabilities,
  type Companion,
  type Found,
  type Standing,
  foldOpen,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import { useListWords } from './GuestListSpeech.tsx';
import { NotRepliedLine } from './NotRepliedLine.tsx';
import type { Shape } from './rowHeights.ts';
import { restsOver, searchOver, useKeysOver, useRestsThere } from './rowsOverKeys.ts';
import { LIST_TOP, useTabletList } from './useTabletList.ts';

const SECONDARY = tokens.colorInkSecondary;
const SIDE = tokens.space5xl;
const ROUND = 48;
const PIN_TOP = 8;
const PIN_FOOT = 10;
const AVATAR = 36;
const ROW_SIDE = 16;
const INDENT = AVATAR + 12;
const FIND = 17;
/** What the search has around its words: its glass, its cross, their gaps and its sides. */
const FIND_ROOM = 92;
const TALL = { row: 76, value: 24, opened: 53, held: 22 };

function shapeOf(row: Found, open: boolean, caps: Capabilities): Shape {
  const { guest } = row;
  const standing = standingOf(guest);
  const held = standing === 'held' ? TALL.held : 0;
  const needs = caps.readsNeeds ? guest.allergies.length + guest.needs.length : 0;
  if (!row.own)
    return {
      shape: `alone ${row.companions.length} ${standing}`,
      guess: row.companions.length * (TALL.row + TALL.value + held),
    };
  const values = Number(guest.group != null) + Number(needs > 0);
  const { length } = guest.companions;

  return {
    shape: `own ${guest.group != null} ${needs}${open ? ` open ${length} ${standing}` : ''}`,
    guess: TALL.row + values * TALL.value + (open ? length * (TALL.opened + held) : 0),
  };
}

/** How the names of a row's values stand: one column for them all, or each over its own. */
interface Names {
  column: number;
  above: boolean;
  scale: number;
}

function Value({
  names,
  name,
  first,
  children,
}: {
  names: Names;
  name: string;
  /** The height of the value's first line: the name stands at its middle. */
  first: number;
  children: ReactNode;
}) {
  return (
    <View style={names.above ? styles.valueUnder : styles.value}>
      <View
        style={!names.above && [styles.valueName, { minWidth: names.column, minHeight: first }]}
      >
        <Words size={13} line={1.25} weight="semibold" ink={SECONDARY}>
          {name}
        </Words>
      </View>
      <View style={names.above ? styles.wraps : [styles.wraps, styles.grow]}>{children}</View>
    </View>
  );
}

function Needs({
  names,
  allergies,
  needs,
}: {
  names: Names;
  allergies: readonly string[];
  needs: readonly string[];
}) {
  const { COLUMNS, allergyWords, needWords } = useListWords();
  if (allergies.length + needs.length === 0) return null;

  return (
    <Value names={names} name={COLUMNS.needs} first={12 * names.scale * 1.25 + 6}>
      {allergyWords(allergies).map((allergy) => (
        <AllergyChip key={allergy} word={allergy} />
      ))}
      {needWords(needs).map((need) => (
        <NeedTag key={need} word={need} />
      ))}
    </Value>
  );
}

function Reply({ standing }: { standing: Standing }) {
  const { STANDING } = useListWords();
  return (
    <View style={styles.reply}>
      <ReplyMark standing={standing} size={18} />
      <Words size={13} line={1.25} weight="semibold" style={styles.shrink}>
        {STANDING[standing]}
      </Words>
    </View>
  );
}

function CompanionRow({
  row,
  companion,
  caps,
  names,
  opener,
  onOpen,
}: {
  row: Found;
  companion: Companion;
  caps: Capabilities;
  names: Names;
  opener: RefObject<ViewInstance | null> | undefined;
  onOpen: ListProps['onOpen'];
}) {
  const { companionName, companionSaid, aloneSaid, guestOf, WORDS, opensGuest } = useListWords();
  const { guest, own } = row;
  const name = companionName(guest, companion);
  const standing = standingOf(guest, companion);

  return (
    <Pressable
      ref={opener}
      onPress={() => onOpen(guest, companion)}
      style={({ pressed }) => [
        styles.row,
        own ? styles.under : styles.ruled,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        own
          ? `${companionSaid(guest, companion, caps.readsNeeds)}.${opensGuest(guest)}`
          : aloneSaid(guest, companion, caps.readsNeeds)
      }
      testID={`demo.guestList.${own ? 'companion' : 'alone'}.${companion.id}`}
    >
      {own ? (
        <View style={styles.indent} />
      ) : (
        <AtFirstLine on words={17} mark={AVATAR}>
          <Avatar name={name} />
        </AtFirstLine>
      )}
      <View style={styles.words}>
        <Words size={own ? 15 : 17}>{name}</Words>
        {!own && (
          <Words size={13} ink={SECONDARY}>
            {guestOf(guest.name)}
          </Words>
        )}
        <Reply standing={standing} />
        <Needs names={names} allergies={caps.readsNeeds ? companion.allergies : []} needs={[]} />
        {standing === 'held' && (
          <Words size={13} line={1.35} ink={SECONDARY}>
            {WORDS.heldLine}
          </Words>
        )}
      </View>
    </Pressable>
  );
}

function GrownRow({
  row,
  open,
  caps,
  names,
  first,
  last,
  anchor,
  pressable,
  shown,
  onOpen,
  onFold,
}: {
  row: Found;
  open: boolean;
  caps: Capabilities;
  names: Names;
  first: boolean;
  last: boolean;
  anchor: RefObject<ViewInstance | null> | undefined;
  pressable: RefObject<ViewInstance | null> | undefined;
  /** Holds the first companion under a fold just opened. */
  shown: RefObject<ViewInstance | null> | undefined;
  onOpen: ListProps['onOpen'];
  onFold: ListProps['onFold'];
}) {
  const { guestSaid, COLUMNS } = useListWords();
  const { guest } = row;
  const companions = row.own
    ? open
      ? guest.companions
      : []
    : guest.companions.filter((companion) => row.companions.includes(companion.id));

  return (
    <View
      ref={anchor}
      style={[styles.slice, first && styles.sliceFirst, last && styles.sliceLast]}
      testID={`demo.guestList.row.${guest.id}`}
    >
      {row.own && (
        <RowPress
          opener={pressable}
          said={guestSaid(guest, caps.readsNeeds, true)}
          onPress={() => onOpen(guest, null)}
          style={[styles.row, !first && styles.ruled]}
          testID={`demo.guestList.guest.${guest.id}`}
        >
          <View {...OVER_PRESS}>
            <AtFirstLine on words={17} mark={AVATAR}>
              <Avatar name={guest.name} />
            </AtFirstLine>
          </View>
          <View style={styles.words} pointerEvents="box-none">
            <View {...OVER_PRESS}>
              <Words size={17}>{guest.name}</Words>
            </View>
            <View style={styles.replyLine} pointerEvents="box-none">
              <View {...OVER_PRESS} style={styles.shrink}>
                <Reply standing={stateOf(guest)} />
              </View>
              {caps.folds && guest.companions.length > 0 && (
                <Fold
                  guest={guest}
                  open={open}
                  readsNeeds={caps.readsNeeds}
                  onPress={() => onFold(row, !open)}
                  testID={`demo.guestList.fold.${guest.id}`}
                />
              )}
            </View>
            {guest.group != null && (
              <View {...OVER_PRESS}>
                <Value names={names} name={COLUMNS.group} first={15 * names.scale * 1.3}>
                  <Words size={15} style={styles.shrink}>
                    {guest.group}
                  </Words>
                </Value>
              </View>
            )}
            {caps.readsNeeds && (
              <View {...OVER_PRESS}>
                <Needs names={names} allergies={guest.allergies} needs={guest.needs} />
              </View>
            )}
          </View>
        </RowPress>
      )}
      {companions.map((companion, at) => (
        <CompanionRow
          key={companion.id}
          row={row}
          companion={companion}
          caps={caps}
          names={names}
          opener={row.own ? (at === 0 ? shown : undefined) : pressable}
          onOpen={onOpen}
        />
      ))}
    </View>
  );
}

/** The iPad's list once its text is too large for a table: the same run by name, in rows as tall as their words. */
export function GuestRows({ props, upright }: { props: ListProps; upright: boolean }) {
  const { pillWords, WORDS, shownWords, COLUMNS } = useListWords();
  const { view, counts, totals, caps, stage, pressed } = props;
  const insets = useSafeAreaInsets();
  const reminder = useRef<ViewInstance>(null);
  const makeLive = useRef<ViewInstance>(null);
  const shown = useRef<ViewInstance | null>(null);
  const [controls, setControls] = useState(PIN_TOP + ROUND + PIN_FOOT);
  const { list, y, scale, frame, target, room, kept, opensAt, scrolled, ...placed } = useTabletList(
    props,
    upright,
    shapeOf,
    { above: LIST_TOP, controls, field: false },
  );
  const { Cell, back, field, lands, reveals, onTouched, onSized, headed, layout, onRow } = placed;
  const [asked, setAsked] = useState(0);
  const [wide, setWide] = useState({ page: 0, names: 0, find: 0 });
  const [searchFoot, setSearchFoot] = useState(0);
  const [countFoot, setCountFoot] = useState(0);
  const [filterUnder, setFilterUnder] = useState(false);
  const [past, setPast] = useState(false);
  const [countPast, setCountPast] = useState(false);
  const [unfolded, setUnfolded] = useState<{ guest: string } | null>(null);
  const [nobodyTall, setNobodyTall] = useState(0);
  const typed = view.typed.trim() !== '';
  const [finding, setFinding] = useState(false);
  const { over, onPage } = useKeysOver(frame, typed || finding);
  const last = layout(Math.max(0, view.rows.length - 1));
  /** A point more and the round Find a guest would stand over the search itself. */
  const searchStays = Math.max(0, searchFoot + LIST_TOP - kept.tall - controls - 1);
  const ends = last.offset + (view.rows.length > 0 ? last.length : nobodyTall);
  const rest = typed
    ? restsOver(over, { starts: [searchStays], ends })
    : searchOver(over, { foot: searchFoot + LIST_TOP, ends });
  const onMoved = useRestsThere(list, scrolled.scrolls, rest.offset, props.resets);
  /** `automaticallyAdjustKeyboardInsets` adds the keys under the rows itself, and only on iOS. */
  const keysAdded = Platform.OS === 'ios' ? over.keys : 0;
  const names: Names = {
    column: wide.names,
    above: namesStandAbove(wide.names, wide.page - 2 * (SIDE + ROW_SIDE) - INDENT),
    scale,
  };
  const widthOf =
    (part: keyof typeof wide) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { width } = nativeEvent.layout;
      setWide((was) => (was[part] === width ? was : { ...was, [part]: width }));
    };

  useEffect(() => {
    const heard = y.addListener(({ value }) => {
      const under = value + room.current - LIST_TOP;
      setPast(searchFoot > 0 && under >= searchFoot);
      setCountPast(countFoot > 0 && under >= countFoot);
    });

    return () => y.removeListener(heard);
  }, [y, room, searchFoot, countFoot]);
  useEffect(() => {
    if (unfolded == null) return undefined;
    const wait = setTimeout(
      () =>
        shown.current?.measureInWindow((_x, top, _wide, height) =>
          frame.current?.measureInWindow((_frameX, frameTop, _frameWide, frameTall) => {
            const by = foldBrings(
              { top, bottom: top + height },
              { top: frameTop + room.current, bottom: frameTop + frameTall - insets.bottom },
            );
            if (by > 0)
              list.current?.scrollToOffset({
                offset: scrolled.offset.current + by,
                animated: true,
              });
          }),
        ),
      FOLD_LAYS_MS,
    );

    return () => clearTimeout(wait);
  }, [frame, insets.bottom, list, room, scrolled, unfolded]);

  const findAgain = () => {
    onTouched();
    list.current?.scrollToOffset({ offset: 0, animated: true });
    setTimeout(() => field.current?.focus(), 400);
  };
  const filter = (align: 'start' | 'end', pinned: boolean) => (
    <Filter
      words={pillWords(view.choice, counts)}
      choice={view.choice}
      counts={counts}
      lines={props.lines}
      align={align}
      grows
      startsOpen={!pinned && props.menuStartsOpen}
      asked={pinned ? 0 : asked}
      focusable={!pinned || past}
      onChoice={props.onChoice}
      testID={pinned ? 'demo.guestList.pinned.filter' : 'demo.guestList.filter'}
    />
  );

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
      <Summary
        totals={totals}
        counts={counts}
        size={17}
        barAtMost={462}
        expanded={false}
        onPress={() => setAsked((times) => times + 1)}
      />
      {props.dates?.figures}
      {props.dates?.card}
      {stage === 'draft' && (
        <View style={styles.draft}>
          <DraftCard
            inRow={false}
            onMakeLive={() => props.onMakeLive(makeLive)}
            opener={makeLive}
          />
        </View>
      )}
      <View
        style={styles.search}
        onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
          setSearchFoot(layout.y + layout.height)
        }
        testID="demo.guestList.room.search"
      >
        <SearchField
          value={view.typed}
          onChange={props.onTyped}
          field={field}
          onFocused={setFinding}
          fits={Math.min(wide.find + FIND_ROOM, wide.page - 2 * SIDE)}
        />
        <View
          style={styles.shares}
          onLayout={({ nativeEvent }: LayoutChangeEvent) =>
            setFilterUnder(nativeEvent.layout.y > 0)
          }
        >
          {filter(filterUnder ? 'start' : 'end', false)}
        </View>
      </View>
      {(stage === 'day' || view.narrowed) && (
        <View
          style={styles.second}
          onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
            setCountFoot(layout.y + layout.height)
          }
        >
          {stage === 'day' && <CheckInButton full={false} onElse={props.onElse} />}
          {view.narrowed && (
            <CountLine view={view} guests={totals.guests} wraps onChoice={props.onChoice} />
          )}
        </View>
      )}
      {props.notReplied != null && (
        <View style={styles.reminder}>
          <NotRepliedLine notReplied={props.notReplied} size={16} />
        </View>
      )}
      {props.reminder != null && (
        <View style={styles.reminder}>
          <ReminderButton
            count={props.reminder}
            full={false}
            onPress={() => props.onReminder(reminder)}
            opener={reminder}
          />
        </View>
      )}
      {props.onChangedAgain != null && <ChangedFailed onRetry={props.onChangedAgain} />}
      {props.notices?.(lands, reveals)}
      <View style={styles.rowsBelow} />
    </View>
  );

  return (
    <View
      ref={frame}
      style={styles.grow}
      onLayout={(event: LayoutChangeEvent) => {
        widthOf('page')(event);
        kept.onFrame(event);
        onPage();
      }}
    >
      <Animated.FlatList
        removeClippedSubviews={false}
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
            <GrownRow
              row={item}
              open={foldOpen(item, view.choice, pressed)}
              caps={caps}
              names={names}
              first={index === 0}
              last={index === view.rows.length - 1}
              anchor={item.guest.id === opensAt.key ? target : undefined}
              pressable={item.guest.id === props.returned?.guest ? back : undefined}
              shown={item.guest.id === unfolded?.guest ? shown : undefined}
              onOpen={props.onOpen}
              onFold={(row, opened) => {
                onTouched();
                setUnfolded(opened ? { guest: row.guest.id } : null);
                props.onFold(row, opened);
              }}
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
          { paddingBottom: Math.max(tokens.space6xl, rest.foot - keysAdded) },
        ]}
        onScroll={scrolled.onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          onMoved();
          onTouched();
        }}
        onScrollToTop={onTouched}
        onContentSizeChange={onSized}
        CellRendererComponent={Cell}
        initialScrollIndex={opensAt.index != null && opensAt.index > 0 ? opensAt.index : undefined}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        windowSize={11}
        testID="demo.guestList.rows"
      />
      <View
        style={[styles.pinned, { top: kept.tall }, !past && styles.unseen]}
        pointerEvents={past ? 'auto' : 'none'}
        {...hiddenBehind(!past)}
        onLayout={({ nativeEvent }: LayoutChangeEvent) => setControls(nativeEvent.layout.height)}
        testID="demo.guestList.pinned"
      >
        <View style={styles.pinnedControls}>
          <RoundControl
            label={WORDS.find}
            size={ROUND}
            onPress={findAgain}
            focusable={past}
            testID="demo.guestList.pinned.search"
          >
            <Glyph name="search" size={20} ink={tokens.colorInk} weight={2.2} />
          </RoundControl>
          <View style={styles.shares}>{filter('start', true)}</View>
        </View>
        {typed && (
          <View style={!countPast && styles.unseen} {...hiddenBehind(!countPast)}>
            <Words
              size={15}
              ink={SECONDARY}
              figures
              accessible={countPast}
              testID="demo.guestList.pinned.shown"
            >
              {shownWords(view.shown, totals.guests)}
            </Words>
          </View>
        )}
      </View>
      {kept.tall > 0 && (
        <EventKept event={props.event} above={LIST_TOP} side={SIDE} style={restsAt(y, 0)} />
      )}
      <View style={styles.measured} pointerEvents="none" {...hiddenBehind(true)}>
        <View onLayout={widthOf('names')}>
          <Words size={13} line={1.25} weight="semibold">
            {COLUMNS.group}
          </Words>
          {caps.readsNeeds && (
            <Words size={13} line={1.25} weight="semibold">
              {COLUMNS.needs}
            </Words>
          )}
        </View>
        <View onLayout={widthOf('find')}>
          <Words size={FIND}>{WORDS.find}</Words>
        </View>
      </View>
    </View>
  );
}

const FOLD_LAYS_MS = 120;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  content: { paddingTop: LIST_TOP, paddingHorizontal: SIDE, paddingBottom: tokens.space6xl },
  draft: { marginTop: tokens.spaceLg },
  search: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: PIN_FOOT,
    marginTop: tokens.spaceXl,
  },
  shares: { flexShrink: 1, maxWidth: '100%' },
  second: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceXs,
    marginTop: PIN_FOOT,
  },
  reminder: { marginTop: tokens.spaceLg, maxWidth: '100%' },
  rowsBelow: { height: tokens.spaceXl },
  slice: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  sliceFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: BOARD.radiusCard,
    borderTopRightRadius: BOARD.radiusCard,
  },
  sliceLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: BOARD.radiusCard,
    borderBottomRightRadius: BOARD.radiusCard,
  },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10, paddingHorizontal: ROW_SIDE },
  ruled: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  under: { backgroundColor: tokens.colorInset },
  indent: { width: AVATAR },
  words: { flex: 1, minWidth: 0, gap: 4 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  replyLine: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    columnGap: 17,
    rowGap: 6,
  },
  value: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg },
  valueUnder: { gap: 4 },
  valueName: { justifyContent: 'center' },
  wraps: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pinned: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 14,
    rowGap: 6,
    paddingTop: PIN_TOP,
    paddingBottom: PIN_FOOT,
    paddingHorizontal: SIDE,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: BOARD.colorPage,
  },
  pinnedControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: PIN_FOOT,
    flexShrink: 1,
    maxWidth: '100%',
  },
  unseen: { opacity: 0 },
  measured: { position: 'absolute', left: 0, top: 0, alignItems: 'flex-start', opacity: 0 },
});

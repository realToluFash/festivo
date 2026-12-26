import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type FlatListInstance,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import {
  type Anchor,
  anchorUnder,
  useAnchorFollowsTurn,
} from '../../components/SummaryOverlays.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Chevron, Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import {
  AllergyChip,
  Avatar,
  CompanionLines,
  CountLine,
  DraftCard,
  EmptyCard,
  FilledButton,
  FilterMenu,
  FilterPill,
  Fold,
  GroupChip,
  LOOK,
  NoMatch,
  PlusButton,
  ReminderButton,
  ReplyMark,
  RoundControl,
  SearchField,
  StatusWord,
  Summary,
  companionSaid,
  guestSaid,
  hasFilledFold,
} from './GuestListParts.tsx';
import {
  type Capabilities,
  type Choice,
  type Companion,
  type Counts,
  type Found,
  type Guest,
  type GuestState,
  type MenuLine,
  STATES,
  type Section,
  type Stage,
  type Totals,
  type View as Shown,
  foldOpen,
  rowSaysReply,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import {
  CHOICE,
  STANDING,
  WORDS,
  aloneSaid,
  figure,
  guestOf,
  pillWords,
  shownWords,
} from './guestListWords.ts';

const SECONDARY = tokens.colorInkSecondary;
const PINNED = 56;
const SETTLES_MS = [60, 350, 800, 1400];

export interface Seen<T> {
  index?: number | null | undefined;
  item: T;
}

export interface InHand {
  guest: string;
  companion: string | null;
}

/** What every layout's list is given: one search, one filter, one set of open folds. */
export interface ListProps {
  view: Shown;
  sections: readonly Section[] | null;
  totals: Totals;
  counts: Counts;
  lines: readonly MenuLine[];
  caps: Capabilities;
  stage: Stage;
  empty: boolean;
  pressed: ReadonlyMap<string, boolean>;
  inHand: InHand | null;
  reminder: number | null;
  /** Counts the times the list was narrowed or cleared: each shows it from its top. */
  resets: number;
  menuStartsOpen: boolean;
  startAt: number | null;
  startAtEnd: boolean;
  onTyped: (typed: string) => void;
  onChoice: (choice: Choice) => void;
  onClear: () => void;
  onFold: (row: Found, open: boolean) => void;
  onOpen: (guest: Guest, companion: Companion | null) => void;
  onReminder: (opener: RefObject<ViewInstance | null>) => void;
  onMakeLive: (opener: RefObject<ViewInstance | null>) => void;
  onElse: (what: string) => void;
}

export function Filter({
  words,
  choice,
  counts,
  lines,
  align,
  startsOpen,
  asked,
  onChoice,
  testID,
}: {
  words: string;
  choice: Choice;
  counts: Counts;
  lines: readonly MenuLine[];
  align: 'start' | 'end';
  startsOpen: boolean;
  /** Counts the times something else asked for the menu: the totals and the bar open it too. */
  asked: number;
  onChoice: (choice: Choice) => void;
  testID: string;
}) {
  const opener = useRef<ViewInstance>(null);
  const [at, setAt] = useState<Anchor | null>(null);
  const open = useCallback(() => anchorUnder(opener, setAt), []);
  const was = useRef(asked);

  useAnchorFollowsTurn(opener, at != null, setAt);
  useEffect(() => {
    if (!startsOpen) return undefined;
    const wait = setTimeout(open, 600);

    return () => clearTimeout(wait);
  }, [startsOpen, open]);
  useEffect(() => {
    if (asked === was.current) return;
    was.current = asked;
    open();
  }, [asked, open]);

  return (
    <>
      <FilterPill
        words={words}
        said={pillWords(choice, counts)}
        open={at != null}
        onPress={open}
        opener={opener}
        testID={testID}
      />
      <FilterMenu
        at={at}
        opener={opener}
        lines={lines}
        chosen={choice}
        align={align}
        onChoose={onChoice}
        onClose={() => setAt(null)}
      />
    </>
  );
}

/** Opens a list at a row, or at its end: asked again until the rows between have been measured, and never once it is touched. */
export function useStartsAt(
  list: RefObject<FlatListInstance | null>,
  index: number | null,
  atEnd: boolean,
  room: number,
  resets: number,
) {
  const touched = useRef(false);
  const [start] = useState({ index, atEnd });
  const was = useRef(resets);

  useEffect(() => {
    if (was.current === resets) return;
    was.current = resets;
    touched.current = true;
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [list, resets]);
  useEffect(() => {
    const { index, atEnd } = start;
    if ((index == null || index < 0) && !atEnd) return undefined;
    const waits = SETTLES_MS.map((ms) =>
      setTimeout(() => {
        if (touched.current) return;
        if (atEnd) list.current?.scrollToEnd({ animated: false });
        else if (index != null)
          list.current?.scrollToIndex({ index, animated: false, viewOffset: room });
      }, ms),
    );

    return () => waits.forEach(clearTimeout);
  }, [list, start, room]);

  return {
    onTouched: () => {
      touched.current = true;
    },
    onFailed: (info: { index: number; averageItemLength: number }) =>
      list.current?.scrollToOffset({
        offset: info.averageItemLength * info.index,
        animated: false,
      }),
  };
}

export function SectionHeading({
  state,
  count,
  pinned,
}: {
  state: GuestState;
  count: number;
  pinned: boolean;
}) {
  return (
    <View style={styles.headingWords}>
      <ReplyMark standing={state} size={pinned ? 20 : 22} />
      <Words size={pinned ? 18 : 20} line={1.25} weight="bold" tracking={-0.01}>
        {STANDING[state]}
      </Words>
      <Words size={pinned ? 16 : 17} line={1.25} ink={SECONDARY} figures>
        {` · ${figure(count)}`}
      </Words>
    </View>
  );
}

function Alone({
  guest,
  companion,
  onOpen,
}: {
  guest: Guest;
  companion: Companion;
  onOpen: ListProps['onOpen'];
}) {
  const name = companion.name ?? guestOf(guest.name);
  const standing = standingOf(guest);

  return (
    <Pressable
      onPress={() => onOpen(guest, companion)}
      style={({ pressed }) => [styles.alone, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={
        standing === 'held'
          ? aloneSaid(name, guest.name)
          : `${name}. ${STANDING[standing]}. ${guestOf(guest.name)}. Opens ${guest.name}`
      }
      testID={`demo.guestList.alone.${companion.id}`}
    >
      <Avatar name={name} />
      <View style={styles.aloneWords}>
        <Words size={17}>{name}</Words>
        <View style={styles.chips}>
          <StatusWord standing={standing} />
          <Words size={13} ink={SECONDARY}>
            {guestOf(guest.name)}
          </Words>
        </View>
        {standing === 'held' && (
          <Words size={13} line={1.35} ink={SECONDARY}>
            {WORDS.heldLine}
          </Words>
        )}
      </View>
      <Chevron />
    </Pressable>
  );
}

export function GuestRow({
  row,
  says,
  open,
  caps,
  lit,
  marked,
  first,
  last,
  onOpen,
  onFold,
}: {
  row: Found;
  says: boolean;
  open: boolean;
  caps: Capabilities;
  lit: boolean;
  marked: string | null;
  first: boolean;
  last: boolean;
  onOpen: ListProps['onOpen'];
  onFold: ListProps['onFold'];
}) {
  const { guest } = row;
  const [foldWidth, setFoldWidth] = useState(0);
  const allergies = caps.readsNeeds ? guest.allergies : [];
  const rich = says || allergies.length > 0 || guest.group != null;
  const folds = guest.companions.length > 0;
  const filled = folds && hasFilledFold(guest, caps.readsNeeds);
  const fold = folds && (
    <Fold
      guest={guest}
      open={open}
      readsNeeds={caps.readsNeeds}
      onPress={() => onFold(row, !open)}
      testID={`demo.guestList.fold.${guest.id}`}
    />
  );

  return (
    <View
      style={[styles.slice, first && styles.sliceFirst, last && styles.sliceLast]}
      testID={`demo.guestList.row.${guest.id}`}
    >
      {!first && <View style={styles.hairline} />}
      {row.own ? (
        <>
          <View style={lit && styles.lit}>
            <Pressable
              onPress={() => onOpen(guest, null)}
              style={({ pressed }) => [
                styles.row,
                rich ? styles.rowRich : styles.rowPlain,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={guestSaid(guest, caps.readsNeeds, says)}
              accessibilityState={{ selected: lit }}
              testID={`demo.guestList.guest.${guest.id}`}
            >
              <Avatar name={guest.name} />
              <View style={styles.rowWords}>
                <Words
                  size={17}
                  style={folds && !filled ? { paddingRight: foldWidth + 8 } : undefined}
                >
                  {guest.name}
                </Words>
                {rich && (
                  <View style={styles.chips}>
                    {says && <StatusWord standing={stateOf(guest)} />}
                    {allergies.map((allergy) => (
                      <AllergyChip key={allergy} word={allergy} />
                    ))}
                    {guest.group != null && <GroupChip word={guest.group} />}
                  </View>
                )}
                {filled && <View style={styles.foldLine}>{fold}</View>}
                {folds && !filled && (
                  <View
                    style={styles.foldBeside}
                    onLayout={({ nativeEvent }: LayoutChangeEvent) =>
                      setFoldWidth(nativeEvent.layout.width)
                    }
                  >
                    {fold}
                  </View>
                )}
              </View>
              <Chevron />
            </Pressable>
          </View>
          {open && (
            <View style={styles.block}>
              {guest.companions.map((companion, at) => {
                const on = marked === companion.id;

                return (
                  <View key={companion.id}>
                    {at > 0 && <View style={styles.blockRule} />}
                    <Pressable
                      onPress={() => onOpen(guest, companion)}
                      style={({ pressed }) => [
                        styles.blockRow,
                        on && styles.marked,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`${companionSaid(guest, companion, caps.readsNeeds)}. Opens ${guest.name}`}
                      accessibilityState={{ selected: on }}
                      testID={`demo.guestList.companion.${companion.id}`}
                    >
                      <CompanionLines
                        guest={guest}
                        companion={companion}
                        readsNeeds={caps.readsNeeds}
                        marked={on}
                        says
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </>
      ) : (
        guest.companions
          .filter((companion) => row.companions.includes(companion.id))
          .map((companion) => (
            <Alone key={companion.id} guest={guest} companion={companion} onOpen={onOpen} />
          ))
      )}
    </View>
  );
}

type Item =
  | { kind: 'heading'; key: string; section: number }
  | { kind: 'row'; key: string; section: number; row: Found; first: boolean; last: boolean };

function itemsOf(view: Shown, sections: readonly Section[] | null): Item[] {
  const groups = sections ?? [{ state: null, rows: view.rows }];

  return groups.flatMap((group, section) => [
    ...(group.state == null
      ? []
      : [{ kind: 'heading' as const, key: `heading.${group.state}`, section }]),
    ...group.rows.map((row, at) => ({
      kind: 'row' as const,
      key: row.guest.id,
      section,
      row,
      first: at === 0,
      last: at === group.rows.length - 1,
    })),
  ]);
}

function PinnedLine({
  bar,
  section,
  props,
  onSearch,
}: {
  bar: RefObject<ViewInstance | null>;
  section: Section | null;
  props: ListProps;
  onSearch: () => void;
}) {
  const { view, counts, lines, caps, totals } = props;
  const [room, setRoom] = useState({ bar: 0, heading: 0, controls: 0 });
  const stacked = room.bar > 0 && room.heading + room.controls + tokens.spaceSm > room.bar - 32;
  const widthOf =
    (part: keyof typeof room) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { width } = nativeEvent.layout;
      setRoom((was) => (was[part] === width ? was : { ...was, [part]: width }));
    };
  const one = STATES.find((state) => state === view.choice);

  return (
    <View
      ref={bar}
      style={[styles.pinned, stacked && styles.pinnedStacked]}
      onLayout={widthOf('bar')}
      testID="demo.guestList.pinned"
    >
      <View
        style={[styles.pinnedHeading, stacked && styles.pinnedHeadingStacked]}
        onLayout={widthOf('heading')}
        accessible
        accessibilityRole="header"
        accessibilityLabel={
          section != null
            ? `${STANDING[section.state]}, ${figure(section.count)}`
            : shownWords(view.shown, totals.guests)
        }
        testID="demo.guestList.pinned.heading"
      >
        {section != null ? (
          <SectionHeading state={section.state} count={section.count} pinned />
        ) : one != null && view.typed.trim() === '' ? (
          <SectionHeading state={one} count={view.shown} pinned />
        ) : (
          <Words size={16} line={1.25} weight="semibold" figures>
            {shownWords(view.shown, totals.guests)}
          </Words>
        )}
      </View>
      <View style={styles.pinnedControls} onLayout={widthOf('controls')}>
        <RoundControl label={WORDS.find} onPress={onSearch} testID="demo.guestList.pinned.search">
          <Glyph name="search" size={20} ink={tokens.colorInk} weight={2.2} />
        </RoundControl>
        <Filter
          words={CHOICE[view.choice]}
          choice={view.choice}
          counts={counts}
          lines={lines}
          align="end"
          startsOpen={false}
          asked={0}
          onChoice={props.onChoice}
          testID="demo.guestList.pinned.filter"
        />
        {caps.adds && (
          <PlusButton
            size={44}
            onPress={() => props.onElse(WORDS.add)}
            testID="demo.guestList.pinned.add"
          />
        )}
      </View>
    </View>
  );
}

/** The list on a phone, and beside a guest's page on an iPad on its side, where it is one run by name. */
export function PhoneList({
  props,
  beside,
  foot,
}: {
  props: ListProps;
  beside: boolean;
  foot: number;
}) {
  const { view, sections, counts, totals, caps, stage, pressed, inHand } = props;
  const list = useRef<FlatListInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const bar = useRef<ViewInstance>(null);
  const reminder = useRef<ViewInstance>(null);
  const makeLive = useRef<ViewInstance>(null);
  const headings = useRef(new Map<number, ViewInstance>());
  const first = useRef(0);
  const [head, setHead] = useState(0);
  const [past, setPast] = useState(false);
  const [current, setCurrent] = useState(0);
  const [asked, setAsked] = useState(0);
  const items = useMemo(() => itemsOf(view, sections), [view, sections]);
  const says = beside || rowSaysReply(view);
  const starts = useStartsAt(
    list,
    props.startAt == null
      ? null
      : items.findIndex(
          (item) => item.kind === 'row' && item.row === view.rows[props.startAt ?? 0],
        ),
    props.startAtEnd,
    beside ? 0 : PINNED,
    props.resets,
  );

  const settle = useCallback(() => {
    const at = items[first.current]?.section ?? 0;
    const next = headings.current.get(at + 1);
    if (next == null || bar.current == null) {
      setCurrent(at);

      return;
    }
    next.measureInWindow((_x, top) =>
      bar.current?.measureInWindow((_barX, barTop, _width, tall) =>
        setCurrent(top <= barTop + tall ? at + 1 : at),
      ),
    );
  }, [items]);

  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: Seen<Item>[] }) => {
    const top = viewableItems[0];
    if (top?.index == null) return;
    first.current = top.index;
  });

  useEffect(settle, [settle, past]);

  if (props.empty)
    return (
      <View style={[styles.emptyPage, { paddingBottom: foot }]}>
        <View style={styles.emptyHead}>
          <Words size={28} line={1.2} weight="bold" tracking={-0.02} accessibilityRole="header">
            {WORDS.title}
          </Words>
          {caps.adds && (
            <PlusButton
              size={48}
              onPress={() => props.onElse(WORDS.add)}
              testID="demo.guestList.plus"
            />
          )}
        </View>
        <EmptyCard
          wide={false}
          adds={caps.adds}
          onWay={(way) =>
            props.onElse(
              way === 'add' ? WORDS.add : way === 'contacts' ? WORDS.fromContacts : WORDS.paste,
            )
          }
        />
      </View>
    );

  const top = (
    <View
      style={styles.head}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => setHead(nativeEvent.layout.height)}
    >
      <Words size={28} line={1.2} weight="bold" tracking={-0.02} accessibilityRole="header">
        {WORDS.title}
      </Words>
      <Summary
        totals={totals}
        counts={counts}
        size={15}
        expanded={false}
        onPress={() => setAsked((times) => times + 1)}
      />
      {stage === 'draft' && (
        <View style={styles.draft}>
          <DraftCard
            inRow={false}
            onMakeLive={() => props.onMakeLive(makeLive)}
            opener={makeLive}
          />
        </View>
      )}
      <View style={styles.searchRow}>
        <SearchField value={view.typed} onChange={props.onTyped} field={field} />
        {caps.adds && !beside && (
          <PlusButton
            size={48}
            onPress={() => props.onElse(WORDS.add)}
            testID="demo.guestList.plus"
          />
        )}
      </View>
      <View style={styles.filterRow}>
        <Filter
          words={pillWords(view.choice, counts)}
          choice={view.choice}
          counts={counts}
          lines={props.lines}
          align="start"
          startsOpen={props.menuStartsOpen}
          asked={asked}
          onChoice={props.onChoice}
          testID="demo.guestList.filter"
        />
        {view.narrowed && (
          <CountLine shown={view.shown} guests={totals.guests} onClear={props.onClear} />
        )}
      </View>
      {props.reminder != null && (
        <View style={styles.action}>
          <ReminderButton
            count={props.reminder}
            full
            onPress={() => props.onReminder(reminder)}
            opener={reminder}
          />
        </View>
      )}
      {stage === 'day' && (
        <View style={styles.action}>
          <FilledButton
            label={WORDS.checkIn}
            glyph="tick"
            full
            onPress={() => props.onElse(WORDS.checkIn)}
            testID="demo.guestList.checkIn"
          />
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.grow}>
      <FlatList
        ref={list}
        data={items}
        keyExtractor={(item) => item.key}
        renderItem={({ item }) =>
          item.kind === 'heading' ? (
            <View
              ref={(node) => {
                if (node == null) headings.current.delete(item.section);
                else headings.current.set(item.section, node);
              }}
              style={styles.heading}
              accessible
              accessibilityRole="header"
              accessibilityLabel={`${STANDING[sections?.[item.section]?.state ?? 'coming']}, ${figure(sections?.[item.section]?.count ?? 0)}`}
              testID={`demo.guestList.heading.${sections?.[item.section]?.state}`}
            >
              <SectionHeading
                state={sections?.[item.section]?.state ?? 'coming'}
                count={sections?.[item.section]?.count ?? 0}
                pinned={false}
              />
            </View>
          ) : (
            <GuestRow
              row={item.row}
              says={says}
              open={foldOpen(item.row, view.choice, pressed, inHand?.guest === item.row.guest.id)}
              caps={caps}
              lit={inHand?.guest === item.row.guest.id}
              marked={
                inHand != null && inHand.guest === item.row.guest.id ? inHand.companion : null
              }
              first={item.first}
              last={item.last}
              onOpen={props.onOpen}
              onFold={props.onFold}
            />
          )
        }
        ListHeaderComponent={top}
        ListEmptyComponent={view.narrowed ? <NoMatch onClear={props.onClear} /> : undefined}
        contentContainerStyle={[styles.content, { paddingBottom: foot }]}
        onScroll={({ nativeEvent }) => {
          setPast(!beside && head > 0 && nativeEvent.contentOffset.y >= head);
          settle();
        }}
        scrollEventThrottle={16}
        onScrollBeginDrag={starts.onTouched}
        onScrollToIndexFailed={starts.onFailed}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABLE}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={14}
        windowSize={11}
        testID="demo.guestList.list"
      />
      {past && items.length > 0 && (
        <PinnedLine
          bar={bar}
          section={sections?.[current] ?? null}
          props={props}
          onSearch={() => {
            list.current?.scrollToOffset({ offset: 0, animated: true });
            setTimeout(() => field.current?.focus(), 400);
          }}
        />
      )}
    </View>
  );
}

const VIEWABLE = { itemVisiblePercentThreshold: 1 } as const;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  content: { paddingTop: tokens.spaceSm, paddingHorizontal: tokens.spaceXxl },
  head: { paddingBottom: tokens.spaceXxs },
  draft: { marginTop: tokens.spaceLg },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    marginTop: tokens.spacePillEnd,
  },
  filterRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
    marginTop: tokens.spaceSm,
  },
  action: { marginTop: tokens.spaceMd, marginBottom: tokens.spaceHair },
  heading: { minHeight: 52, justifyContent: 'center', paddingTop: 8, paddingHorizontal: 4 },
  headingWords: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  slice: {
    paddingHorizontal: tokens.spaceXl,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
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
  hairline: { height: 1, marginLeft: 48, backgroundColor: BOARD.colorHairline },
  lit: {
    marginHorizontal: -tokens.spaceXl,
    paddingHorizontal: tokens.spaceXl,
    backgroundColor: LOOK.selected,
    boxShadow: `inset 3px 0 0 ${tokens.colorAccent}`,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  rowPlain: { minHeight: 55, paddingVertical: 10 },
  rowRich: { minHeight: 63, paddingVertical: 8 },
  rowWords: { flex: 1, minWidth: 0, gap: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  foldLine: { alignSelf: 'flex-start', maxWidth: '100%', marginTop: 2 },
  foldBeside: { position: 'absolute', right: 0, top: -3 },
  block: {
    marginLeft: 48,
    marginBottom: 10,
    paddingVertical: 2,
    borderRadius: 12,
    backgroundColor: tokens.colorInset,
    overflow: 'hidden',
  },
  blockRow: { paddingHorizontal: 12 },
  blockRule: { height: 1, marginHorizontal: 12, backgroundColor: tokens.colorBorder },
  marked: { backgroundColor: LOOK.selected, boxShadow: `inset 3px 0 0 ${tokens.colorAccent}` },
  alone: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: 10,
  },
  aloneWords: { flex: 1, minWidth: 0, gap: 4 },
  pinned: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    minHeight: PINNED,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
    paddingLeft: tokens.spaceXxl,
    paddingRight: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
    backgroundColor: BOARD.colorPage,
  },
  pinnedStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
    gap: tokens.spaceXxs,
    paddingTop: tokens.spaceXs,
    paddingBottom: tokens.spaceXs,
  },
  pinnedHeading: { flexShrink: 0 },
  pinnedHeadingStacked: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  pinnedControls: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: tokens.spaceSm,
    flexShrink: 0,
  },
  emptyPage: { flex: 1, paddingTop: tokens.spaceSm, paddingHorizontal: tokens.spaceXxl },
  emptyHead: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});

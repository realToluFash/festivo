import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  type FlatListInstance,
  type LayoutChangeEvent,
  RefreshControl,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import {
  type Anchor,
  anchorUnder,
  useAnchorFollowsTurn,
} from '../../components/SummaryOverlays.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { hiddenBehind } from '../layerHooks.ts';
import {
  Chevron,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useBandPlace, useKeptAsBandGoes } from '../BandPlace.tsx';
import { type TakesPress, usePressEnds } from '../phoneFoot.tsx';
import { Pressable } from '../pressedRow.tsx';
import { CheckInButton } from './CheckInButton.tsx';
import { EventKept, useEventKept } from './EventKept.tsx';
import { FOOT_FADE } from './footFade.ts';
import {
  AllergyChip,
  Avatar,
  ClearFilter,
  CompanionLines,
  DraftCard,
  EmptyCard,
  FilterMenu,
  FilterPill,
  Fold,
  GroupChip,
  LOOK,
  NoMatch,
  OVER_PRESS,
  PlusButton,
  ReminderButton,
  ReplyMark,
  RoundControl,
  RowPress,
  SearchField,
  ShownCount,
  StatusWord,
  Summary,
  hasFilledFold,
} from './GuestListParts.tsx';
import { ChangedFailed, GuestsTitle, type Pull } from './GuestListRead.tsx';
import {
  type Capabilities,
  type Choice,
  type Companion,
  type Counts,
  type Found,
  type Guest,
  type GuestState,
  type MenuLine,
  type NotReplied,
  STATES,
  type Section,
  type Stage,
  type Totals,
  type View as Shown,
  clearsOf,
  companionStandings,
  foldOpen,
  rowSaysReply,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import { useListWords } from './GuestListSpeech.tsx';
import { NotRepliedLine } from './NotRepliedLine.tsx';
import { CountedWords, NameWords, PinnedWords } from './WholeNames.tsx';
import { type Holding, type Scrolls, holdingOf, scrollsOf, standsOf } from './holds.ts';
import { useNarrowedTop } from './narrowedTop.ts';
import { type Returned, useReturnsToRow } from './returnsToRow.ts';
import { type Shape, type Shaped, closedRow, guessedAt, rowHeightsOf } from './rowHeights.ts';
import { type Lands, type Reveals, useLanding } from './useLanding.ts';
import { useRowTall } from './useRowTall.ts';

const SECONDARY = tokens.colorInkSecondary;
const PINNED = 56;

export interface Seen<T> {
  index?: number | null | undefined;
  item: T;
}

export interface InHand {
  guest: string;
  companion: string | null;
}

export interface ListProps {
  /** Whose guests they are, or null on an iPad on its side, where the sidebar says it. */
  event: SampleEvent | null;
  view: Shown;
  sections: readonly Section[] | null;
  totals: Totals;
  counts: Counts;
  lines: readonly MenuLine[];
  caps: Capabilities;
  stage: Stage;
  empty: boolean;
  contactsNote: string | undefined;
  pressed: ReadonlyMap<string, boolean>;
  inHand: InHand | null;
  reminder: number | null;
  notReplied: NotReplied | null;
  /** Counts the times the list was narrowed or cleared: each shows it from its top. */
  resets: number;
  menuStartsOpen: boolean;
  startAt: number | null;
  startAtEnd: boolean;
  /** The list is being read again, however that began; a pull has its own spinner as well. */
  refreshing: boolean;
  pull: Pull;
  titleRef: RefObject<TextHandle | null> | undefined;
  returned: Returned | null;
  /** Who has said yes to the event's new dates, and who has yet to: under the totals, over Find a guest. */
  dates?: { figures: ReactNode; card: ReactNode } | null | undefined;
  onChangedAgain: (() => void) | null;
  /** What was added to the list or could not be, over its rows. */
  notices?: ((lands: Lands, reveals: Reveals) => ReactNode) | null | undefined;
  /** Whether a press is the rest of a repeated tap whose first dismissed a notice: nothing on the list takes it. */
  tapGoesOn: () => boolean;
  onTyped: (typed: string) => void;
  onChoice: (choice: Choice) => void;
  onFold: (row: Found, open: boolean) => void;
  onOpen: (guest: Guest, companion: Companion | null) => void;
  onReminder: (opener: RefObject<ViewInstance | null>) => void;
  onMakeLive: (opener: RefObject<ViewInstance | null>) => void;
  onElse: (what: string) => void;
  /** Told who stands at the list's top as it scrolls, or null while its own head is there. */
  onPlace: (guest: string | null) => void;
}

export function Filter({
  words,
  choice,
  counts,
  lines,
  align,
  grows = false,
  startsOpen,
  asked,
  focusable,
  onChoice,
  testID,
}: {
  words: string;
  choice: Choice;
  counts: Counts;
  lines: readonly MenuLine[];
  align: 'start' | 'end';
  grows?: boolean;
  startsOpen: boolean;
  /** Counts the times something else asked for the menu: the totals and the bar open it too. */
  asked: number;
  focusable?: boolean;
  onChoice: (choice: Choice) => void;
  testID: string;
}) {
  const { pillWords } = useListWords();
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
        grows={grows}
        focusable={focusable}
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

export interface Placing {
  frame: RefObject<ViewInstance | null>;
  target: RefObject<ViewInstance | null>;
  offset: RefObject<number>;
  room: RefObject<number>;
  tall: RefObject<number>;
  scrolls: Scrolls;
  returning: Holding;
  foot: number;
}

const TRIES = 50;
const QUICK = 25;
const ASKS_AGAIN = 5;

/** Holds a list at the row it opened at, or at its end, while the rows above it are still being measured, and never once the list is touched or the row stands. */
export function useStartsAt(
  list: RefObject<FlatListInstance | null>,
  placing: Placing,
  index: number | null,
  atEnd: boolean,
  resets: number,
  /** Find a guest, where it scrolls with the list. */
  field: RefObject<TextInputInstance | null> | null,
) {
  const touched = useRef(false);
  const [start] = useState({ index, atEnd });
  const was = useRef(resets);
  const toTop = useNarrowedTop(list, field, placing.offset);

  useEffect(() => {
    if (was.current === resets) return;
    was.current = resets;
    touched.current = true;
    toTop();
  }, [toTop, resets]);
  useEffect(() => {
    const at = start.index;
    if (at == null || at < 0) return undefined;
    let wait: ReturnType<typeof setTimeout> | null = null;
    let tries = 0;
    const stands = standsOf();
    const to = (offset: number) => {
      placing.scrolls.asked();
      list.current?.scrollToOffset({ offset: Math.max(0, offset), animated: false });
    };
    const step = () => {
      tries += 1;
      if (tries > TRIES) touched.current = true;
      if (touched.current) return;
      if (placing.scrolls.watches()) {
        wait = setTimeout(step, 160);

        return;
      }
      const row = placing.target.current;
      if (row == null) {
        // The first jump can land short, as after a turn, and the row is then never drawn unless it is asked for again.
        if (tries % ASKS_AGAIN === 0) {
          placing.scrolls.asked();
          list.current?.scrollToIndex({
            index: at,
            animated: false,
            viewOffset: placing.room.current,
          });
        }
        wait = setTimeout(step, 160);

        return;
      }
      row.measureInWindow((_x, top, _wide, tall) =>
        placing.frame.current?.measureInWindow((_frameX, frameTop, _frameWide, frameTall) => {
          const delta = start.atEnd
            ? top + tall + placing.foot - frameTop - frameTall
            : top - frameTop - placing.room.current;
          if (touched.current) return;
          const placed = Math.abs(delta) < 1;
          if (stands(placing.offset.current, placing.tall.current, placed)) {
            touched.current = true;

            return;
          }
          if (!placed) to(placing.offset.current + delta);
          wait = setTimeout(step, tries < QUICK ? 160 : 400);
        }),
      );
    };
    wait = setTimeout(step, 80);

    return () => {
      if (wait != null) clearTimeout(wait);
    };
  }, [list, placing, start]);

  return {
    onTouched: () => {
      touched.current = true;
    },
    letsGo: () => {
      const index = touched.current ? null : start.index;
      touched.current = true;

      return index;
    },
  };
}

export function SectionHeading({
  state,
  count,
  pinnedIn = null,
}: {
  state: GuestState;
  count: number;
  /** The width of the bar it is pinned in. */
  pinnedIn?: number | null;
}) {
  const { STANDING, figure } = useListWords();
  const scale = useTextScale();
  const grown = atAccessibilitySizes(scale) && pinnedIn == null;
  const size = pinnedIn == null ? 22 : 20;
  const side = useMarkSize(size);
  const middle = Math.round((20 * 1.25 * scale - side) / 2);

  return (
    <View style={[styles.headingWords, grown && styles.headingGrown]}>
      <View style={grown && { marginTop: middle }}>
        <ReplyMark standing={state} size={size} />
      </View>
      {grown ? (
        <CountedWords word={STANDING[state]} count={figure(count)} />
      ) : (
        <View style={styles.headingCount}>
          {pinnedIn == null ? (
            <>
              <Words size={20} line={1.25} weight="bold" tracking={-0.01}>
                {STANDING[state]}
              </Words>
              <Words size={17} line={1.25} ink={SECONDARY} figures>
                {` · ${figure(count)}`}
              </Words>
            </>
          ) : (
            <PinnedWords word={STANDING[state]} count={figure(count)} bar={pinnedIn} />
          )}
        </View>
      )}
    </View>
  );
}

function Alone({
  guest,
  companion,
  readsNeeds,
  pressable,
  onOpen,
}: {
  guest: Guest;
  companion: Companion;
  readsNeeds: boolean;
  pressable: RefObject<ViewInstance | null> | undefined;
  onOpen: ListProps['onOpen'];
}) {
  const { companionName, aloneSaid, guestOf, WORDS, allergyWords } = useListWords();
  const name = companionName(guest, companion);
  const standing = standingOf(guest, companion);

  return (
    <Pressable
      ref={pressable}
      onPress={() => onOpen(guest, companion)}
      style={({ pressed }) => [styles.alone, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={aloneSaid(guest, companion, readsNeeds)}
      testID={`demo.guestList.alone.${companion.id}`}
    >
      <Avatar name={name} />
      <View style={styles.aloneWords}>
        <NameWords size={17}>{name}</NameWords>
        <View style={styles.chips}>
          <StatusWord standing={standing} />
          {readsNeeds &&
            allergyWords(companion.allergies).map((allergy) => (
              <AllergyChip key={allergy} word={allergy} />
            ))}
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
  anchor,
  pressable,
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
  anchor?: RefObject<ViewInstance | null> | undefined;
  /** Holds what opens this guest, which takes the focus on the way back. */
  pressable: RefObject<ViewInstance | null> | undefined;
  onOpen: ListProps['onOpen'];
  onFold: ListProps['onFold'];
}) {
  const { guestSaid, companionSaid, allergyWords, opensGuest } = useListWords();
  const { guest } = row;
  const [foldWidth, setFoldWidth] = useState(0);
  const allergies = caps.readsNeeds ? allergyWords(guest.allergies) : [];
  const rich = says || allergies.length > 0 || guest.group != null;
  const folds = caps.folds && guest.companions.length > 0;
  const under = useStacked();
  const filled = folds && hasFilledFold(guest, caps.readsNeeds);
  const besideName = folds && !filled && !under;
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
      ref={anchor}
      style={[styles.slice, first && styles.sliceFirst, last && styles.sliceLast]}
      testID={`demo.guestList.row.${guest.id}`}
    >
      {!first && <View style={styles.hairline} />}
      {row.own ? (
        <View style={lit && styles.lit}>
          <RowPress
            opener={pressable}
            said={guestSaid(guest, caps.readsNeeds, says)}
            selected={lit}
            onPress={() => onOpen(guest, null)}
            style={[styles.row, rich ? styles.rowRich : styles.rowPlain]}
            testID={`demo.guestList.guest.${guest.id}`}
          >
            <View {...OVER_PRESS}>
              <Avatar name={guest.name} />
            </View>
            <View style={[styles.rowWords, under && styles.rowUnder]} pointerEvents="box-none">
              <View {...OVER_PRESS}>
                <NameWords size={17} beside={besideName ? foldWidth + 8 : 0}>
                  {guest.name}
                </NameWords>
              </View>
              {under && folds && <View style={styles.foldLine}>{fold}</View>}
              {rich && (
                <View {...OVER_PRESS} style={styles.chips}>
                  {says && <StatusWord standing={stateOf(guest)} />}
                  {allergies.map((allergy) => (
                    <AllergyChip key={allergy} word={allergy} />
                  ))}
                  {guest.group != null && <GroupChip word={guest.group} />}
                </View>
              )}
              {filled && !under && <View style={styles.foldLine}>{fold}</View>}
              {besideName && (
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
            <View {...OVER_PRESS}>
              <Chevron />
            </View>
          </RowPress>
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
                      accessibilityLabel={`${companionSaid(guest, companion, caps.readsNeeds)}.${opensGuest(guest)}`}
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
        </View>
      ) : (
        guest.companions
          .filter((companion) => row.companions.includes(companion.id))
          .map((companion) => (
            <Alone
              key={companion.id}
              guest={guest}
              companion={companion}
              readsNeeds={caps.readsNeeds}
              pressable={pressable}
              onOpen={onOpen}
            />
          ))
      )}
    </View>
  );
}

/** Tells the list which sections have rows drawn: the line that stays reads its section from them. */
function Drawn({
  section,
  count,
  onLayout,
  takesPress,
  children,
}: {
  section: number;
  count: (section: number, by: number) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  takesPress: TakesPress;
  children: ReactNode;
}) {
  useEffect(() => {
    count(section, 1);

    return () => count(section, -1);
  }, [count, section]);

  return (
    <View onLayout={onLayout} onStartShouldSetResponderCapture={takesPress}>
      {children}
    </View>
  );
}

type Item =
  | (Shaped & { kind: 'heading'; section: number })
  | (Shaped & { kind: 'row'; section: number; row: Found; first: boolean; last: boolean });

const NO_ITEMS: readonly Item[] = [];
const LIST_TOP = tokens.spaceSm;
const KEPT_ABOVE = 2;
const TALL = { heading: 52, plain: 57, chips: 65.5, fold: 33, opened: 58, alone: 80 };

function shapeOf(
  row: Found,
  says: boolean,
  open: boolean,
  caps: Capabilities,
  under: boolean,
): Shape {
  const { guest } = row;
  const standings = companionStandings(row);
  if (!row.own)
    return {
      shape: `alone ${standings.join(' ')}`,
      guess: standings.length * TALL.alone,
    };
  const chips = says || (caps.readsNeeds && guest.allergies.length > 0) || guest.group != null;
  const folds = caps.folds && guest.companions.length > 0;
  const fold = folds && (under || hasFilledFold(guest, caps.readsNeeds));

  return {
    shape: `${chips ? 'chips' : 'plain'}${fold ? ' fold' : ''}${open ? ` open ${standings.join(' ')}` : ''}`,
    guess:
      (chips ? TALL.chips : TALL.plain) +
      (fold ? TALL.fold : 0) +
      (open ? standings.length * TALL.opened : 0),
  };
}

function itemsOf(
  view: Shown,
  sections: readonly Section[] | null,
  shape: (row: Found) => Shape,
  scale: number,
): Item[] {
  const groups = sections ?? [{ state: null, rows: view.rows }];

  return groups.flatMap((group, section) => [
    ...(group.state == null
      ? []
      : [
          {
            kind: 'heading' as const,
            key: `heading.${group.state}`,
            shape: 'heading',
            guess: guessedAt(TALL.heading, scale),
            section,
          },
        ]),
    ...group.rows.map((row, at) => {
      const { shape: name, guess } = shape(row);

      return {
        kind: 'row' as const,
        key: row.guest.id,
        shape: name,
        guess: guessedAt(guess, scale),
        section,
        row,
        first: at === 0,
        last: at === group.rows.length - 1,
      };
    }),
  ]);
}

function PinnedLine({
  bar,
  top,
  shows,
  section,
  props,
  onSearch,
  onTall,
}: {
  bar: RefObject<ViewInstance | null>;
  top: number;
  shows: boolean;
  section: Section | null;
  props: ListProps;
  onSearch: () => void;
  onTall: (tall: number) => void;
}) {
  const { STANDING, figure, shownWords, WORDS, CHOICE } = useListWords();
  const { view, counts, lines, caps, totals } = props;
  const [room, setRoom] = useState({ bar: 0, heading: 0, controls: 0 });
  const stacked = room.bar > 0 && room.heading + room.controls + 4 > room.bar - 32;
  const widthOf =
    (part: keyof typeof room) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const { width } = nativeEvent.layout;
      setRoom((was) => (was[part] === width ? was : { ...was, [part]: width }));
    };
  const one = STATES.find((state) => state === view.choice);
  const heading =
    section ?? (one != null && view.typed.trim() === '' ? { state: one, count: view.shown } : null);

  return (
    <View
      ref={bar}
      style={[styles.pinned, { top }, stacked && styles.pinnedStacked, !shows && styles.unseen]}
      pointerEvents={shows ? 'auto' : 'none'}
      {...hiddenBehind(!shows)}
      onLayout={(event: LayoutChangeEvent) => {
        widthOf('bar')(event);
        onTall(event.nativeEvent.layout.height);
      }}
      testID="demo.guestList.pinned"
    >
      <View
        style={[styles.pinnedHeading, stacked && styles.pinnedHeadingStacked]}
        onLayout={widthOf('heading')}
        accessible={shows}
        accessibilityRole="header"
        accessibilityLabel={
          heading != null
            ? `${STANDING[heading.state]}, ${figure(heading.count)}`
            : shownWords(view.shown, totals.guests)
        }
        testID="demo.guestList.pinned.heading"
      >
        {heading != null ? (
          <SectionHeading state={heading.state} count={heading.count} pinnedIn={room.bar} />
        ) : (
          <Words size={16} line={1.25} weight="semibold" figures>
            {shownWords(view.shown, totals.guests)}
          </Words>
        )}
      </View>
      <View
        style={[styles.pinnedControls, stacked && styles.pinnedControlsStacked]}
        onLayout={widthOf('controls')}
      >
        <RoundControl
          label={WORDS.find}
          onPress={onSearch}
          focusable={shows}
          testID="demo.guestList.pinned.search"
        >
          <Glyph name="search" size={20} ink={tokens.colorInk} weight={2.2} />
        </RoundControl>
        <Filter
          key={shows ? 'shows' : 'waits'}
          words={CHOICE[view.choice]}
          choice={view.choice}
          counts={counts}
          lines={lines}
          align="end"
          startsOpen={false}
          asked={0}
          focusable={shows}
          onChoice={props.onChoice}
          testID="demo.guestList.pinned.filter"
        />
        {caps.adds && (
          <PlusButton
            size={44}
            onPress={() => props.onElse(WORDS.add)}
            focusable={shows}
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
  const { WORDS, pillWords, STANDING, figure } = useListWords();
  const { view, sections, counts, totals, caps, stage, pressed, inHand } = props;
  const list = useRef<FlatListInstance>(null);
  const field = useRef<TextInputInstance>(null);
  const bar = useRef<ViewInstance>(null);
  const reminder = useRef<ViewInstance>(null);
  const makeLive = useRef<ViewInstance>(null);
  const headings = useRef(new Map<number, ViewInstance>());
  const [head, setHead] = useState(0);
  const [past, setPast] = useState(false);
  const [moved, setMoved] = useState(false);
  const [controls, setControls] = useState(PINNED);
  const [asked, setAsked] = useState(0);
  const says = rowSaysReply(view, beside);
  const scale = useTextScale();
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const inHandGuest = inHand?.guest ?? null;
  const items = useMemo(
    () =>
      itemsOf(
        view,
        sections,
        (row) =>
          shapeOf(
            row,
            says,
            foldOpen(row, view.choice, pressed, inHandGuest === row.guest.id),
            caps,
            large,
          ),
        scale,
      ),
    [view, sections, says, pressed, inHandGuest, caps, scale, large],
  );
  const [heights] = useState(() => rowHeightsOf(LIST_TOP));
  const frame = useRef<ViewInstance>(null);
  const target = useRef<ViewInstance | null>(null);
  const offset = useRef(0);
  useEffect(() => {
    offset.current = 0;
  }, [props.empty]);
  const room = useRef(beside ? 0 : PINNED);
  const tall = useRef(0);
  const rows = items.filter((item) => item.kind === 'row');
  const first =
    rows.find(({ row }) => !foldOpen(row, view.choice, pressed, inHandGuest === row.guest.id)) ??
    rows[0];
  const firstRow = useRowTall(
    heights,
    first && closedRow(first.key, shapeOf(first.row, says, false, caps, large), scale),
    scale,
  );
  const [nobody, setNobody] = useState<number | null>(null);
  const onNobody = ({ nativeEvent }: LayoutChangeEvent) => setNobody(nativeEvent.layout.height);
  const nobodyTall = first == null ? nobody : null;
  const reader = useScreenReaderOn();
  // A screen reader scrolls what it goes back up to only as far as the list's own top, where the event would lie over it.
  const namedOver = !beside && reader ? null : props.event;
  const kept = useEventKept(namedOver, {
    above: KEPT_ABOVE,
    controls: nobodyTall == null ? controls : 0,
    foot: Math.max(foot, FOOT_FADE),
    row: nobodyTall ?? firstRow.tall,
  });
  useEffect(() => {
    if (!beside) room.current = kept.tall + controls;
  }, [beside, controls, kept.tall]);
  const [tallest, setTallest] = useState({ scale, tall: controls });
  const onControls = useCallback(
    (tall: number) => {
      setControls(tall);
      setTallest((was) => (was.scale === scale && was.tall >= tall ? was : { scale, tall }));
    },
    [scale],
  );
  const least = nobodyTall ?? tallest.tall + firstRow.tall;
  const band = useBandPlace(beside ? null : least + foot);
  const moving = band.moving != null && <View style={styles.movingBand}>{band.moving}</View>;
  const [scrolls] = useState(scrollsOf);
  const goesTo = (y: number) => {
    scrolls.asked();
    list.current?.scrollToOffset({ offset: y, animated: false });
  };
  useKeptAsBandGoes(band, offset, goesTo);
  const press = usePressEnds({
    frame,
    covered: () => room.current,
    scrollsBy: (down) => goesTo(offset.current + down),
    tapGoesOn: props.tapGoesOn,
  });
  const ends = { marginBottom: press.endsOver };
  const under = { paddingBottom: Math.max(0, foot - press.endsOver) };
  const [returning] = useState(holdingOf);
  const placing = useMemo(
    () => ({ frame, target, offset, room, tall, scrolls, returning, foot }),
    [foot, returning, scrolls],
  );
  const [opensAt] = useState(() => {
    const index = props.startAtEnd
      ? items.length - 1
      : props.startAt == null
        ? null
        : items.findIndex(
            (item) => item.kind === 'row' && item.row === view.rows[props.startAt ?? 0],
          );

    return {
      index,
      key: index == null ? null : (items[index]?.key ?? null),
      section: index == null ? 0 : (items[index]?.section ?? 0),
    };
  });
  const starts = useStartsAt(
    list,
    placing,
    opensAt.index,
    props.startAtEnd,
    props.resets,
    beside ? null : field,
  );
  const [current, setCurrent] = useState(opensAt.section);
  const { row: back, onTouched: backTouched } = useReturnsToRow(
    list,
    placing,
    props,
    starts.onTouched,
    (guest) => items.findIndex((item) => item.kind === 'row' && item.row.guest.id === guest),
    field,
  );
  const landing = useLanding(list, placing, () => kept.tall, beside ? 0 : FOOT_FADE);
  const onTouched = () => {
    starts.onTouched();
    backTouched();
    landing.onTouched();
  };

  const [drawn] = useState(() => {
    const sections = new Map<number, number>();

    return {
      sections,
      count: (section: number, by: number) =>
        sections.set(section, (sections.get(section) ?? 0) + by),
    };
  });
  const last = Math.max(0, (sections?.length ?? 1) - 1);
  const settle = useCallback(
    (stands: number | null) => {
      const held = [...drawn.sections].filter(([, rows]) => rows > 0).map(([section]) => section);
      let low = held.length > 0 ? Math.min(...held) : 0;
      let high = held.length > 0 ? Math.max(...held) : last;
      const between = () =>
        setCurrent((was) => Math.max(0, Math.min(Math.max(stands ?? was, low), high)));
      const marks = [...headings.current];
      if (bar.current == null || marks.length === 0) {
        between();

        return;
      }
      bar.current.measureInWindow((_barX, barTop, _width, tall) => {
        let left = marks.length;
        marks.forEach(([section, node]) =>
          node.measureInWindow((_x, top) => {
            if (top <= barTop + tall) low = Math.max(low, section);
            else high = Math.min(high, section - 1);
            left -= 1;
            if (left === 0) between();
          }),
        );
      });
    },
    [drawn, last],
  );

  useEffect(() => settle(null), [settle, past]);

  const draftLine = stage === 'draft' && (
    <View style={styles.draft}>
      <DraftCard inRow={false} onMakeLive={() => props.onMakeLive(makeLive)} opener={makeLive} />
    </View>
  );
  const checkIn = stage === 'day' && (
    <View style={styles.action}>
      <CheckInButton full onElse={props.onElse} />
    </View>
  );

  if (props.empty)
    return (
      <View key="nobody" ref={frame} style={styles.grow} onFocus={press.onFocus}>
        <FlatList
          ref={list}
          data={NO_ITEMS}
          renderItem={() => null}
          ListHeaderComponent={
            <View onStartShouldSetResponderCapture={press.takesPress}>
              {moving}
              <GuestsTitle
                phone
                size={28}
                refreshing={props.refreshing}
                titleRef={props.titleRef}
                event={props.event}
                end={
                  caps.adds && (
                    <PlusButton
                      size={48}
                      onPress={() => props.onElse(WORDS.add)}
                      testID="demo.guestList.plus"
                    />
                  )
                }
              />
              {props.notices?.(landing.lands, landing.reveals)}
              {draftLine}
              {checkIn}
              <EmptyCard
                wide={false}
                compact={props.notices != null || stage !== 'planning'}
                adds={caps.adds}
                contactsNote={props.contactsNote}
                onFirst={onNobody}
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
          style={ends}
          contentContainerStyle={[styles.emptyPage, under]}
          refreshControl={<RefreshControl {...props.pull} />}
          onScroll={({ nativeEvent }) => {
            offset.current = nativeEvent.contentOffset.y;
            if (scrolls.heard()) onTouched();
          }}
          scrollEventThrottle={16}
          onScrollBeginDrag={onTouched}
          showsVerticalScrollIndicator={false}
          testID="demo.guestList.nobody"
        />
      </View>
    );

  const clears = clearsOf(view);
  const count = view.narrowed && <ShownCount shown={view.shown} guests={totals.guests} />;
  const top = (
    <View
      style={styles.head}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => {
        setHead(nativeEvent.layout.height);
        if (!beside) heights.headed(nativeEvent.layout.height);
      }}
      onStartShouldSetResponderCapture={press.takesPress}
    >
      {moving}
      <GuestsTitle
        phone={!beside}
        size={28}
        refreshing={props.refreshing}
        titleRef={props.titleRef}
        event={props.event}
        onEvent={kept.onEvent}
      />
      <Summary
        totals={totals}
        counts={counts}
        size={15}
        expanded={false}
        onPress={() => setAsked((times) => times + 1)}
      />
      {props.dates?.figures}
      {!beside && props.dates?.card}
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
      <View style={[styles.filterRow, large && styles.filterWraps]}>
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
        {clears.filter ? <ClearFilter onPress={() => props.onChoice('all')} /> : count}
      </View>
      {clears.filter && <View style={styles.countUnder}>{count}</View>}
      {props.onChangedAgain != null && <ChangedFailed onRetry={props.onChangedAgain} />}
      {props.notices?.(landing.lands, landing.reveals)}
      {draftLine}
      {props.notReplied != null && (
        <View style={styles.notReplied}>
          <NotRepliedLine notReplied={props.notReplied} size={15} />
        </View>
      )}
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
      {checkIn}
    </View>
  );

  const cardBeside = beside && props.dates?.card != null && (
    <View
      style={styles.cardBeside}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => heights.headed(nativeEvent.layout.height)}
    >
      {props.dates.card}
    </View>
  );

  return (
    <View style={styles.grow}>
      {beside && <View style={styles.headBeside}>{top}</View>}
      <View ref={frame} style={styles.grow} onLayout={kept.onFrame} onFocus={press.onFocus}>
        <FlatList
          removeClippedSubviews={false}
          ref={list}
          data={items}
          keyExtractor={(item) => item.key}
          getItemLayout={(_, index) => heights.layout(items, index)}
          renderItem={({ item }) => (
            <Drawn
              key={scale}
              section={item.section}
              count={drawn.count}
              takesPress={press.takesPress}
              onLayout={({ nativeEvent: { layout } }) => {
                heights.measured(item, layout.height, layout.width, scale);
                firstRow.onMeasured();
              }}
            >
              {item.kind === 'heading' ? (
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
                  />
                </View>
              ) : (
                <GuestRow
                  row={item.row}
                  says={says}
                  open={foldOpen(
                    item.row,
                    view.choice,
                    pressed,
                    inHand?.guest === item.row.guest.id,
                  )}
                  caps={caps}
                  lit={inHand?.guest === item.row.guest.id}
                  marked={
                    inHand != null && inHand.guest === item.row.guest.id ? inHand.companion : null
                  }
                  first={item.first}
                  last={item.last}
                  anchor={item.key === opensAt.key ? target : undefined}
                  pressable={item.key === props.returned?.guest ? back : undefined}
                  onOpen={props.onOpen}
                  onFold={props.onFold}
                />
              )}
            </Drawn>
          )}
          refreshControl={<RefreshControl {...props.pull} />}
          ListHeaderComponent={beside ? cardBeside || undefined : top}
          ListEmptyComponent={
            view.narrowed ? (
              <View onStartShouldSetResponderCapture={press.takesPress}>
                <NoMatch
                  view={view}
                  onTyped={props.onTyped}
                  onChoice={props.onChoice}
                  onFirst={onNobody}
                />
              </View>
            ) : undefined
          }
          style={ends}
          contentContainerStyle={[styles.content, under]}
          onScroll={({ nativeEvent }) => {
            offset.current = nativeEvent.contentOffset.y;
            if (scrolls.heard()) onTouched();
            const at = heights.at(items, nativeEvent.contentOffset.y + room.current);
            const stands = at == null ? [] : items.slice(at, at + 2);
            if (!beside) props.onPlace(stands.find((item) => item.kind === 'row')?.key ?? null);
            setPast(!beside && head > 0 && nativeEvent.contentOffset.y >= head - kept.tall);
            setMoved(nativeEvent.contentOffset.y >= band.tall + LIST_TOP - KEPT_ABOVE);
            settle(stands[0]?.section ?? null);
          }}
          scrollEventThrottle={16}
          onScrollBeginDrag={onTouched}
          onScrollToTop={onTouched}
          onContentSizeChange={(_wide, height) => {
            tall.current = height;
          }}
          initialScrollIndex={
            opensAt.index != null && opensAt.index > 0 ? opensAt.index : undefined
          }
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          initialNumToRender={14}
          windowSize={11}
          testID="demo.guestList.list"
        />
        {(past || (large && !beside)) && items.length > 0 && (
          <PinnedLine
            bar={bar}
            top={kept.tall}
            shows={past}
            section={sections?.[current] ?? null}
            props={props}
            onTall={onControls}
            onSearch={() => {
              onTouched();
              list.current?.scrollToOffset({ offset: 0, animated: true });
              setTimeout(() => field.current?.focus(), 400);
            }}
          />
        )}
        {moved && kept.tall > 0 && (
          <EventKept event={namedOver} above={KEPT_ABOVE} side={tokens.spaceXxl} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  content: { paddingTop: LIST_TOP, paddingHorizontal: tokens.spaceXxl },
  head: { paddingBottom: tokens.spaceXxs },
  headBeside: { paddingTop: tokens.spaceSm, paddingHorizontal: tokens.spaceXxl },
  cardBeside: { paddingBottom: tokens.spaceLg },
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
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 10,
    marginTop: tokens.spaceSm,
  },
  filterWraps: { justifyContent: 'flex-start', columnGap: 12, rowGap: 6 },
  countUnder: { paddingBottom: tokens.spaceXxs },
  notReplied: { marginTop: tokens.spaceXs },
  action: { marginTop: tokens.spaceMd, marginBottom: tokens.spaceHair },
  heading: { minHeight: 52, justifyContent: 'center', paddingTop: 8, paddingHorizontal: 4 },
  headingWords: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingGrown: { alignItems: 'flex-start' },
  headingCount: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', flexShrink: 1 },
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
  rowUnder: { gap: 6 },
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
  pinnedHeadingStacked: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 32,
    justifyContent: 'center',
  },
  pinnedControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    flexShrink: 0,
  },
  pinnedControlsStacked: { alignSelf: 'flex-end' },
  unseen: { opacity: 0 },
  movingBand: {
    marginTop: -LIST_TOP,
    marginHorizontal: -tokens.spaceXxl,
    marginBottom: LIST_TOP,
  },
  emptyPage: { paddingTop: tokens.spaceSm, paddingHorizontal: tokens.spaceXxl },
});

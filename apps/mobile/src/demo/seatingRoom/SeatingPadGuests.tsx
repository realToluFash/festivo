import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { tokens } from '../../theme/tokens.ts';
import { useArrival } from '../layerHooks.ts';
import type { Pad, Step } from './seatingPad.ts';
import { type Block, type PartyItem, inColumns } from './seatingPadColumns.ts';
import {
  Everyone,
  FoundRow,
  GUEST_BLANK,
  GuestRow,
  ResultHeading,
} from './SeatingPadGuestRows.tsx';
import { HereGroup } from './SeatingPadHere.tsx';
import { PadPanel, PanelHead } from './SeatingPadPanel.tsx';
import { PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { type Item, keyOf, trayItems } from './seatingRoomItems.ts';
import { NOBODY_BLANK, NobodyFound } from './SeatingRoomNobody.tsx';
import { INK2, Rule, SearchField, SwitchLine, shared } from './SeatingRoomParts.tsx';
import { pickedNeeds } from './seatingRoomFlow.ts';
import { trayOf } from './seatingRoomRules.ts';
import { GROUP_ORDER } from './seatingRoomSample.ts';
import { TRAY } from './seatingRoomSight.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { GroupChip } from './SeatingRoomTray.tsx';
import { story } from './seatingRoomWords.ts';
import type { GuestDrag } from './useGuestDrag.ts';
import { useAnswerOverKeys } from './useAnswerOverKeys.ts';
import { usePlaceKept } from './usePlaceKept.ts';
import { useSearchAnswer } from './useSearchAnswer.ts';

const NO_CUES: readonly never[] = [];

interface GuestsProps {
  pad: Pad;
  plan: SeatingPlan;
  /** Here now stands over the list and scrolls with it. */
  here: readonly SeatingGuest[];
  act: (step: Step) => void;
  drag: GuestDrag;
  /** On its way over the room, so not in the list as well. */
  carriedId: string | null;
  upright: boolean;
  /** What the keyboard takes of the panel's foot while a name is typed in it. */
  keys: number;
  opensAtEnd: boolean;
  /** The search opens with the keyboard up. */
  searches: boolean;
  /** The seats of a change that was refused stand over it. */
  covered: boolean;
  style: StyleProp<ViewStyle>;
}

/** Everyone without a seat: beside the room they go into, or under it with the iPad upright. */
export function SeatingPadGuests({
  pad,
  plan,
  here,
  act,
  drag,
  carriedId,
  upright,
  keys,
  opensAtEnd,
  searches,
  covered,
  style,
}: GuestsProps) {
  const { t } = useSpeech();
  const { floor } = pad;
  const { filter, may, online } = floor;
  const picked = floor.fromHere ? null : floor.picked;
  const heading = useArrival(covered);
  const close = useCallback(() => act({ act: 'tray', open: false }), [act]);
  const tray = useMemo(() => trayOf(plan, filter, GROUP_ORDER), [plan, filter]);
  const items = useMemo(() => trayItems(plan, floor, tray), [plan, floor, tray]);
  const cues = useMemo(() => (floor.fromHere ? NO_CUES : pickedNeeds(floor)), [floor]);
  const finding = filter.search.trim() !== '';
  const grown = usePadGrown();
  /** Larger text or Here now over the list leaves it no room of its own, so all that stands over it goes up with it. */
  const rolls = grown || here.length > 0;
  /** At the usual sizes only: larger text has one layout both ways up. */
  const wide = upright && !grown;
  const paged = wide && !finding;
  const rows = useMemo<readonly (Item | Block)[]>(
    () => (paged ? inColumns(items, carriedId) : items),
    [paged, items, carriedId],
  );
  const typing = keys > 0;
  const seeks = rolls && typing;
  const searchAt = useRef(0);
  const toSearch = useCallback(() => searchAt.current - SEARCH_CLEAR, []);
  const { list, ...kept } = usePlaceKept(
    rows,
    picked,
    upright,
    opensAtEnd,
    seeks ? toSearch : null,
  );
  const [page, setPage] = useState(0);
  const [tall, setTall] = useState(0);
  const title = finding ? story(t, 'findGuest') : t('seating.withoutSeat');
  const total = t('seating.trayCount', { n: tray.coming });
  const still = !may.manageSeating || !online;
  const { answer, field, answersAt, include, tapGoesOn } = useSearchAnswer(filter, items, act);
  /** Nobody's row, or the first found: the keyboard would stand over either beside the room. */
  const brought = items.findIndex(({ kind }) => kind !== 'result');
  const first = items[brought];
  const nobody = first?.kind === 'nobody';
  const brings = typing && !upright && !rolls && finding && first != null;
  const {
    frame,
    head: switches,
    more: moreLine,
    heading: counted,
    answer: found,
    rest,
    scrolls,
  } = useAnswerOverKeys(
    list,
    brings ? `${first.key}.${String(filter.unsure)}` : null,
    tall,
    nobody ? NOBODY_BLANK : GUEST_BLANK,
    !nobody,
  );
  const onPick = useCallback(
    (guestId: string | null) => {
      putKeysAway();
      act({ act: 'pick', guestId });
    },
    [act],
  );
  const onShow = useCallback(
    (guestId: string) => {
      putKeysAway();
      act({ act: 'showSeat', guestId });
    },
    [act],
  );

  const guestRow = ({ party: { lead }, party: one }: PartyItem, ruled: boolean) => (
    <GuestRow
      key={lead.id}
      party={one}
      picked={lead.id === picked}
      cues={lead.id === picked ? cues : NO_CUES}
      ruled={ruled}
      still={still}
      away={lead.id === carriedId}
      drag={drag}
      onPick={onPick}
    />
  );

  const row = ({ item, index }: { item: Item | Block; index: number }) => {
    switch (item.kind) {
      case 'block': {
        const follows = rows[index - 1]?.kind === 'block';

        return (
          <View
            style={[styles.block, index > 0 && { minHeight: page }]}
            onLayout={({ nativeEvent }) => {
              if (index === 0) setPage(nativeEvent.layout.height + RULE);
            }}
          >
            {item.columns.map((column, side) => (
              <View key={side === 0 ? 'first' : 'second'} style={styles.column}>
                {column.map((one, down) => guestRow(one, follows || down > 0))}
              </View>
            ))}
          </View>
        );
      }
      case 'result':
        return (
          <ResultHeading
            words={story(t, item.side === 'seated' ? 'seatedGroup' : 'notSeatedGroup', {
              count: item.count,
            })}
            alone={item.count === 0}
            ref={keyOf(item) === answersAt ? answer : undefined}
          />
        );
      case 'found':
        return (
          <FoundRow
            plan={plan}
            guest={item.guest}
            ends={item.ends}
            wide={upright}
            grown={grown}
            onShow={onShow}
          />
        );
      case 'party':
        return guestRow(item, index > 0 && rows[index - 1]?.kind === 'party');
      case 'nobody':
        return <NobodyFound widens={item.widens} onWiden={include} />;
      case 'everyone':
        return <Everyone plan={plan} />;
      default:
        return null;
    }
  };

  const render = (one: { item: Item | Block; index: number }) => {
    const at = brings ? { [brought - 1]: counted, [brought]: found }[one.index] : undefined;

    return at == null ? (
      row(one)
    ) : (
      <View ref={at} collapsable={false}>
        {row(one)}
      </View>
    );
  };

  const chips = !finding && tray.groups.length > 0;
  const unsure = (
    <SwitchLine
      label={t('seating.showUnsure')}
      words={
        grown ? (
          <PadWords size={14} line={1.35} style={shared.grow}>
            {t('seating.showUnsure')}
          </PadWords>
        ) : undefined
      }
      on={filter.unsure}
      aside={wide}
      onChange={(on) => act({ act: 'filter', filter: { unsure: on } })}
      testID="demo.seatingPad.unsure"
    />
  );
  const more = filter.unsure && (
    // The room is a view's: words beside a list in a column give up their own lines to it.
    <View ref={moreLine} collapsable={false} style={wide ? styles.moreAside : styles.more}>
      <PadWords size={13} line={1.3} ink={INK2} figures accessible>
        {t('seating.moreUnsure', { count: tray.undecided })}
      </PadWords>
    </View>
  );
  const undecided = (
    <>
      {unsure}
      {more}
      <Rule />
    </>
  );
  const pages = paged && !rolls && page > 0 && rows[0]?.kind === 'block' && cues.length === 0;
  /** The last page stands at the top like any other. */
  const under = pages ? tall - page + RULE : seeks ? tall : 0;

  useEffect(() => {
    if (!seeks) return undefined;
    const wait = setTimeout(
      () => list.current?.scrollToOffset({ offset: toSearch(), animated: true }),
      KEYS_UP_MS,
    );

    return () => clearTimeout(wait);
  }, [seeks, list, toSearch]);

  const head = (
    <PanelHead
      title={title}
      count={finding ? null : total}
      headingRef={heading}
      onClose={close}
      testID="demo.seatingPad.guests"
    >
      {wide && <View style={styles.aside}>{unsure}</View>}
    </PanelHead>
  );
  const tools = (
    <View
      collapsable={false}
      style={wide && styles.tools}
      onLayout={({ nativeEvent }) => {
        searchAt.current = nativeEvent.layout.y;
      }}
    >
      <View
        collapsable={false}
        style={wide ? { width: chips ? SEARCH_BESIDE : SEARCH_ALONE } : styles.search}
      >
        <SearchField
          value={filter.search}
          opens={searches}
          fieldRef={field}
          onChange={(search) => act({ act: 'filter', filter: { search } })}
          onFocus={() => undefined}
        />
      </View>
      {chips && (
        <View style={wide && shared.grow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={wide ? styles.chipsBeside : styles.chips}
          >
            <GroupChip
              words={t('seating.groupCount', { group: t('seating.listAll'), n: tray.listed })}
              on={tray.chosen.length === 0}
              onPress={() => act({ act: 'filter', filter: { groups: [] } })}
              testID="demo.seatingPad.group.all"
            />
            {tray.groups.map(({ group, people }, index) => {
              const key = group ?? '';
              const on = tray.chosen.includes(key);

              return (
                <GroupChip
                  key={key}
                  words={t('seating.groupCount', {
                    group: group ?? t('seating.noGroup'),
                    n: people,
                  })}
                  on={on}
                  onPress={() =>
                    act({
                      act: 'filter',
                      filter: {
                        groups: on
                          ? tray.chosen.filter((one) => one !== key)
                          : [...tray.chosen, key],
                      },
                    })
                  }
                  testID={`demo.seatingPad.group.${index}`}
                />
              );
            })}
          </ScrollView>
        </View>
      )}
      {wide && !chips && more}
    </View>
  );
  /** The search is next to what it finds. */
  const above = rolls ? (
    <View>
      {here.length > 0 && (
        <>
          <HereGroup {...{ pad, plan, act, drag, carriedId, upright }} guests={here} />
          <Rule />
        </>
      )}
      {head}
      {!wide && unsure}
      {!wide && more}
      {tools}
      <Rule />
    </View>
  ) : (
    !upright &&
    typing && (
      <View ref={switches} collapsable={false} style={styles.over}>
        {undecided}
      </View>
    )
  );

  return (
    <PadPanel
      upright={upright}
      tall={here.length > 0 ? 0 : TRAY}
      head={!rolls && head}
      covered={covered}
      style={style}
      onClose={close}
      testID="demo.seatingPad.guests"
    >
      {!rolls && tools}
      {!rolls && (upright ? <Rule /> : !typing && undecided)}
      {/* All of the list: a press on what it leaves empty would put the keyboard away. */}
      <View
        ref={frame}
        collapsable={false}
        style={styles.list}
        onStartShouldSetResponderCapture={tapGoesOn}
      >
        <FlatList
          removeClippedSubviews={false}
          ref={list}
          {...kept}
          data={rows}
          {...(above && { ListHeaderComponent: above })}
          {...(rest.holds && { stickyHeaderIndices: [0] })}
          {...scrolls}
          {...(pages && { snapToInterval: page })}
          keyExtractor={(item) => `${item.kind}.${item.key}`}
          renderItem={render}
          initialNumToRender={paged ? BLOCKS_FIRST : ROWS_FIRST}
          windowSize={9}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onLayout={({ nativeEvent }) => setTall(nativeEvent.layout.height)}
          contentContainerStyle={{ paddingBottom: Math.max(FOOT + keys, under, rest.foot) }}
          testID="demo.seatingPad.guests.list"
        />
      </View>
    </PadPanel>
  );
}

const FOOT = 12;
const SEARCH_CLEAR = 8;
const KEYS_UP_MS = 60;
const RULE = 1;
const ROWS_FIRST = 14;
const BLOCKS_FIRST = 2;
const SEARCH_BESIDE = 260;
const SEARCH_ALONE = 320;

const styles = StyleSheet.create({
  aside: { flexShrink: 1, marginRight: 8 },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingBottom: 8,
  },
  search: { paddingHorizontal: 16, paddingBottom: 8 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  chipsBeside: { gap: 8, paddingRight: 16 },
  more: { paddingHorizontal: 16, paddingBottom: 12 },
  moreAside: { flexShrink: 1, marginLeft: 8, paddingRight: 16 },
  list: { flex: 1 },
  over: { backgroundColor: tokens.colorCard },
  block: { flexDirection: 'row' },
  column: { flex: 1, minWidth: 0 },
});

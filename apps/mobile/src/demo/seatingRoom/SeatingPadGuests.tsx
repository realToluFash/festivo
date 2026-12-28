import type { SeatingPlan } from '@soirely/api-client';
import { pickedParty } from '@soirely/domain';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, usePullToClose, useRise } from '../layerHooks.ts';
import { AtFirstLine, Words } from '../overviewStages/StageMarks.tsx';
import type { Pad, Step } from './seatingPad.ts';
import { type Block, type PartyItem, inColumns } from './seatingPadColumns.ts';
import { hidden } from './SeatingPadDrawing.tsx';
import { Everyone, FoundRow, GuestRow, ResultHeading } from './SeatingPadGuestRows.tsx';
import { PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { type Item, trayItems } from './seatingRoomItems.ts';
import { INK2, Rule, SearchField, SwitchLine, shared } from './SeatingRoomParts.tsx';
import { resultWords } from './SeatingRoomPhone.tsx';
import { accessCues, trayOf } from './seatingRoomRules.ts';
import { GROUP_ORDER } from './seatingRoomSample.ts';
import { TRAY } from './seatingRoomSight.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { GroupChip } from './SeatingRoomTray.tsx';
import { story, tied } from './seatingRoomWords.ts';
import type { GuestDrag } from './useGuestDrag.ts';
import { usePlaceKept } from './usePlaceKept.ts';

const NO_CUES: readonly never[] = [];

interface GuestsProps {
  pad: Pad;
  plan: SeatingPlan;
  act: (step: Step) => void;
  drag: GuestDrag;
  /** On its way over the room, so not in the list as well. */
  carriedId: string | null;
  upright: boolean;
  /** What the keyboard takes of the panel's foot while a name is typed in it. */
  keys: number;
  opensAtEnd: boolean;
  style: StyleProp<ViewStyle>;
}

/** Everyone without a seat: beside the room they go into, or under it with the iPad upright. */
export function SeatingPadGuests({
  pad,
  plan,
  act,
  drag,
  carriedId,
  upright,
  keys,
  opensAtEnd,
  style,
}: GuestsProps) {
  const { t } = useSpeech();
  const { floor } = pad;
  const { filter, may, online, needs, picked } = floor;
  const heading = useArrival(false);
  const rise = useRise(upright ? TRAY : 0);
  const close = useCallback(() => act({ act: 'tray', open: false }), [act]);
  const pulled = usePullToClose(rise, upright, close);
  const tray = useMemo(() => trayOf(plan, filter, GROUP_ORDER), [plan, filter]);
  const items = useMemo(() => trayItems(plan, floor, tray), [plan, floor, tray]);
  const party = useMemo(() => pickedParty(plan, picked), [plan, picked]);
  const cues = useMemo(
    () => (party == null ? NO_CUES : accessCues(party, needs, may)),
    [party, needs, may],
  );
  const finding = filter.search.trim() !== '';
  const grown = usePadGrown();
  /** At the usual sizes only: larger text has one layout both ways up. */
  const wide = upright && !grown;
  const paged = wide && !finding;
  const rows = useMemo<readonly (Item | Block)[]>(
    () => (paged ? inColumns(items, carriedId) : items),
    [paged, items, carriedId],
  );
  const typing = keys > 0;
  const seeks = grown && typing;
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
  useReadOut(finding ? resultWords(t, items) : null, { afterTyping: filter.search });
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

  const render = ({ item, index }: { item: Item | Block; index: number }) => {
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
        return (
          <Words size={15} line={1.45} ink={INK2} accessible style={styles.nobody}>
            {story(t, 'nobodyMatches')}
          </Words>
        );
      case 'everyone':
        return <Everyone plan={plan} />;
      default:
        return null;
    }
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
    <View style={wide ? styles.moreAside : styles.more}>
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
  const pages = paged && page > 0 && rows[0]?.kind === 'block' && cues.length === 0;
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
    <View style={[styles.head, grown && styles.headGrown]}>
      <Words
        ref={heading}
        size={20}
        line={1.25}
        weight="bold"
        tracking={-0.01}
        accessible
        accessibilityRole="header"
        accessibilityLabel={finding ? title : `${title}, ${total}`}
        style={shared.grow}
      >
        {title}
        {!finding && (
          <Words size={17} ink={INK2} figures>
            {tied(` · ${total}`)}
          </Words>
        )}
      </Words>
      {wide && <View style={styles.aside}>{unsure}</View>}
      <AtFirstLine on={grown} words={20} line={1.25} mark={CLOSE}>
        <Pressable
          onPress={close}
          style={({ pressed }) => [styles.close, pressed && shared.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('seating.close')}
          testID="demo.seatingPad.guests.close"
        >
          <Glyph name="x" size={20} ink={tokens.colorInk} weight={2.2} />
        </Pressable>
      </AtFirstLine>
    </View>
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
  /** Larger text leaves a panel no room for the guests, so all that stands over them goes up with them. The search is next to what it finds. */
  const above = grown ? (
    <View>
      {head}
      {unsure}
      {more}
      {tools}
      <Rule />
    </View>
  ) : (
    !upright && typing && undecided
  );

  return (
    <Animated.View
      style={[styles.panel, style, { transform: [{ translateY: rise }] }]}
      onAccessibilityEscape={close}
      testID="demo.seatingPad.guests"
    >
      <View collapsable={false} {...pulled}>
        {upright && <View style={[styles.grab, grown && styles.grabGrown]} {...hidden} />}
        {!grown && head}
      </View>
      {!grown && tools}
      {!grown && (upright ? <Rule /> : !typing && undecided)}
      <FlatList
        ref={list}
        {...kept}
        data={rows}
        {...(above && { ListHeaderComponent: above })}
        {...(pages && { snapToInterval: page })}
        keyExtractor={(item) => `${item.kind}.${item.key}`}
        renderItem={render}
        initialNumToRender={paged ? BLOCKS_FIRST : ROWS_FIRST}
        windowSize={9}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onLayout={({ nativeEvent }) => setTall(nativeEvent.layout.height)}
        contentContainerStyle={{ paddingBottom: Math.max(FOOT + keys, under) }}
        testID="demo.seatingPad.guests.list"
      />
    </Animated.View>
  );
}

const FOOT = 12;
const CLOSE = 44;
const SEARCH_CLEAR = 8;
const KEYS_UP_MS = 60;
const RULE = 1;
const ROWS_FIRST = 14;
const BLOCKS_FIRST = 2;
const SEARCH_BESIDE = 260;
const SEARCH_ALONE = 320;

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  grab: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    marginTop: 9,
    borderRadius: 3,
    backgroundColor: tokens.colorControlBorder,
  },
  grabGrown: { marginBottom: 9 },
  head: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 8,
  },
  aside: { flexShrink: 1, marginRight: 8 },
  headGrown: { alignItems: 'flex-start', paddingTop: 8, paddingBottom: 4 },
  close: { width: CLOSE, height: CLOSE, alignItems: 'center', justifyContent: 'center' },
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
  block: { flexDirection: 'row' },
  column: { flex: 1, minWidth: 0 },
  nobody: { paddingVertical: 28, paddingHorizontal: 24, textAlign: 'center' },
});

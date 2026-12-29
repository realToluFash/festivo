import type { SeatingPlan } from '@soirely/api-client';
import { pickedParty, seatingName } from '@soirely/domain';
import { type Ref, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type LayoutChangeEvent,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { ScreenScroll, bothRefs } from '../../components/Screen.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { fitting } from '../../kit/seatingActs.ts';
import { type ListTab, tabRows } from '../../kit/seatingList.ts';
import { tokens } from '../../theme/tokens.ts';
import { BandFirst, useBandPlace, useKeptAsBandGoes } from '../BandPlace.tsx';
import { LOOK, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { useLayerScroll } from '../layerHooks.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { type Act, type Floor, pickedNeeds } from './seatingRoomFlow.ts';
import { useOverTabs } from './SeatingRoomFrame.tsx';
import { FOLDED, type Item, type List, firstOf, keyOf, listOf } from './seatingRoomItems.ts';
import { NoPlanCard } from './SeatingRoomNoPlan.tsx';
import { Segments, shared } from './SeatingRoomParts.tsx';
import { RoomPicture } from './SeatingRoomPicture.tsx';
import { useResultRoom } from './SeatingRoomBar.tsx';
import { AddTableRow, NoTables, PlaceRow, TabEmpty } from './SeatingRoomPlaces.tsx';
import { countsOf, firstWithRoom } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import type { Start } from './seatingRoomStates.ts';
import { Loading, Summary, Title } from './SeatingRoomTop.tsx';
import {
  EveryoneSeated,
  FoldedTray,
  FoundRow,
  Nobody,
  PartyRow,
  ResultHeading,
  TrayHead,
} from './SeatingRoomTray.tsx';
import { type Sizes, story, tied } from './seatingRoomWords.ts';
import { EDGE_FADE, TABS_SPACE, useListPlaces, useOpensAt } from './useListPlaces.ts';

const TABS: readonly (readonly [ListTab, string])[] = [
  ['space', 'seating.listWithSpace'],
  ['full', 'seating.listFull'],
  ['all', 'seating.listAll'],
];
const ROWS_FIRST = 14;
const PAGE_TOP = 4;
const PAGE_GAP = 12;
const PULLS_MS = 900;

interface PageProps {
  start: Start;
  floor: Floor;
  act: (act: Act) => void;
  sizes: Sizes;
  /** A prompt stands under the list, which then ends over it. */
  stays: boolean;
  /** How tall a result is that floats over the page for a while. */
  passes: number | null;
  /** The frame has the event under the bar, so the title goes without. */
  named: boolean;
  onNamed: (event: LayoutChangeEvent) => void;
  onRoom: (event: LayoutChangeEvent) => void;
  titleRef: RefObject<TextHandle | null>;
  /** What opened a sheet, for focus to come back to. */
  onOpened: (by: ViewInstance | null) => void;
  /** Whether what the picked party needs is out of sight. */
  onNeedsAway: (away: boolean) => void;
}

export function SeatingRoomPhone(props: PageProps) {
  const { reading, plan } = props.floor;

  return reading === 'ready' && plan != null ? (
    <PlanPage {...props} plan={plan} />
  ) : (
    <NoPlanPage {...props} />
  );
}

function useFirstUnderBand(firstRow: string | null = null) {
  const [first, setFirst] = useState<number | null>(null);
  const talls = useRef(new Map<string, number>());
  const onFirst = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setFirst(nativeEvent.layout.height),
    [],
  );
  const onRow = (row: string) => (event: LayoutChangeEvent) => {
    talls.current.set(row, event.nativeEvent.layout.height);
    if (row === firstRow) onFirst(event);
  };
  useEffect(() => {
    const tall = firstRow == null ? undefined : talls.current.get(firstRow);
    if (tall != null) setFirst(tall);
  }, [firstRow]);

  return { band: useBandPlace(first == null ? null : first + FOOT_FADE), onFirst, onRow };
}

function NoPlanPage({ floor, act, titleRef }: PageProps) {
  const { t } = useSpeech();
  const foot = useOverTabs();
  const { reading } = floor;
  const { band, onFirst } = useFirstUnderBand();

  return (
    <>
      <ScrollView
        contentContainerStyle={[styles.page, { paddingBottom: foot + tokens.spaceXxl }]}
        testID="demo.seatingRoom.page"
      >
        <BandFirst band={band} above={PAGE_TOP} side={tokens.spaceXxl} gap={PAGE_GAP} />
        {reading === 'loading' ? (
          <Loading />
        ) : (
          <>
            <Title titleRef={titleRef} />
            {reading === 'failed' ? (
              <Notice
                kind="fail"
                words={t('seating.failed')}
                actions={[
                  {
                    label: t('seating.tryAgain'),
                    onPress: () => act({ act: 'read' }),
                    testID: 'demo.seatingRoom.readAgain',
                  },
                ]}
                testID="demo.seatingRoom.notLoaded"
              />
            ) : (
              <NoPlanCard
                starts={floor.may.manageSeating}
                onStart={() => act({ act: 'startPlan' })}
                onFirst={onFirst}
              />
            )}
          </>
        )}
      </ScrollView>
      <FootFade />
    </>
  );
}

function FootFade() {
  return <View style={styles.footFade} pointerEvents="none" />;
}

export function resultWords(
  t: ReturnType<typeof useSpeech>['t'],
  items: readonly Item[],
): string | null {
  const said = items.flatMap((item) =>
    item.kind === 'result'
      ? [story(t, item.side === 'seated' ? 'seatedGroup' : 'notSeatedGroup', { count: item.count })]
      : item.kind === 'nobody'
        ? [story(t, 'nobodyMatches')]
        : [],
  );

  return said.length === 0 ? null : said.join('. ');
}

function PlanPage({
  start,
  floor,
  plan,
  act,
  sizes,
  stays,
  passes,
  named,
  onNamed,
  onRoom,
  titleRef,
  onOpened,
  onNeedsAway,
}: PageProps & { plan: SeatingPlan }) {
  const { t } = useSpeech();
  const { may, online, picked, chair, tab, filter, sending } = floor;
  const list = useMemo(() => listOf(plan, floor), [plan, floor]);
  const counts = useMemo(() => countsOf(plan), [plan]);
  const party = useMemo(() => pickedParty(plan, picked), [plan, picked]);
  const cues = useMemo(() => pickedNeeds(floor), [floor]);
  const pickedNow = useMemo(
    () =>
      party == null
        ? null
        : { name: seatingName(t, party.lead), people: 1 + party.companions.length },
    [party, t],
  );
  const lit = useMemo(() => (party == null ? null : fitting(list.rows, party)), [party, list.rows]);
  const scroll = useRef<ScrollViewInstance>(null);
  const overTabs = useOverTabs();
  const [pulling, setPulling] = useState(false);
  const room = useResultRoom(passes);
  const still = !may.manageSeating || !online;
  const views = !may.manageSeating && !may.manageGuests;
  useReadOut(filter.search.trim() === '' ? null : resultWords(t, list.items), {
    afterTyping: filter.search,
  });

  const body = useLayerScroll(scroll, { onTouched: () => letGo(), onScrolled: () => looks() });
  const { band, onFirst, onRow } = useFirstUnderBand(firstOf(list.items, floor));
  useKeptAsBandGoes(band, body.offset, (y) => scroll.current?.scrollTo({ y, animated: false }));
  const places = useListPlaces(scroll, body.offset);
  const { frame, hold, viewOf, onPick, bring, toTables, isAway } = places;
  const bringsTable = useCallback(
    (guestId: string, rows: List['rows']) => {
      const target = pickedParty(plan, guestId);
      const row = target == null ? null : firstWithRoom(tabRows(rows, tab), target);
      onPick(`party.${guestId}`, row == null ? null : `place.${row.id}`);
    },
    [plan, tab, onPick],
  );
  const letGo = useOpensAt(places, scroll, body.offset, start.opensAt, () => {
    if (picked != null && start.opensAt === 'tray') bringsTable(picked, list.rows);
    if (stays && start.opensAt === 'tabs') toTables('whole');
    if (start.opensAt === 'past') toTables('past');
  });

  const asks = cues.length > 0;
  const looks = useCallback(() => {
    if (asks) isAway('needs', onNeedsAway);
    else onNeedsAway(false);
  }, [asks, isAway, onNeedsAway]);
  useEffect(looks, [looks]);

  const choosesFor = chair == null ? null : `${chair.id}.${chair.seat}`;
  const chosenFor = useRef(choosesFor);
  useEffect(() => {
    if (chosenFor.current === choosesFor) return undefined;
    chosenFor.current = choosesFor;
    if (choosesFor == null) return undefined;
    onOpened(viewOf('tray'));
    const wait = setTimeout(() => bring('tray'), PICK_SETTLES_MS);

    return () => clearTimeout(wait);
  }, [choosesFor, bring, onOpened, viewOf]);

  const moves = party?.lead.seat != null;
  useEffect(() => {
    if (!moves) return undefined;
    const wait = setTimeout(() => toTables('ifBelow'), PICK_SETTLES_MS);

    return () => clearTimeout(wait);
  }, [moves, toTables]);

  const latest = useRef({ rows: list.rows, bringsTable });
  useEffect(() => {
    latest.current = { rows: list.rows, bringsTable };
  }, [list.rows, bringsTable]);
  const chairChosen = chair != null;
  const pick = useCallback(
    (guestId: string | null) => {
      putKeysAway();
      act({ act: 'pick', guestId });
      if (guestId != null && !chairChosen)
        setTimeout(() => latest.current.bringsTable(guestId, latest.current.rows), PICK_SETTLES_MS);
    },
    [act, chairChosen],
  );
  const opens = useCallback(
    (key: string, one: Act) => {
      onOpened(viewOf(key));
      putKeysAway();
      act(one);
    },
    [act, onOpened, viewOf],
  );
  const showSeat = useCallback(
    (guestId: string) => opens(`show.${guestId}`, { act: 'showSeat', guestId }),
    [opens],
  );
  const openSeats = useCallback(
    (placeId: string) => opens(`seats.${placeId}`, { act: 'seats', placeId }),
    [opens],
  );
  const seatHere = useCallback((placeId: string) => act({ act: 'seatHere', placeId }), [act]);
  const seatJust = useCallback((placeId: string) => act({ act: 'seatJust', placeId }), [act]);

  const render = ({ item }: { item: Item }) => {
    switch (item.kind) {
      case 'result':
        return (
          <ResultHeading
            words={story(t, item.side === 'seated' ? 'seatedGroup' : 'notSeatedGroup', {
              count: item.count,
            })}
            alone={item.count === 0}
            last={item.last}
          />
        );
      case 'found':
        return (
          <FoundRow
            ref={hold(`show.${item.guest.id}`)}
            plan={plan}
            guest={item.guest}
            ends={item.ends}
            onShow={showSeat}
          />
        );
      case 'party': {
        const mine = item.party.lead.id === picked;

        return (
          <PartyRow
            ref={hold(`party.${item.party.lead.id}`)}
            party={item.party}
            picked={mine}
            cues={mine ? cues : NO_CUES}
            needsRef={hold('needs')}
            last={item.last}
            still={still}
            onPick={pick}
          />
        );
      }
      case 'nobody':
        return <Nobody />;
      case 'everyone':
        return <EveryoneSeated counts={counts} last={item.last} />;
      case 'tabs':
        return (
          <View ref={hold('tabs')} collapsable={false} style={styles.tabs}>
            <Segments
              items={TABS.map(([key, word]) => [
                key,
                tied(t('seating.listTab', { word: t(word), n: tabRows(list.rows, key).length })),
              ])}
              chosen={tab}
              onChoose={(next) => act({ act: 'tab', tab: next })}
              testID="demo.seatingRoom.tab"
            />
          </View>
        );
      case 'place':
        return (
          <PlaceRow
            plan={plan}
            row={item.row}
            held={list.held.get(item.row.id) ?? 0}
            picked={pickedNow}
            first={item.first}
            last={item.last}
            busy={sending != null || !online}
            onSeats={openSeats}
            onSeatHere={seatHere}
            onSeatJust={seatJust}
            hold={hold}
          />
        );
      case 'tabEmpty':
        return (
          <TabEmpty
            words={t(tab === 'full' ? 'seating.nothingFull' : 'seating.everyFull')}
            last={item.last}
          />
        );
      case 'add':
        return (
          <AddTableRow
            ref={hold('add')}
            off={!online}
            onPress={() => opens('add', { act: 'openAdd' })}
          />
        );
      case 'noTables':
        return (
          <View style={styles.afterTray}>
            <NoTables
              ref={hold('add')}
              onAdd={may.manageSeating ? () => opens('add', { act: 'openAdd' }) : null}
              onFirst={onFirst}
            />
          </View>
        );
    }
  };
  const opensDeep = start.opensAt !== 'top';

  return (
    <View ref={frame} collapsable={false} style={shared.fill} onLayout={onRoom}>
      <ScreenScroll.Provider value={body.screenScroll}>
        <FlatList
          removeClippedSubviews={false}
          renderScrollComponent={(props) => <HeldScroll {...props} held={scroll} />}
          data={list.items}
          keyExtractor={keyOf}
          renderItem={(row) => <View onLayout={onRow(keyOf(row.item))}>{render(row)}</View>}
          initialNumToRender={opensDeep ? list.tabsAt + ROWS_FIRST : ROWS_FIRST}
          maxToRenderPerBatch={ROWS_FIRST}
          windowSize={11}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          scrollEventThrottle={16}
          onContentSizeChange={() => {
            body.laidOut();
            looks();
          }}
          onLayout={() => {
            body.laidOut();
            body.resized();
            looks();
          }}
          {...body.handlers}
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={() => {
                setPulling(true);
                setTimeout(() => {
                  setPulling(false);
                  act({ act: 'online', online: true });
                }, PULLS_MS);
              }}
              tintColor={tokens.colorAccent}
            />
          }
          contentContainerStyle={{
            paddingHorizontal: tokens.spaceXxl,
            paddingBottom: stays ? EDGE_FADE + tokens.spaceSm : overTabs + tokens.spaceXxl + room,
          }}
          ListHeaderComponent={
            <>
              <BandFirst band={band} above={0} side={tokens.spaceXxl} />
              <View style={styles.header}>
                <View style={styles.heading}>
                  <Title titleRef={titleRef} named={!named} onNamed={onNamed} />
                  <Summary plan={plan} counts={counts} views={views} />
                </View>
                <RoomPicture plan={plan} fits={lit} sizes={sizes} />
                <View ref={hold('tray')} collapsable={false} onLayout={onRow(FOLDED)}>
                  {floor.tray ? (
                    <TrayHead
                      tray={list.tray}
                      search={filter.search}
                      unsure={filter.unsure}
                      onFold={() => act({ act: 'tray', open: false })}
                      onSearch={(search) => act({ act: 'filter', filter: { search } })}
                      onUnsure={(unsure) => act({ act: 'filter', filter: { unsure } })}
                      onGroups={(groups) => act({ act: 'filter', filter: { groups } })}
                      onSearching={() => {
                        letGo();
                        bring('search');
                      }}
                      searchRef={hold('search')}
                    />
                  ) : (
                    <FoldedTray tray={list.tray} onOpen={() => act({ act: 'tray', open: true })} />
                  )}
                </View>
              </View>
            </>
          }
          testID="demo.seatingRoom.page"
        />
      </ScreenScroll.Provider>
      {stays ? <View style={styles.edge} pointerEvents="none" /> : <FootFade />}
    </View>
  );
}

/** The list puts its own ref on the scroll it draws, and the keyboard's rules need that same view. */
function HeldScroll({
  held,
  ref,
  ...props
}: ScrollViewProps & {
  held: RefObject<ScrollViewInstance | null>;
  ref?: Ref<ScrollViewInstance>;
}) {
  return <ScrollView {...props} ref={bothRefs(held, ref)} />;
}

const PICK_SETTLES_MS = 350;
const NO_CUES: readonly never[] = [];

const styles = StyleSheet.create({
  page: { gap: PAGE_GAP, paddingTop: PAGE_TOP, paddingHorizontal: tokens.spaceXxl },
  header: { gap: 12, paddingTop: 4 },
  heading: { gap: 4 },
  tabs: { paddingVertical: TABS_SPACE },
  afterTray: { paddingTop: 12 },
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: EDGE_FADE,
    backgroundImage: LOOK.foot,
  },
  footFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: FOOT_FADE,
    backgroundImage: BOARD.footFade,
  },
});

import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type WaitingParty, partyTitle, pickedParty, seatingName } from '@soirely/domain';
import { type Ref, memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import { useArrival } from '../layerHooks.ts';
import { PillWords, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { useKeysAtFoot } from '../writeToGuests/WriteLayer.tsx';
import type { Pad, Step } from './seatingPad.ts';
import { hidden } from './SeatingPadDrawing.tsx';
import { type Item, trayItems } from './seatingRoomItems.ts';
import {
  INK2,
  MARKED,
  Rule,
  SearchField,
  SwitchLine,
  TickDisc,
  shared,
} from './SeatingRoomParts.tsx';
import { resultWords } from './SeatingRoomPhone.tsx';
import { type AccessCue, accessCues, countsOf, trayOf } from './seatingRoomRules.ts';
import { GROUP_ORDER } from './seatingRoomSample.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { GroupChip, Needs } from './SeatingRoomTray.tsx';
import { chairPlace, foundSaid, sectionOf, story, tied } from './seatingRoomWords.ts';
import { type GuestDrag, useGrip, useHeldRow } from './useGuestDrag.ts';

const NO_CUES: readonly never[] = [];
const NAMES_AT = 64;

interface GuestsProps {
  pad: Pad;
  plan: SeatingPlan;
  act: (step: Step) => void;
  drag: GuestDrag;
  /** On its way over the room, so not in the list as well. */
  carriedId: string | null;
  opensAtEnd: boolean;
  style: StyleProp<ViewStyle>;
}

/** Everyone without a seat, beside the room they go into. */
export function SeatingPadGuests({
  pad,
  plan,
  act,
  drag,
  carriedId,
  opensAtEnd,
  style,
}: GuestsProps) {
  const { t } = useSpeech();
  const { floor } = pad;
  const { filter, may, online, needs, picked } = floor;
  const heading = useArrival(false);
  const list = useRef<FlatList<Item>>(null);
  const keys = useKeysAtFoot(EDGE);
  /** The keyboard leaves room for few results, so the switch over them scrolls away with them. */
  const typing = keys > 0;
  const tray = useMemo(() => trayOf(plan, filter, GROUP_ORDER), [plan, filter]);
  const items = useMemo(() => trayItems(plan, floor, tray), [plan, floor, tray]);
  const party = useMemo(() => pickedParty(plan, picked), [plan, picked]);
  const cues = useMemo(
    () => (party == null ? NO_CUES : accessCues(party, needs, may)),
    [party, needs, may],
  );
  const finding = filter.search.trim() !== '';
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

  useEffect(() => {
    if (!opensAtEnd) return undefined;
    const wait = setTimeout(() => list.current?.scrollToEnd({ animated: false }), LAID_OUT_MS);

    return () => clearTimeout(wait);
  }, [opensAtEnd]);

  const render = ({ item, index }: { item: Item; index: number }) => {
    switch (item.kind) {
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
        return <FoundRow plan={plan} guest={item.guest} ends={item.ends} onShow={onShow} />;
      case 'party': {
        const { lead } = item.party;
        const mine = lead.id === picked;

        return (
          <GuestRow
            party={item.party}
            picked={mine}
            cues={mine ? cues : NO_CUES}
            ruled={index > 0 && items[index - 1]?.kind === 'party'}
            still={still}
            away={lead.id === carriedId}
            drag={drag}
            onPick={onPick}
          />
        );
      }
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

  const undecided = (
    <>
      <SwitchLine
        label={t('seating.showUnsure')}
        on={filter.unsure}
        onChange={(unsure) => act({ act: 'filter', filter: { unsure } })}
        testID="demo.seatingPad.unsure"
      />
      {filter.unsure && (
        <Words size={13} line={1.3} ink={INK2} figures accessible style={styles.more}>
          {t('seating.moreUnsure', { count: tray.undecided })}
        </Words>
      )}
      <Rule />
    </>
  );

  return (
    <View
      style={[styles.panel, style]}
      accessibilityLabel={title}
      onAccessibilityEscape={() => act({ act: 'tray', open: false })}
      testID="demo.seatingPad.guests"
    >
      <View style={styles.head}>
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
        <Pressable
          onPress={() => act({ act: 'tray', open: false })}
          style={({ pressed }) => [styles.close, pressed && shared.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('seating.close')}
          testID="demo.seatingPad.guests.close"
        >
          <Glyph name="x" size={20} ink={tokens.colorInk} weight={2.2} />
        </Pressable>
      </View>
      <View style={styles.search}>
        <SearchField
          value={filter.search}
          onChange={(search) => act({ act: 'filter', filter: { search } })}
          onFocus={() => undefined}
        />
      </View>
      {!finding && tray.groups.length > 0 && (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chips}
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
      {!typing && undecided}
      <FlatList
        ref={list}
        data={items}
        {...(typing && { ListHeaderComponent: undecided })}
        keyExtractor={(item) => `${item.kind}.${item.key}`}
        renderItem={render}
        initialNumToRender={ROWS_FIRST}
        windowSize={9}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: FOOT + keys }}
        testID="demo.seatingPad.guests.list"
      />
    </View>
  );
}

function ResultHeading({ words, alone }: { words: string; alone: boolean }) {
  return (
    <>
      <Words
        size={13}
        line={1.2}
        weight="semibold"
        ink={INK2}
        figures
        accessible
        accessibilityRole="header"
        style={[styles.result, alone && styles.resultAlone]}
      >
        {tied(words)}
      </Words>
      {alone && <Rule />}
    </>
  );
}

function Everyone({ plan }: { plan: SeatingPlan }) {
  const { t } = useSpeech();
  const counts = countsOf(plan);
  const line = [
    story(t, 'seatsTaken', { count: counts.taken }),
    story(t, 'seatsHeld', { count: counts.held }),
    t('seating.summaryFree', { count: counts.free }),
  ].join(' · ');
  const side = useMarkSize(56);
  const mark = useMarkSize(26);

  return (
    <View style={styles.everyone} testID="demo.seatingPad.everyone">
      <View style={[styles.disc, { width: side, height: side, borderRadius: side / 2 }]}>
        <Glyph name="tick" size={mark} ink={tokens.colorAccent} weight={2.6} />
      </View>
      <Words size={17} weight="semibold" accessible style={shared.centred}>
        {t('seating.everyoneSeated')}
      </Words>
      <Words size={14} line={1.4} ink={INK2} figures accessible style={shared.centred}>
        {tied(line)}
      </Words>
    </View>
  );
}

interface GuestRowProps {
  party: WaitingParty;
  picked: boolean;
  cues: readonly AccessCue[];
  /** A line over it, from the name on, where another guest stands above. */
  ruled: boolean;
  still: boolean;
  away: boolean;
  drag: GuestDrag;
  onPick: (guestId: string | null) => void;
}

const GuestRow = memo(function GuestRow({
  party,
  picked,
  cues,
  ruled,
  still,
  away,
  drag,
  onPick,
}: GuestRowProps) {
  const { t } = useSpeech();
  const { lead } = party;
  const title = partyTitle(t, party);
  const reply =
    lead.reply === 'coming'
      ? null
      : t(lead.reply === 'maybe' ? 'seating.notSureYet' : 'seating.noReply');
  const line = [lead.groupName ?? t('seating.noGroup'), reply]
    .filter((part) => part != null)
    .join(' · ');
  const held = useHeldRow(drag, lead.id, !still);
  const gripped = useGrip(drag, lead.id, !still);

  return (
    // Kept a view of its own: made one while a finger carries the guest, it takes the row from under that finger.
    <View collapsable={false} style={away && styles.away}>
      {ruled && <Rule inset={NAMES_AT} />}
      <View style={picked && MARKED}>
        <GestureDetector gesture={held}>
          <View collapsable={false} style={styles.line}>
            <Pressable
              onPress={() => onPick(picked ? null : lead.id)}
              disabled={still}
              style={({ pressed }) => [styles.person, pressed && shared.pressed]}
              accessibilityRole={still ? undefined : 'button'}
              accessibilityLabel={`${title}, ${line}`}
              accessibilityState={still ? {} : { selected: picked }}
              testID={`demo.seatingPad.guest.${lead.id}`}
            >
              <Avatar name={seatingName(t, lead)} />
              <View style={styles.names}>
                <Words size={17} line={1.3}>
                  {tied(title)}
                </Words>
                <Words size={13} line={1.3} ink={INK2}>
                  {tied(line)}
                </Words>
              </View>
              {picked && <TickDisc />}
              {!picked && !still && <View style={styles.gripRoom} />}
            </Pressable>
            {!picked && !still && (
              <GestureDetector gesture={gripped}>
                <View style={styles.grip} collapsable={false} {...hidden}>
                  {[0, 1, 2].map((line) => (
                    <View key={line} style={styles.gripLine} />
                  ))}
                </View>
              </GestureDetector>
            )}
          </View>
        </GestureDetector>
        {cues.length > 0 && <Needs cues={cues} />}
      </View>
    </View>
  );
});

const FoundRow = memo(function FoundRow({
  plan,
  guest,
  ends,
  onShow,
  ref,
}: {
  plan: SeatingPlan;
  guest: SeatingGuest;
  ends: boolean;
  onShow: (guestId: string) => void;
  ref?: Ref<ViewInstance>;
}) {
  const { t } = useSpeech();
  const { seat } = guest;
  const name = seatingName(t, guest);
  if (seat == null) return null;

  return (
    <>
      <View style={styles.found}>
        <View
          style={styles.foundWho}
          accessible
          accessibilityLabel={foundSaid(t, plan, name, seat)}
        >
          <Avatar name={name} />
          <View style={styles.names}>
            <Words size={17} line={1.3}>
              {name}
            </Words>
            <Words size={13} line={1.3} ink={INK2} figures>
              {`${chairPlace(t, plan, seat)} · ${sectionOf(t, plan, seat.id)}`}
            </Words>
          </View>
        </View>
        <Pressable
          ref={ref}
          onPress={() => onShow(guest.id)}
          style={({ pressed }) => [styles.show, pressed && shared.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${story(t, 'showSeat')}, ${name}`}
          testID={`demo.seatingPad.show.${guest.id}`}
        >
          <KitMark name="pin" size={18} ink={tokens.colorAccent} weight={2.2} />
          <PillWords size={14} line={1.25} weight="semibold" ink={tokens.colorAccent}>
            {story(t, 'showSeat')}
          </PillWords>
        </Pressable>
      </View>
      <Rule inset={ends ? 0 : NAMES_AT} />
    </>
  );
});

const CHIP_TALL = 48;
const [CHIP_RIGHT, CHIP_UP] = [14, 56];

/** Over the finger that carries it, clear of the chair under that finger. */
export function CarriedGuest({
  plan,
  guestId,
  drag,
  across,
}: {
  plan: SeatingPlan;
  guestId: string;
  drag: GuestDrag;
  across: number;
}) {
  const { t } = useSpeech();
  const { at } = drag;
  const wide = useSharedValue(0);
  const party = pickedParty(plan, guestId);
  const moves = useAnimatedStyle(() => {
    const { x, y } = at.get();
    const left = Math.max(0, Math.min(x + CHIP_RIGHT, across - wide.get() - EDGE));

    return {
      transform: [{ translateX: left }, { translateY: y - CHIP_UP }, { rotate: '-3deg' }],
    };
  });
  if (party == null) return null;

  return (
    <Animated.View
      style={[styles.carried, moves]}
      onLayout={({ nativeEvent }) => wide.set(nativeEvent.layout.width)}
      pointerEvents="none"
      {...hidden}
      testID="demo.seatingPad.carried"
    >
      <Avatar name={seatingName(t, party.lead)} />
      <Words size={15} line={1.25} weight="semibold" maxFontSizeMultiplier={1.4}>
        {partyTitle(t, party)}
      </Words>
    </Animated.View>
  );
}

const EDGE = 12;
const FOOT = 12;
const ROWS_FIRST = 14;
const LAID_OUT_MS = 120;

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  head: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 8,
  },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: { paddingHorizontal: 16, paddingBottom: 8 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  more: { paddingHorizontal: 16, paddingBottom: 12 },
  result: { paddingTop: 12, paddingBottom: 2, paddingHorizontal: 16 },
  resultAlone: { paddingBottom: 12 },
  nobody: { paddingVertical: 28, paddingHorizontal: 24, textAlign: 'center' },
  everyone: { alignItems: 'center', gap: 8, paddingVertical: 20, paddingHorizontal: 24 },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    backgroundColor: tokens.colorAccentTint,
  },
  away: { height: 0, overflow: 'hidden', opacity: 0 },
  line: { flexDirection: 'row' },
  person: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
    paddingHorizontal: 16,
  },
  names: { flex: 1, minWidth: 0, gap: 1 },
  gripRoom: { width: 20 },
  grip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  gripLine: { width: 16, height: 2, borderRadius: 1, backgroundColor: tokens.colorInkTertiary },
  found: { gap: 10, paddingTop: 10, paddingBottom: 14, paddingHorizontal: 16 },
  foundWho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  show: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 48,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
  carried: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: CHIP_TALL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 6,
    paddingRight: 16,
    borderWidth: 1.5,
    borderColor: tokens.colorAccent,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
});

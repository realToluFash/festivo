import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type WaitingParty, partyTitle, seatingName } from '@soirely/domain';
import { type Ref, type RefObject, memo } from 'react';
import {
  ScrollView,
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import {
  AtFirstLine,
  Mark,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { NobodyFound, type NobodyProps } from './SeatingRoomNobody.tsx';
import {
  INK2,
  Rule,
  SearchField,
  Slice,
  SwitchLine,
  TickDisc,
  shared,
} from './SeatingRoomParts.tsx';
import { seatNow } from './seatingRoomCurrent.ts';
import type { AccessCue, PlanCounts, Tray } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { NEED_WORDS, story, tied } from './seatingRoomWords.ts';

const FIRST = 3;

export function FoldedTray({ tray, onOpen }: { tray: Tray; onOpen: () => void }) {
  const { t } = useSpeech();
  const line =
    tray.coming === 0
      ? t('seating.everyoneSeated')
      : tray.waiting
          .slice(0, FIRST)
          .map((party) => tied(partyTitle(t, party)))
          .join(', ');
  const chevron = useMarkSize(18);
  const stacked = useStacked();

  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [
        shared.card,
        styles.folded,
        stacked && styles.foldedStacked,
        pressed && shared.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${t('seating.withoutSeat')}, ${t('seating.trayCount', { n: tray.coming })}. ${line}`}
      accessibilityState={{ expanded: false }}
      testID="demo.seatingRoom.tray"
    >
      <View style={styles.badge}>
        <PillWords size={15} line={1.2} weight="bold" ink={tokens.colorAccent} figures>
          {t('seating.trayCount', { n: tray.coming })}
        </PillWords>
      </View>
      <View style={styles.names}>
        <Words size={17} weight="semibold">
          {t('seating.withoutSeat')}
        </Words>
        <Words size={13} line={1.35} ink={INK2}>
          {line}
        </Words>
      </View>
      <Glyph name="down" size={chevron} ink={INK2} weight={2.2} />
    </Pressable>
  );
}

export interface TrayHeadProps {
  tray: Tray;
  search: string;
  unsure: boolean;
  onFold: () => void;
  onSearch: (typed: string) => void;
  /** The keyboard is coming up, over whatever stands low on the page. */
  onSearching: () => void;
  searchRef: Ref<ViewInstance>;
  fieldRef: RefObject<TextInputInstance | null>;
  /** The search opens with the keyboard up. */
  searches: boolean;
  onUnsure: (on: boolean) => void;
  unsureRef: Ref<ViewInstance>;
  /** Some of the switch's row is under the bar, so it takes no press. */
  unsureIsCut: () => boolean;
  onGroups: (groups: string[]) => void;
}

export function TrayHead({
  tray,
  search,
  unsure,
  onFold,
  onSearch,
  onSearching,
  searchRef,
  fieldRef,
  searches,
  onUnsure,
  unsureRef,
  unsureIsCut,
  onGroups,
}: TrayHeadProps) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const chevron = useMarkSize(18);
  const finding = search.trim() !== '';
  const title = finding ? story(t, 'findGuest') : t('seating.withoutSeat');
  const total = t('seating.trayCount', { n: tray.coming });

  return (
    <Slice first>
      <Pressable
        onPress={onFold}
        style={({ pressed }) => [
          styles.head,
          stacked && styles.headStacked,
          pressed && shared.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={finding ? title : `${title}, ${total}`}
        accessibilityState={{ expanded: true }}
        testID="demo.seatingRoom.tray"
      >
        <Words size={20} line={1.25} weight="bold" tracking={-0.01} style={shared.grow}>
          {title}
          {!finding && (
            <Words size={17} ink={INK2} figures>
              {tied(` · ${total}`)}
            </Words>
          )}
        </Words>
        <Glyph name="up" size={chevron} ink={INK2} weight={2.2} />
      </Pressable>
      <View ref={unsureRef} collapsable={false} onStartShouldSetResponderCapture={unsureIsCut}>
        <SwitchLine
          label={t('seating.showUnsure')}
          on={unsure}
          onChange={onUnsure}
          testID="demo.seatingRoom.unsure"
        />
      </View>
      {unsure && (
        <Words size={13} ink={INK2} figures accessible style={styles.more}>
          {t('seating.moreUnsure', { count: tray.undecided })}
        </Words>
      )}
      <View ref={searchRef} style={styles.search} collapsable={false}>
        <SearchField
          value={search}
          opens={searches}
          {...{ fieldRef }}
          onChange={onSearch}
          onFocus={onSearching}
        />
      </View>
      {!finding && tray.groups.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}
        >
          <GroupChip
            words={t('seating.groupCount', { group: t('seating.listAll'), n: tray.listed })}
            on={tray.chosen.length === 0}
            onPress={() => onGroups([])}
            testID="demo.seatingRoom.group.all"
          />
          {tray.groups.map(({ group, people }, index) => {
            const key = group ?? '';
            const on = tray.chosen.includes(key);

            return (
              <GroupChip
                key={key}
                words={t('seating.groupCount', { group: group ?? t('seating.noGroup'), n: people })}
                on={on}
                onPress={() =>
                  onGroups(on ? tray.chosen.filter((one) => one !== key) : [...tray.chosen, key])
                }
                testID={`demo.seatingRoom.group.${index}`}
              />
            );
          })}
        </ScrollView>
      )}
      <Rule />
    </Slice>
  );
}

export function GroupChip({
  words,
  on,
  onPress,
  testID,
}: {
  words: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && shared.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      accessibilityState={{ selected: on }}
      testID={testID}
    >
      <PillWords
        size={14}
        line={1.25}
        weight="semibold"
        ink={on ? tokens.colorAccent : tokens.colorInk}
        figures
      >
        {words}
      </PillWords>
    </Pressable>
  );
}

export function ResultHeading({
  words,
  alone,
  last,
  ref,
}: {
  words: string;
  alone: boolean;
  last: boolean;
  ref?: Ref<TextHandle> | undefined;
}) {
  return (
    <Slice last={last}>
      <Words
        ref={ref}
        size={13}
        line={1.25}
        weight="semibold"
        ink={INK2}
        figures
        accessible
        accessibilityRole="header"
        style={[styles.result, alone && styles.resultAlone]}
      >
        {tied(words)}
      </Words>
      {alone && !last && <Rule />}
    </Slice>
  );
}

export function Nobody(props: NobodyProps) {
  return (
    <Slice last>
      <NobodyFound {...props} />
    </Slice>
  );
}

export function EveryoneSeated({ counts, last }: { counts: PlanCounts; last: boolean }) {
  const { t } = useSpeech();
  const line = [
    story(t, 'seatsTaken', { count: counts.taken }),
    story(t, 'seatsHeld', { count: counts.held }),
    t('seating.summaryFree', { count: counts.free }),
  ].join(' · ');
  const side = useMarkSize(32);
  const mark = useMarkSize(16);

  return (
    <Slice last={last}>
      <View style={styles.done} testID="demo.seatingRoom.everyone">
        <View style={[styles.doneDisc, { width: side, height: side, borderRadius: side / 2 }]}>
          <Glyph name="tick" size={mark} ink={tokens.colorAccent} weight={2.8} />
        </View>
        <View style={styles.doneWords}>
          <Words size={17} weight="semibold" accessible>
            {t('seating.everyoneSeated')}
          </Words>
          <Words size={13} line={1.35} ink={INK2} figures accessible>
            {tied(line)}
          </Words>
        </View>
      </View>
      {!last && <Rule />}
    </Slice>
  );
}

/** What a row of Here now says of one person: Check-in's own name for them, and when they came. */
export interface HereWords {
  title: string;
  line: string;
}

interface PartyRowProps {
  party: WaitingParty;
  here?: HereWords;
  picked: boolean;
  cues: readonly AccessCue[];
  needsRef: Ref<ViewInstance>;
  last: boolean;
  /** Not there to press: offline, or for somebody who may only look. */
  still: boolean;
  onPick: (guestId: string | null) => void;
  ref?: Ref<ViewInstance>;
}

export const PartyRow = memo(function PartyRow({
  party,
  here,
  picked,
  cues,
  needsRef,
  last,
  still,
  onPick,
  ref,
}: PartyRowProps) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const { lead } = party;
  const title = here?.title ?? partyTitle(t, party);
  const reply =
    lead.reply === 'coming'
      ? null
      : t(lead.reply === 'maybe' ? 'seating.notSureYet' : 'seating.noReply');
  const line =
    here?.line ??
    [lead.groupName ?? t('seating.noGroup'), reply].filter((part) => part != null).join(' · ');
  const name = seatingName(t, lead);

  return (
    <Slice ref={ref} last={last} marked={picked}>
      <Pressable
        onPress={() => onPick(picked ? null : lead.id)}
        disabled={still}
        style={({ pressed }) => [styles.person, pressed && shared.pressed]}
        accessibilityRole={still ? undefined : 'button'}
        accessibilityLabel={`${title}, ${line}`}
        accessibilityState={still ? {} : { selected: picked }}
        testID={`demo.seatingRoom.${here == null ? 'party' : 'here'}.${lead.id}`}
      >
        {!stacked && <Avatar name={name} />}
        <View style={styles.names}>
          <Words size={17}>{tied(title)}</Words>
          <Words size={13} ink={INK2} figures>
            {tied(line)}
          </Words>
        </View>
        {picked && <TickDisc />}
      </Pressable>
      {picked && cues.length > 0 && <Needs ref={needsRef} cues={cues} />}
      {!last && <Rule inset={picked ? 0 : stacked ? 15 : 64} />}
    </Slice>
  );
});

export function Needs({ cues, ref }: { cues: readonly AccessCue[]; ref?: Ref<ViewInstance> }) {
  const { t } = useSpeech();

  return (
    <View ref={ref} collapsable={false} style={styles.needs} testID="demo.seatingRoom.needs">
      <Words size={13} weight="semibold" ink={INK2} accessible>
        {t('seating.needsOf')}
      </Words>
      {cues.map((cue) => (
        <PersonsNeeds key={cue.guest.id} cue={cue} size={13} />
      ))}
    </View>
  );
}

/** What one person needs, under their name. */
export function PersonsNeeds({
  cue,
  size,
  style,
}: {
  cue: AccessCue;
  size: 13 | 15;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useSpeech();
  const mark = useMarkSize(size + 1);
  const name = seatingName(t, cue.guest);
  const words = cue.needs.map((need) => t(NEED_WORDS[need]));

  return (
    <View style={style} accessible accessibilityLabel={`${name}, ${words.join(', ')}`}>
      <Words size={size} weight="semibold">
        {name}
      </Words>
      {words.map((need) => (
        <View key={need} style={styles.need}>
          <AtFirstLine on words={size} mark={mark}>
            <Mark name="flag" size={mark} ink={INK2} weight={2.2} />
          </AtFirstLine>
          <Words size={size} style={shared.shrink}>
            {need}
          </Words>
        </View>
      ))}
    </View>
  );
}

const FOUND_LEAST = 152;

interface WhereProps {
  plan: SeatingPlan;
  guest: SeatingGuest;
  onShow: (guestId: string) => void;
  ref?: Ref<ViewInstance> | undefined;
}

/** Somebody, where they sit, and the way to their chair. */
export function WhereTheySit({ plan, guest, onShow, ref }: WhereProps) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const scale = useTextScale();
  const { name, place, section, said, seated } = seatNow(t, plan, guest);

  return (
    <View
      ref={useWholeRow()}
      collapsable={false}
      style={[styles.found, stacked && styles.foundStacked]}
    >
      <View
        style={[
          styles.foundWho,
          stacked ? styles.foundWhoStacked : { minWidth: FOUND_LEAST * scale },
        ]}
        accessible
        accessibilityLabel={said}
      >
        {!stacked && <Avatar name={name} />}
        <View style={styles.names}>
          <Words size={17}>{name}</Words>
          <Words size={13} ink={INK2} figures>
            {place}
          </Words>
          {section != null && (
            <Words size={13} ink={INK2}>
              {section}
            </Words>
          )}
        </View>
      </View>
      {seated && (
        <Pressable
          ref={ref}
          onPress={() => onShow(guest.id)}
          style={({ pressed }) => [
            styles.show,
            stacked && styles.showStacked,
            pressed && shared.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={story(t, 'showSeatOf', { name })}
          testID={`demo.seatingRoom.show.${guest.id}`}
        >
          <KitMark name="pin" size={18} ink={tokens.colorAccent} weight={2.2} />
          <PillWords size={14} line={1.25} weight="semibold" ink={tokens.colorAccent}>
            {story(t, 'showSeat')}
          </PillWords>
        </Pressable>
      )}
    </View>
  );
}

export const FoundRow = memo(function FoundRow({
  ends,
  ...where
}: WhereProps & {
  /** The last of the seated: the line under it crosses the whole card. */
  ends: boolean;
}) {
  const stacked = useStacked();

  return (
    <Slice>
      <WhereTheySit {...where} />
      <Rule inset={ends ? 0 : stacked ? 15 : 64} />
    </Slice>
  );
});

const styles = StyleSheet.create({
  folded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  foldedStacked: { alignItems: 'flex-start' },
  badge: {
    minWidth: 32,
    minHeight: 32,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 9,
    borderRadius: 16,
    backgroundColor: tokens.colorAccentTint,
  },
  names: { flex: 1, minWidth: 0, gap: 1 },
  head: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 14,
  },
  headStacked: { paddingVertical: 8 },
  more: { paddingHorizontal: 16, paddingBottom: 10 },
  search: { paddingHorizontal: 16, paddingBottom: 8 },
  chips: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: BOARD.colorLine,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: BOARD.colorNextBorder, backgroundColor: tokens.colorAccentTint },
  result: { paddingTop: 12, paddingBottom: 2, paddingHorizontal: 16 },
  resultAlone: { paddingBottom: 12 },
  done: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  doneDisc: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  doneWords: { flex: 1, minWidth: 0, gap: 3 },
  person: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
    paddingHorizontal: 15,
  },
  needs: { gap: 8, paddingTop: 2, paddingBottom: 12, paddingHorizontal: 15 },
  need: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingTop: 1 },
  found: {
    minHeight: 64,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: 12,
    rowGap: 8,
    paddingVertical: 8,
    paddingLeft: 15,
    paddingRight: 11,
  },
  foundStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  foundWho: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  foundWhoStacked: { flex: 0 },
  showStacked: { alignSelf: 'stretch', justifyContent: 'center' },
  show: {
    minHeight: 44,
    flexShrink: 0,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LOOK.hair,
    backgroundColor: tokens.colorAccentTint,
  },
});

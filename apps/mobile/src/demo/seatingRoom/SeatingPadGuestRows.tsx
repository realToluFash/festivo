import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type WaitingParty, partyTitle, seatingName } from '@soirely/domain';
import { type Ref, memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { Glyph } from '../../components/Glyph.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import { PillWords, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { hidden } from './SeatingPadDrawing.tsx';
import { PadFacts, PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { INK2, MARKED, Rule, TickDisc, shared } from './SeatingRoomParts.tsx';
import { seatNow } from './seatingRoomCurrent.ts';
import { type AccessCue, countsOf } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { type HereWords, Needs } from './SeatingRoomTray.tsx';
import { story, tied } from './seatingRoomWords.ts';
import { type GuestDrag, useGrip, useHeldRow } from './useGuestDrag.ts';

const NAMES_AT = 64;
/** Larger text takes the avatar's room for the name, as on the phone. */
const FROM_EDGE = 16;
const EDGE = 12;

export function ResultHeading({
  words,
  alone,
  ref,
}: {
  words: string;
  alone: boolean;
  ref?: Ref<TextHandle> | undefined;
}) {
  return (
    <>
      <Words
        ref={ref}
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

export function Everyone({ plan }: { plan: SeatingPlan }) {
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
      <PadFacts size={14} line={1.4} ink={INK2} figures accessible centred>
        {line}
      </PadFacts>
    </View>
  );
}

const [GRIP_ROOM, TICK] = [20, 22];

interface GuestRowProps {
  party: WaitingParty;
  here?: HereWords;
  /** What a finger lifts, where the guest stands in more than one list. */
  dragId?: string;
  picked: boolean;
  cues: readonly AccessCue[];
  /** A line over it, from the name on, where another guest stands above. */
  ruled: boolean;
  still: boolean;
  away: boolean;
  drag: GuestDrag;
  onPick: (guestId: string | null) => void;
}

export const GuestRow = memo(function GuestRow({
  party,
  here,
  dragId = party.lead.id,
  picked,
  cues,
  ruled,
  still,
  away,
  drag,
  onPick,
}: GuestRowProps) {
  const { t } = useSpeech();
  const grown = usePadGrown();
  const tick = useMarkSize(TICK);
  const { lead } = party;
  const title = here?.title ?? partyTitle(t, party);
  const reply =
    lead.reply === 'coming'
      ? null
      : t(lead.reply === 'maybe' ? 'seating.notSureYet' : 'seating.noReply');
  const line =
    here?.line ??
    [lead.groupName ?? t('seating.noGroup'), reply].filter((part) => part != null).join(' · ');
  const held = useHeldRow(drag, dragId, !still);
  const gripped = useGrip(drag, dragId, !still);

  return (
    // Kept a view of its own: made one while a finger carries the guest, it takes the row from under that finger.
    <View collapsable={false} style={away && styles.away}>
      {ruled && <Rule inset={grown ? FROM_EDGE : NAMES_AT} />}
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
              testID={`demo.seatingPad.${here == null ? 'guest' : 'here'}.${lead.id}`}
            >
              {!grown && <Avatar name={seatingName(t, lead)} />}
              <View style={styles.names}>
                <PadWords size={17} line={1.3}>
                  {tied(title)}
                </PadWords>
                <PadFacts size={13} line={1.3} ink={INK2}>
                  {line}
                </PadFacts>
              </View>
              {picked && <TickDisc size={TICK} />}
              {!picked && !still && <View style={{ width: grown ? tick : GRIP_ROOM }} />}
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

interface WhereProps {
  plan: SeatingPlan;
  guest: SeatingGuest;
  /** Room for the seat and its section on lines of their own, with the way to them at the end. */
  wide: boolean;
  grown: boolean;
  onShow: (guestId: string) => void;
}

/** Somebody, where they sit, and the way to their chair. */
export function WhereTheySit({ plan, guest, wide, grown, onShow }: WhereProps) {
  const { t } = useSpeech();
  const { name, place, section, said, seated } = seatNow(t, plan, guest);
  const apart = wide || grown;

  return (
    <View style={[styles.found, wide && styles.foundWide]}>
      <View
        style={[styles.foundWho, wide && styles.foundWhoWide]}
        accessible
        accessibilityLabel={said}
      >
        {!grown && <Avatar name={name} />}
        <View style={styles.names}>
          <PadWords size={17} line={1.3}>
            {name}
          </PadWords>
          <PadWords size={13} line={1.3} ink={INK2} figures>
            {apart || section == null ? tied(place) : `${place} · ${section}`}
          </PadWords>
          {apart && section != null && (
            <PadWords size={13} line={1.3} ink={INK2}>
              {section}
            </PadWords>
          )}
        </View>
      </View>
      {seated && (
        <Pressable
          onPress={() => onShow(guest.id)}
          style={({ pressed }) => [
            styles.show,
            wide && styles.showWide,
            grown && styles.showGrown,
            pressed && shared.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={story(t, 'showSeatOf', { name })}
          testID={`demo.seatingPad.show.${guest.id}`}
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

export const FoundRow = memo(function FoundRow({ ends, ...where }: WhereProps & { ends: boolean }) {
  return (
    <>
      <WhereTheySit {...where} />
      <Rule inset={ends ? 0 : where.grown ? FROM_EDGE : NAMES_AT} />
    </>
  );
});

const CHIP_TALL = 48;
const [CHIP_RIGHT, CHIP_UP] = [14, 56];

/** Over the finger that carries it, clear of the chair under that finger. */
export function CarriedGuest({
  party,
  drag,
  across,
}: {
  party: WaitingParty;
  drag: GuestDrag;
  across: number;
}) {
  const { t } = useSpeech();
  const { at } = drag;
  const wide = useSharedValue(0);
  const moves = useAnimatedStyle(() => {
    const { x, y } = at.get();
    const left = Math.max(0, Math.min(x + CHIP_RIGHT, across - wide.get() - EDGE));

    return {
      transform: [{ translateX: left }, { translateY: y - CHIP_UP }, { rotate: '-3deg' }],
    };
  });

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

/** Over a guest's words and under them, the least of any row. */
export const GUEST_BLANK = 7;

const styles = StyleSheet.create({
  result: { paddingTop: 12, paddingBottom: 2, paddingHorizontal: 16 },
  resultAlone: { paddingBottom: 12 },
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
    paddingVertical: GUEST_BLANK,
    paddingHorizontal: 16,
  },
  names: { flex: 1, minWidth: 0, gap: 1 },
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
  foundWide: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
    paddingBottom: 8,
    paddingRight: 12,
  },
  foundWho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  foundWhoWide: { flex: 1, minWidth: 0 },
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
  showWide: { alignSelf: 'center', marginLeft: 0 },
  showGrown: { marginLeft: 0 },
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

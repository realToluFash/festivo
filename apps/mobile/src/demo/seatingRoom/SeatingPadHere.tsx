import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { useCallback, useMemo } from 'react';
import { ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { arrivedLine, hereName } from './hereNow.ts';
import type { Pad, Step } from './seatingPad.ts';
import { GuestRow } from './SeatingPadGuestRows.tsx';
import { PadPanel } from './SeatingPadPanel.tsx';
import { usePadGrown } from './SeatingPadWords.tsx';
import { pickedIn, pickedNeeds } from './seatingRoomFlow.ts';
import { HereHeading } from './SeatingRoomHere.tsx';
import { Rule } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import type { GuestDrag } from './useGuestDrag.ts';

const NO_CUES: readonly never[] = [];
const IN_HERE = 'here.';

/** The same guest can stand in both lists, so what a finger lifts says which it was lifted from. */
export const hereDrag = (guestId: string) => `${IN_HERE}${guestId}`;

export function draggedFrom(id: string): { guestId: string; here: boolean } {
  return id.startsWith(IN_HERE)
    ? { guestId: id.slice(IN_HERE.length), here: true }
    : { guestId: id, here: false };
}

interface HereProps {
  pad: Pad;
  plan: SeatingPlan;
  guests: readonly SeatingGuest[];
  act: (step: Step) => void;
  drag: GuestDrag;
  carriedId: string | null;
  upright: boolean;
}

/** Everyone let in without a seat, in two columns upright: down the first, then the second. */
export function HereGroup({ pad, plan, guests, act, drag, carriedId, upright }: HereProps) {
  const speech = useSpeech();
  const grown = usePadGrown();
  const { floor } = pad;
  const { picked, fromHere, may, online } = floor;
  const party = useMemo(() => (floor.fromHere ? pickedIn(floor) : null), [floor]);
  const marked = new Set(
    party == null ? [] : [party.lead, ...party.companions].map(({ id }) => id),
  );
  const cues = useMemo(() => pickedNeeds(floor), [floor]);
  const onPick = useCallback(
    (guestId: string | null) => {
      putKeysAway();
      act({ act: 'pick', guestId, here: true });
    },
    [act],
  );
  const half = upright && !grown ? Math.ceil(guests.length / 2) : guests.length;
  const columns = [guests.slice(0, half), guests.slice(half)].slice(0, upright && !grown ? 2 : 1);

  return (
    <View testID="demo.seatingPad.here">
      <View style={styles.head}>
        <HereHeading count={guests.length} size={20} />
      </View>
      <Rule />
      <View style={styles.columns}>
        {columns.map((column, side) => (
          <View key={side === 0 ? 'first' : 'second'} style={styles.column}>
            {column.map((guest, down) => (
              <GuestRow
                key={guest.id}
                party={{ lead: guest, companions: [] }}
                here={{ title: hereName(speech, plan, guest), line: arrivedLine(speech, guest) }}
                dragId={hereDrag(guest.id)}
                picked={marked.has(guest.id)}
                cues={fromHere && guest.id === picked ? cues : NO_CUES}
                ruled={down > 0}
                still={!may.manageSeating || !online}
                away={hereDrag(guest.id) === carriedId}
                drag={drag}
                onPick={onPick}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Here now by itself, in the guests' place, before Without a seat is opened. It has no way to close: it goes when nobody is in it. */
export function SeatingPadHere({
  style,
  tall,
  ...group
}: HereProps & { style: StyleProp<ViewStyle>; tall: number }) {
  return (
    <PadPanel
      upright={group.upright}
      tall={tall}
      head={null}
      style={style}
      onClose={null}
      testID="demo.seatingPad.hereAlone"
    >
      <ScrollView style={styles.fill} contentContainerStyle={styles.foot}>
        <HereGroup {...group} />
      </ScrollView>
    </PadPanel>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  foot: { paddingBottom: 12 },
  head: { minHeight: 56, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 16 },
  columns: { flexDirection: 'row' },
  column: { flex: 1, minWidth: 0 },
});

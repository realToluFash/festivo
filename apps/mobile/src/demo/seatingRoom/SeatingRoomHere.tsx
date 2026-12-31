import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import type { ComponentProps, Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useWholeRow } from '../pressedRow.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { arrivedLine, hereName } from './hereNow.ts';
import { Rule, Slice } from './SeatingRoomParts.tsx';
import type { AccessCue } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { PartyRow } from './SeatingRoomTray.tsx';
import { story, tied } from './seatingRoomWords.ts';

const NO_CUES: readonly never[] = [];

/** The heading with its count, as one pattern in every language. */
export function HereHeading({
  count,
  size,
}: {
  count: number;
  size: ComponentProps<typeof Words>['size'];
}) {
  const { t } = useSpeech();

  return (
    <Words
      size={size}
      line={1.25}
      weight="bold"
      tracking={-0.01}
      figures
      accessible
      accessibilityRole="header"
      testID="demo.seating.hereNow"
    >
      {tied(story(t, 'hereNow', { count }))}
    </Words>
  );
}

/** Everyone let in without a seat, over the ordinary list and never folded with it. */
export function HereNow({
  plan,
  guests,
  marked,
  picked,
  cues,
  still,
  hold,
  onPick,
}: {
  plan: SeatingPlan;
  guests: readonly SeatingGuest[];
  /** Everyone the pick would seat. */
  marked: ReadonlySet<string>;
  picked: string | null;
  cues: readonly AccessCue[];
  still: boolean;
  hold: (key: string) => Ref<ViewInstance>;
  onPick: (guestId: string | null) => void;
}) {
  const speech = useSpeech();

  return (
    <View collapsable={false} testID="demo.seatingRoom.here">
      <Slice first>
        <View ref={useWholeRow()} collapsable={false} style={styles.head}>
          <HereHeading count={guests.length} size={20} />
        </View>
        <Rule />
      </Slice>
      {guests.map((guest, index) => (
        <PartyRow
          key={guest.id}
          ref={hold(`here.${guest.id}`)}
          party={{ lead: guest, companions: [] }}
          here={{ title: hereName(speech, plan, guest), line: arrivedLine(speech, guest) }}
          picked={marked.has(guest.id)}
          cues={guest.id === picked ? cues : NO_CUES}
          needsRef={hold('needs')}
          last={index === guests.length - 1}
          still={still}
          onPick={onPick}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { minHeight: 52, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 16 },
});

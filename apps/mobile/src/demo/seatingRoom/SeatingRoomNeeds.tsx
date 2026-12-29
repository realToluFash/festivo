import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Act } from './seatingRoomFlow.ts';
import { Rule, shared } from './SeatingRoomParts.tsx';
import type { AccessCue } from './seatingRoomRules.ts';
import { Sheet } from './SeatingRoomSheet.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { PersonsNeeds } from './SeatingRoomTray.tsx';

const [SHORT, SHORT_FOR, PERSON, TALLEST] = [300, 2, 64, 700];

/** What everyone of the picked party needs, each under their name. */
export function PickedNeeds({
  cues,
  act,
}: {
  cues: readonly AccessCue[];
  act: (act: Act) => void;
}) {
  const { t } = useSpeech();
  const more = Math.max(0, cues.length - SHORT_FOR);

  return (
    <Sheet
      title={t('seating.needsOf')}
      back={t('seating.close')}
      height={Math.min(TALLEST, SHORT + more * PERSON)}
      close
      onClose={() => act({ act: 'close' })}
      testID="demo.seatingRoom.pickedNeeds"
    >
      <View style={[shared.card, styles.card]}>
        {cues.map((cue, index) => (
          <Fragment key={cue.guest.id}>
            {index > 0 && <Rule inset={16} />}
            <PersonsNeeds cue={cue} size={15} style={styles.person} />
          </Fragment>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  person: { minHeight: 56, paddingVertical: 10, paddingHorizontal: 16, gap: 1 },
});

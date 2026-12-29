import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { seatNow } from './seatingRoomCurrent.ts';
import type { Act } from './seatingRoomFlow.ts';
import { Rule, shared } from './SeatingRoomParts.tsx';
import { Sheet } from './SeatingRoomSheet.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { WhereTheySit } from './SeatingRoomTray.tsx';
import { story } from './seatingRoomWords.ts';

const [SHORT, SHORT_FOR, PERSON, TALLEST] = [330, 2, 75, 700];

/** Everyone of an Undo that was refused, where the plan has them now. */
export function CurrentSeats({
  plan,
  people,
  act,
}: {
  plan: SeatingPlan;
  people: readonly SeatingGuest[];
  act: (act: Act) => void;
}) {
  const { t } = useSpeech();
  const more = Math.max(0, people.length - SHORT_FOR);
  useReadOut(people.map((person) => seatNow(t, plan, person).said).join(' '), {
    quietAtMount: true,
  });

  return (
    <Sheet
      title={story(t, 'currentSeats')}
      back={t('seating.close')}
      height={Math.min(TALLEST, SHORT + more * PERSON)}
      close
      onClose={() => act({ act: 'close' })}
      testID="demo.seatingRoom.current"
    >
      <View style={[shared.card, styles.card]}>
        {people.map((person, index) => (
          <Fragment key={person.id}>
            {index > 0 && <Rule />}
            <WhereTheySit
              plan={plan}
              guest={person}
              onShow={(guestId) => act({ act: 'showSeat', guestId })}
            />
          </Fragment>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({ card: { overflow: 'hidden' } });

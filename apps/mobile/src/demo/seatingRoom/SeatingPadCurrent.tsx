import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { Fragment, useCallback } from 'react';
import { ScrollView, type StyleProp, type ViewStyle } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useArrival } from '../layerHooks.ts';
import type { Step } from './seatingPad.ts';
import { WhereTheySit } from './SeatingPadGuestRows.tsx';
import { PadPanel, PanelHead } from './SeatingPadPanel.tsx';
import { usePadGrown } from './SeatingPadWords.tsx';
import { seatNow } from './seatingRoomCurrent.ts';
import { Rule } from './SeatingRoomParts.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { story } from './seatingRoomWords.ts';

const FOOT = 12;

/** Everyone of an Undo that was refused, where the plan has them now. It stays open while their chairs are looked at. */
export function SeatingPadCurrent({
  plan,
  people,
  upright,
  tall,
  style,
  act,
}: {
  plan: SeatingPlan;
  people: readonly SeatingGuest[];
  upright: boolean;
  tall: number;
  style: StyleProp<ViewStyle>;
  act: (step: Step) => void;
}) {
  const { t } = useSpeech();
  const grown = usePadGrown();
  const heading = useArrival(false);
  const close = useCallback(() => act({ act: 'close' }), [act]);
  useReadOut(people.map((person) => seatNow(t, plan, person).said).join(' '), {
    quietAtMount: true,
  });
  const head = (
    <PanelHead
      title={story(t, 'currentSeats')}
      headingRef={heading}
      onClose={close}
      testID="demo.seatingPad.current"
    />
  );

  return (
    <PadPanel
      upright={upright}
      tall={tall}
      head={!grown && head}
      style={style}
      onClose={close}
      testID="demo.seatingPad.current"
    >
      {!grown && <Rule />}
      <ScrollView contentContainerStyle={{ paddingBottom: FOOT }}>
        {grown && head}
        {people.map((person, index) => (
          <Fragment key={person.id}>
            {(index > 0 || grown) && <Rule />}
            <WhereTheySit
              plan={plan}
              guest={person}
              wide={upright}
              grown={grown}
              onShow={(guestId) => act({ act: 'showSeat', guestId })}
            />
          </Fragment>
        ))}
      </ScrollView>
    </PadPanel>
  );
}

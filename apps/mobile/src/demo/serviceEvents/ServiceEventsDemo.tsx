import { useFocusEffect, useNavigation } from 'expo-router';
import { type ComponentType, type ReactNode, useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { Guarded } from '../kitchenStation/HeldList.tsx';
import { Disher } from '../kitchenStation/KitchenStationDemo.tsx';
import {
  onSunday as stationOnSunday,
  startOf as stationAt,
} from '../kitchenStation/stationStates.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { justFired, onSunday as leadOnSunday } from '../serviceLead/leadStates.ts';
import { FloorLead } from '../serviceLead/ServiceLeadDemo.tsx';
import { type EventPage, eventPage } from '../serviceNext/eventPage.ts';
import { onSunday as nextOnSunday, startOf as nextAt } from '../serviceNext/nextStates.ts';
import { usePress } from '../serviceNext/PressZone.tsx';
import { Waiter } from '../serviceNext/ServiceNextDemo.tsx';
import { SpeechProvider } from '../writeToGuests/WriteSpeech.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import { type EventKey, type Role, nightOf, otherOf } from './events.ts';
import { YourNight } from './YourNight.tsx';

interface Work {
  leave: () => void;
  show: () => ReactNode;
}
type Opens = (onLeave: () => void, arrives: boolean) => Work;

const opens =
  <Run extends { now: { at: string } }>(
    Page: ComponentType<{ page: EventPage<Run> }>,
    first: () => Run,
  ): Opens =>
  (onLeave, arrives) => {
    const page = eventPage(first(), { leave: onLeave, arrives });

    return { leave: page.leave, show: () => <Page page={page} /> };
  };

const WORK: Readonly<Record<Role, Readonly<Record<EventKey, Opens>>>> = {
  waiter: { wedding: opens(Waiter, () => nextAt('offline')), sunday: opens(Waiter, nextOnSunday) },
  disher: {
    wedding: opens(Disher, () => stationAt('not-sent')),
    sunday: opens(Disher, stationOnSunday),
  },
  lead: { wedding: opens(FloorLead, justFired), sunday: opens(FloorLead, leadOnSunday) },
};

/** From one event to another by way of Your night. Each event's work is kept apart, and is as it was left when its page opens again. */
export function ServiceEventsDemo({ role, language }: { role: Role; language: Language }) {
  const [{ event, working }, setPlace] = useState<{ event: EventKey; working: boolean }>({
    event: 'wedding',
    working: true,
  });
  const [toNight] = useState(() => () => setPlace((was) => ({ ...was, working: false })));
  const [works, setWorks] = useState<Partial<Record<EventKey, Work>>>(() => ({
    wedding: WORK[role].wedding(toNight, false),
  }));
  const work = works[event];
  const open = () => {
    if (work == null) setWorks({ ...works, [event]: WORK[role][event](toNight, true) });
    setPlace({ event, working: true });
  };

  useEffect(() => {
    if (!working) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      work?.leave();

      return true;
    });

    return () => back.remove();
  }, [working, work]);
  // A swipe from the edge would close the whole demo, not one page of it.
  const navigation = useNavigation();
  useFocusEffect(
    useCallback(() => {
      navigation.setOptions({ gestureEnabled: !working });
    }, [navigation, working]),
  );

  return (
    <SpeechProvider language={language}>
      <Guarded changes={`${event}.${working}`} style={styles.whole}>
        {working ? (
          work?.show()
        ) : (
          <YourNight
            key={event}
            night={nightOf(role, event)}
            onOpen={open}
            onBack={goBack}
            control={<OtherEvent onPress={() => setPlace({ event: otherOf(event), working })} />}
          />
        )}
      </Guarded>
    </SpeechProvider>
  );
}

function OtherEvent({ onPress }: { onPress: () => void }) {
  const press = usePress();

  return (
    <Pressable
      onPress={() => press(onPress)}
      style={({ pressed }) => [styles.control, pressed && styles.dim]}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Demo only: Your other event"
      testID="events.demo.other"
    >
      <Words size={12} weight="semibold" ink={tokens.colorInkSecondary} maxFontSizeMultiplier={1}>
        Your other event
      </Words>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  whole: { flex: 1 },
  control: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    borderColor: tokens.colorInkTertiary,
  },
  dim: { opacity: 0.4 },
});

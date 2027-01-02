import { type ReactNode, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { startOf } from '../assistant/assistantModel.ts';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { EventSidebar, useFrameWord } from '../events/EventFrame.tsx';
import { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { RootBack } from '../overviewStages/RootBack.tsx';
import { useBehind } from '../overviewStages/useBehind.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { shownSample } from '../overviewStages/overviewStagesSample.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Landscape } from '../settings/Frame.tsx';
import { PageBar, SeatingBell } from './SeatingRoomFrame.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { useToArea, useTold } from './seatingInEvent.ts';

interface FrameProps {
  /** What is open or picked in the room, which the swipe and Android's Back put away before they leave the event. */
  closes?: (() => void) | null;
  onElse: (what: string) => void;
  children: ReactNode;
}

/** An event's page on an iPad, with the room taking all that is left under its top bar. One tree both ways up. */
export function SeatingPadFrame(props: FrameProps) {
  const { language } = useSpeech();

  return (
    <AssistantProvider start={{ ...startOf('titleMessages'), area: 'seating', titleIn: language }}>
      <Framed {...props} />
    </AssistantProvider>
  );
}

function Framed({ closes = null, onElse, children }: FrameProps) {
  const insets = useSafeAreaInsets();
  const across = useShellLayout() === 'landscape';
  const word = useFrameWord();
  const behind = useBehind();
  const told = useTold();
  const bell = useStageBell(told.event.id);
  const { language } = useSpeech();
  const event = useMemo(() => shownSample(told), [told]);
  const now = useMemo(() => new Date(told.now), [told]);
  const toArea = useToArea(onElse);
  const without = told.reader.budget ? undefined : 'budget';

  return (
    <>
      <Landscape
        column={null}
        uprightTop={across ? undefined : <View style={[styles.status, { height: insets.top }]} />}
        sidebar={
          <EventSidebar
            event={event}
            now={now}
            area="seating"
            onArea={toArea}
            badge={null}
            without={without}
            loading={false}
            behind={behind}
          />
        }
      >
        <View style={styles.page}>
          <View style={[styles.top, across && styles.topAcross]}>
            <SeatingBell.Provider value={bell}>
              <PageBar goesBack={!across} onElse={onElse} />
            </SeatingBell.Provider>
            <EventNamed
              event={told.event}
              language={language}
              style={[styles.named, across && styles.gone]}
              testID="demo.seatingPad.event"
            />
          </View>
          <View style={across && styles.gone}>
            <AreaStrip
              chosen="seating"
              without={without}
              word={word}
              onArea={toArea}
              testID="demo.seatingPad.area"
            />
          </View>
          {children}
        </View>
      </Landscape>
      {bell.place}
      <RootBack onBack={bell.covered ?? closes ?? behind.onPress} />
    </>
  );
}

const styles = StyleSheet.create({
  gone: { display: 'none' },
  status: { backgroundColor: BOARD.colorPage },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  top: { paddingHorizontal: tokens.space5xl },
  named: { paddingBottom: tokens.spaceXs },
  topAcross: { paddingTop: tokens.spaceSm },
});

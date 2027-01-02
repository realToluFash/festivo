import { type ReactNode, createContext, useContext, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { startOf } from '../assistant/assistantModel.ts';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { EventBar, MoreSheet } from '../events/EventFrame.tsx';
import { W } from '../events/EventsWords.ts';
import {
  AtFirstLine,
  BarWords,
  Dots,
  Mark,
  Words,
  useMarkSize,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { RootBack } from '../overviewStages/RootBack.tsx';
import { useBehind } from '../overviewStages/useBehind.ts';
import { type StageBell, useStageBell } from '../overviewStages/useStageBell.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { useAssistantWord } from '../overviewStages/useAssistantWord.ts';
import { UnderBand, useBandFitted } from '../BandPlace.tsx';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { useBrokenAtDot } from '../OfflineBandBox.tsx';
import { PhoneFoot } from '../phoneFoot.tsx';
import { tabFoot } from '../tabFoot.ts';
import { TWICE } from './SeatingRoomBar.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { SeatingInEvent, useToArea, useTold } from './seatingInEvent.ts';
import { lastSeen } from './seatingRoomWords.ts';
import { EDGE_FADE } from './useListPlaces.ts';

/** From the window's foot to where a page's own words may end, over the floating tab bar. */
export function useOverTabs(): number {
  return tabFoot(useSafeAreaInsets().bottom) + PHONE_TAB_BAR + tokens.spaceMd;
}

interface FrameProps {
  offline: boolean;
  /** The event stands under the bar, over a list that has gone past its title. */
  named: boolean;
  onNamed: (event: LayoutChangeEvent) => void;
  /** A prompt stays over the tabs. The list ends over that, under a shorter fade of its own. */
  stays: boolean;
  /** What is open or picked in the room, which the swipe and Android's Back put away before they leave the event. */
  closes?: (() => void) | null;
  onElse: (what: string) => void;
  children: ReactNode;
}

/** An event's page on a phone, with Seating under More. */
export function SeatingRoomFrame(props: FrameProps) {
  const { language } = useSpeech();

  return (
    <AssistantProvider start={{ ...startOf('titleMessages'), area: 'seating', titleIn: language }}>
      <PhoneFoot tall={props.stays ? EDGE_FADE : FOOT_FADE}>
        <Framed {...props} />
      </PhoneFoot>
    </AssistantProvider>
  );
}

/** The frame's bell, which the page's bar opens. */
export const SeatingBell = createContext<StageBell | null>(null);

/** The way back, the assistant, the page's actions and the bell. On an iPad on its side the sidebar has the way back. */
export function PageBar({
  goesBack = true,
  onElse,
}: {
  goesBack?: boolean;
  onElse: (what: string) => void;
}) {
  const { t } = useSpeech();
  const { worded, widthOf } = useAssistantWord();
  const behind = useBehind();
  const bell = useContext(SeatingBell);

  return (
    <View style={styles.bar} onLayout={widthOf('bar')}>
      <Pressable
        onPress={behind.onPress}
        onLayout={widthOf('back')}
        style={({ pressed }) => [styles.back, !goesBack && styles.gone, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={behind.heard}
        testID="demo.seatingRoom.back"
      >
        <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
        <BarWords size={15} weight="semibold">
          {behind.name}
        </BarWords>
      </Pressable>
      <View style={styles.ends}>
        <Pressable
          key={worded ? 'word' : 'mark'}
          onPress={() => onElse(t('assistant.title'))}
          onLayout={worded ? widthOf('word') : undefined}
          style={({ pressed }) => [
            worded ? styles.assistant : styles.round,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('assistant.title')}
          testID="demo.seatingRoom.assistant"
        >
          <Mark name="star" size={18} ink={tokens.colorInk} />
          {worded && (
            <BarWords size={14} weight="semibold">
              {t('assistant.title')}
            </BarWords>
          )}
        </Pressable>
        <Pressable
          onPress={() => onElse(t('guestPageWriting.more'))}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('guestPageWriting.more')}
          testID="demo.seatingRoom.actions"
        >
          <Dots />
        </Pressable>
        <Pressable
          ref={bell?.bellRef}
          onPress={bell?.onBell}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('notifications.heading')}
          testID="demo.seatingRoom.bell"
        >
          <Glyph name="bell" size={19} ink={tokens.colorInk} />
        </Pressable>
      </View>
    </View>
  );
}

function Framed({ offline, named, onNamed, closes = null, onElse, children }: FrameProps) {
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const reader = useContext(SeatingInEvent)?.told.reader;
  const toArea = useToArea(onElse);
  const { event } = useTold();
  const bell = useStageBell(event.id);
  const behind = useBehind();
  const speech = useSpeech();
  const { heard } = offlineWords(speech);
  useReadOut(offline ? heard : null);

  return (
    <View style={styles.page}>
      <View style={{ paddingTop: insets.top, paddingHorizontal: tokens.spaceXxl }}>
        <SeatingBell.Provider value={bell}>
          <PageBar onElse={onElse} />
        </SeatingBell.Provider>
      </View>
      <UnderBand band={offline ? <OfflineBand /> : null} covered={false}>
        {named && (
          <EventNamed
            event={event}
            language={speech.language}
            style={styles.named}
            onLayout={onNamed}
            testID="demo.seatingRoom.event"
          />
        )}
        <View style={styles.grow}>{children}</View>
      </UnderBand>
      <EventBar
        bottom={tabFoot(insets.bottom)}
        at={W.more}
        badge={null}
        onTab={(next) => (next == null ? setMore(true) : toArea(next))}
      />
      <MoreSheet
        open={more}
        onClose={() => setMore(false)}
        area="seating"
        onArea={toArea}
        without={reader?.budget === false ? 'budget' : undefined}
      />
      {bell.place}
      <RootBack onBack={bell.covered ?? closes ?? behind.onPress} />
    </View>
  );
}

function offlineWords(speech: ReturnType<typeof useSpeech>) {
  const since = lastSeen(speech);
  const line = speech.t('seating.changesNeedConnection');

  return { since, line, heard: `${since}. ${line}` };
}

function OfflineBand() {
  const { since, line, heard } = offlineWords(useSpeech());
  const mark = useMarkSize(16);
  const scale = useTextScale();
  const onFitted = useBandFitted();
  const { fitted, drawn } = useBrokenAtDot({ words: since, maxFontSizeMultiplier: TWICE });

  return (
    <View
      key={fitted ? 'fitted' : 'unmeasured'}
      onLayout={({ nativeEvent }) => {
        if (fitted) onFitted(nativeEvent.layout.height);
      }}
      style={[styles.band, jewelled('topaz', 0)]}
      accessible
      accessibilityLabel={heard}
      testID="demo.seatingRoom.offline"
    >
      <View style={styles.bandLine}>
        <AtFirstLine on words={14 * Math.min(1, TWICE / scale)} mark={mark}>
          <Mark name="wifiOff" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
        </AtFirstLine>
        {drawn}
      </View>
      <Words
        size={13}
        line={1.35}
        weight="medium"
        ink={tokens.colorInkOnDark}
        maxFontSizeMultiplier={TWICE}
      >
        {line}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  gone: { display: 'none' },
  named: { paddingHorizontal: tokens.spaceXxl },
  grow: { flex: 1, minHeight: 0 },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  pressed: { opacity: tokens.opacityPressed },
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  back: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, marginLeft: 'auto' },
  assistant: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  band: { gap: 2, paddingVertical: 10, paddingHorizontal: 20 },
  bandLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
});

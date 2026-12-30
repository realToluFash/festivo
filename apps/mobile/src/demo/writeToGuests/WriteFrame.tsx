import { usePreventRemove } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import {
  type Shell,
  ShellContext,
  useShell,
  useShellLayout,
} from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { tokens } from '../../theme/tokens.ts';
import { startOf } from '../assistant/assistantModel.ts';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { EventBar, EventSidebar, MoreSheet, useFrameWord } from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { OfflineBand } from '../guestList/GuestListFrame.tsx';
import { ListSpeech } from '../guestList/GuestListSpeech.tsx';
import { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { BarWords, Dots, Mark } from '../overviewStages/StageMarks.tsx';
import { toEvents } from '../overviewStages/toEvents.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useAssistantWord } from '../overviewStages/useAssistantWord.ts';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { useSpeech } from './WriteSpeech.tsx';

const PAGE_ACTIONS = 'Page actions';

export type Area = Extract<AreaKey, 'messages' | 'guests'>;

export function useGutter(): number {
  return useShellLayout() === 'phone' ? tokens.spaceXxl : tokens.space5xl;
}

/** The room a page leaves at its end, so that its last row clears the tab bar. */
export function useFoot(): number {
  const { bottom } = useSafeAreaInsets();

  return useShellLayout() === 'phone'
    ? tabBarFoot(bottom) + PHONE_TAB_BAR + tokens.spaceXl
    : tokens.space6xl;
}

const NO_WAYS = {};
const NOWHERE = () => undefined;
const atOnce = (way: () => void) => way();

/** What a phone's page has standing over the tabs, on a fade of its own. */
export interface FrameFoot {
  tall: number;
  image: string;
  children: ReactNode;
}

interface FrameProps {
  area: Area;
  shown: Shown;
  now: Date;
  /** A page opened over the list on a phone: the bar's way back names the list. */
  backToList: (() => void) | null;
  /** That way back in other words, for a page that was not opened from the list. */
  backWords?: { name: string; said: string } | undefined;
  /** The page has a phone to itself: its way back over it, and no tabs. */
  alone?: boolean;
  over?: FrameFoot | null;
  /** Where the page was opened from, for an event's own guests: the app's Back in place of Events. */
  leave?: (() => void) | undefined;
  /** The event's other areas that are drawn, by their word. */
  ways?: Readonly<Record<string, () => void>> | undefined;
  offlineAsOf?: string | null;
  onRetry?: (() => void) | undefined;
  onArea: (area: Area) => void;
  onElse: (what: string) => void;
  /** While `holds`, every way off the page is handed to `ask` in place of being taken. */
  holds?: boolean;
  ask?: (way: () => void) => void;
  children: ReactNode;
}

export function WriteFrame(props: FrameProps) {
  const { language } = useSpeech();

  return (
    <AssistantProvider start={{ ...startOf('titleMessages'), titleIn: language }}>
      <Framed {...props} />
    </AssistantProvider>
  );
}

function Framed({
  area,
  shown,
  now,
  backToList,
  backWords,
  alone = false,
  over = null,
  leave,
  ways = NO_WAYS,
  offlineAsOf = null,
  onRetry = NOWHERE,
  onArea,
  onElse,
  holds = false,
  ask = atOnce,
  children,
}: FrameProps) {
  const { t, language } = useSpeech();
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(false);
  const { worded, widthOf } = useAssistantWord();
  const word = useFrameWord();
  const phone = layout === 'phone';
  const bare = phone && alone;
  const side = useGutter();
  const shell = useShell();
  const held = useMemo<Shell>(
    () => ({
      ...shell,
      onTab: (tab) => ask(() => shell.onTab(tab)),
      openSection: (section, state) => ask(() => shell.openSection(section, state)),
      toSettings: () => ask(shell.toSettings),
    }),
    [shell, ask],
  );
  usePreventRemove(holds, ({ repeat }) => ask(repeat));
  const toArea = (next: AreaKey) => {
    const way = ways[AREA_WORDS[next]];
    if (next === 'messages' || next === 'guests') ask(() => onArea(next));
    else ask(way ?? (() => onElse(word(next))));
  };
  const out =
    leave == null
      ? { name: word('events'), said: word('backToEvents'), go: () => ask(toEvents) }
      : { name: t('frame.back'), said: t('frame.back'), go: () => ask(leave) };
  const behind =
    backToList == null
      ? out
      : {
          name: word('messages'),
          said: t('outsideEvent.backTo', { name: word('messages') }),
          ...backWords,
          go: backToList,
        };
  useSystemBack(true, behind.go);

  const drawn = (
    <View style={styles.page}>
      <View
        style={{
          paddingTop: phone ? insets.top : layout === 'landscape' ? tokens.spaceSm : 0,
          paddingHorizontal: side,
        }}
      >
        <View style={styles.bar} onLayout={widthOf('bar')}>
          <Pressable
            onPress={behind.go}
            onLayout={widthOf('back')}
            style={({ pressed }) => [
              styles.back,
              layout === 'landscape' && styles.gone,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={behind.said}
            testID="demo.write.back"
          >
            <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
            <BarWords size={15} weight="semibold">
              {behind.name}
            </BarWords>
          </Pressable>
          <View style={[styles.ends, bare && styles.gone]}>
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
              testID="demo.write.assistant"
            >
              <Mark name="star" size={18} ink={tokens.colorInk} />
              {worded && (
                <BarWords size={14} weight="semibold">
                  {t('assistant.title')}
                </BarWords>
              )}
            </Pressable>
            <Pressable
              onPress={() => onElse(PAGE_ACTIONS)}
              style={({ pressed }) => [styles.round, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={PAGE_ACTIONS}
              testID="demo.write.actions"
            >
              <Dots />
            </Pressable>
            <Pressable
              onPress={() => onElse(t('notifications.heading'))}
              style={({ pressed }) => [styles.round, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t('notifications.heading')}
              testID="demo.write.bell"
            >
              <Glyph name="bell" size={19} ink={tokens.colorInk} />
            </Pressable>
          </View>
        </View>
      </View>
      <View style={layout !== 'portrait' && styles.gone}>
        <AreaStrip chosen={area} word={word} onArea={toArea} testID="demo.write.area" />
      </View>
      {offlineAsOf != null && (
        <ListSpeech language={language}>
          <OfflineBand
            asOf={offlineAsOf}
            side={layout === 'portrait' ? tokens.space3xl : side}
            onRetry={onRetry}
          />
        </ListSpeech>
      )}
      <View style={styles.grow}>{children}</View>
      {phone && !bare && (
        <>
          <TabFade {...(over != null && { image: over.image })} />
          {over?.children}
          <EventBar
            bottom={tabBarFoot(insets.bottom)}
            at={AREA_WORDS[area]}
            badge={null}
            onTab={(next) => (next == null ? setMore(true) : toArea(next))}
          />
          <MoreSheet
            open={more}
            onClose={() => setMore(false)}
            area={area}
            onArea={toArea}
            without={undefined}
          />
        </>
      )}
    </View>
  );
  const page = (
    <PhoneFoot tall={!phone ? null : bare ? 0 : (over?.tall ?? FOOT_FADE)}>{drawn}</PhoneFoot>
  );

  if (phone) return page;

  return (
    <Landscape
      column={null}
      uprightTop={
        layout === 'landscape' ? undefined : (
          <View style={[styles.statusRoom, { height: insets.top }]} />
        )
      }
      sidebar={
        <ShellContext.Provider value={held}>
          <EventSidebar
            event={shown}
            now={now}
            area={area}
            onArea={toArea}
            badge={null}
            without={undefined}
            loading={false}
            behind={{
              name: word('events'),
              short: word('events'),
              heard: word('backToEvents'),
              screen: 'events',
              onPress: () => ask(toEvents),
            }}
          />
        </ShellContext.Provider>
      }
    >
      {page}
    </Landscape>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  gone: { display: 'none' },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  statusRoom: { backgroundColor: BOARD.colorPage },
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
});

import { usePreventRemove } from 'expo-router';
import {
  type ComponentProps,
  type ReactNode,
  createContext,
  useContext,
  useMemo,
  useState,
} from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import {
  type Shell,
  ShellContext,
  useShell,
  useShellLayout,
} from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AssistantPanel, AssistantSheet } from '../assistant/AssistantFrame.tsx';
import { startOf } from '../assistant/assistantModel.ts';
import {
  AssistantProvider,
  useAssistant,
  useAssistantOpener,
} from '../assistant/AssistantState.tsx';
import { BandOver, type Steps, useBandOver } from '../BandPlace.tsx';
import {
  type AreaBadge,
  EventBar,
  EventSidebar,
  MoreSheet,
  useFrameWord,
} from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import { AREAS, type AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { Band } from '../guestList/GuestListFrame.tsx';
import { ListSpeech } from '../guestList/GuestListSpeech.tsx';
import { listWords } from '../guestList/guestListWords.ts';
import { Measured } from '../../components/Measured.tsx';
import { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { BarWords, Dots, Mark, useStacked } from '../overviewStages/StageMarks.tsx';
import { RootBack } from '../overviewStages/RootBack.tsx';
import { useBehind } from '../overviewStages/useBehind.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useAssistantWord } from '../overviewStages/useAssistantWord.ts';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { overFade, tabFoot } from '../tabFoot.ts';
import { useSpeech } from './WriteSpeech.tsx';
import { FIELD_MOST, smallBand } from './composerFit.ts';
import type { Watched } from './useTriesAgain.ts';
import { story } from './writeWords.ts';

export type Area = Extract<AreaKey, 'messages' | 'guests'>;

export function useGutter(): number {
  return useShellLayout() === 'phone' ? tokens.spaceXxl : tokens.space5xl;
}

/** The room a page leaves at its end, so that its last row clears the tab bar. */
export function useFoot(): number {
  const { bottom } = useSafeAreaInsets();

  return useShellLayout() === 'phone'
    ? overFade(tabFoot(bottom) + PHONE_TAB_BAR + tokens.spaceXl)
    : tokens.space6xl;
}

const Bar = createContext<ReactNode>(null);

/** The frame’s own bar, for a page that has it over its heading or scrolls it away. */
export function useFrameBar(): ReactNode {
  return useContext(Bar);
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
  /** What is open beside the list or over it, which the swipe and Android's Back close before they leave the event. */
  closes?: (() => void) | null;
  /** A sheet or a question over that, which they close before it. */
  closesFirst?: (() => void) | null;
  /** That way back in other words, for a page that was not opened from the list. */
  backWords?: { name: string; said: string } | undefined;
  /** The page has a phone to itself: its way back over it, and no tabs. */
  alone?: boolean;
  /** The page has a phone to itself and draws the bar, from `useFrameBar`, or one of its own. */
  ownBar?: boolean;
  badge?: AreaBadge | null;
  assistantOpen?: boolean;
  over?: FrameFoot | null;
  /** Where the page was opened from, for an event's own guests: the app's Back in place of Events. */
  leave?: (() => void) | undefined;
  /** The event's other areas that are drawn, by their word. */
  ways?: Readonly<Record<string, () => void>> | undefined;
  offlineAsOf?: string | null;
  onRetry?: (() => void) | undefined;
  /** A Try again is out. */
  busy?: boolean;
  /** The last Try again found no connection. */
  still?: boolean;
  watched?: Watched | undefined;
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
    <AssistantProvider
      start={{
        ...startOf('titleMessages'),
        titleIn: language,
        open: props.assistantOpen === true,
      }}
    >
      <Framed {...props} />
    </AssistantProvider>
  );
}

function Framed({
  area,
  shown,
  now,
  backToList,
  closes = null,
  closesFirst = null,
  backWords,
  alone = false,
  ownBar = false,
  badge = null,
  over = null,
  leave,
  ways = NO_WAYS,
  offlineAsOf = null,
  onRetry = NOWHERE,
  busy = false,
  still = false,
  watched,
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
  const opener = useBehind();
  const phone = layout === 'phone';
  const bare = phone && (alone || ownBar);
  const assistant = useAssistant();
  const assistantRef = useAssistantOpener();
  const large = useStacked();
  const twoRows = large && !worded;
  const named = worded || twoRows;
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
      ? { name: opener.name, said: opener.heard, go: () => ask(opener.onPress) }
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
  const { bellRef, onBell, place: bellPlace, covered: bellOver } = useStageBell(shown.id);
  useReadOut(offlineAsOf == null ? null : listWords(language).offlineWords(offlineAsOf));
  const { band, steps, measured } = useSteps(
    offlineAsOf == null
      ? null
      : {
          asOf: offlineAsOf,
          side: layout === 'portrait' ? tokens.space3xl : side,
          busy,
          status: still ? story(t, 'stillOffline') : undefined,
          laterStatus: story(t, 'stillOffline'),
          onRetry,
          ...watched,
        },
    !phone,
  );
  const bandOver = useBandOver(band, { steps });

  const bar = (
    <View style={[styles.bar, twoRows ? styles.barRows : styles.barRow]} onLayout={widthOf('bar')}>
      <Pressable
        onPress={behind.go}
        onLayout={widthOf('back')}
        style={({ pressed }) => [
          styles.back,
          twoRows && styles.backAbove,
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
      <View style={[styles.ends, phone && alone && styles.gone]}>
        <Pressable
          key={named ? 'word' : 'mark'}
          ref={assistantRef}
          onPress={() => assistant?.setOpen(!assistant.open)}
          onLayout={named ? widthOf('word') : undefined}
          style={({ pressed }) => [
            named ? styles.assistant : styles.round,
            named && phone && !twoRows && styles.assistantPhone,
            assistant?.open === true && styles.assistantOpen,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('assistant.title')}
          accessibilityState={{ expanded: assistant?.open === true }}
          testID="demo.write.assistant"
        >
          <Mark name="star" size={18} ink={tokens.colorInk} />
          {named && (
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
          testID="demo.write.actions"
        >
          <Dots />
        </Pressable>
        <Pressable
          ref={bellRef}
          onPress={onBell}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('notifications.heading')}
          testID="demo.write.bell"
        >
          <Glyph name="bell" size={19} ink={tokens.colorInk} />
        </Pressable>
      </View>
    </View>
  );
  const drawn = (
    <View style={styles.page}>
      {!(phone && ownBar) && (
        <View
          style={{
            paddingTop: phone ? insets.top : layout === 'landscape' ? tokens.spaceSm : 0,
            paddingHorizontal: side,
          }}
        >
          {bar}
        </View>
      )}
      <View style={layout !== 'portrait' && styles.gone}>
        <AreaStrip
          chosen={area}
          word={word}
          badge={badge}
          onArea={toArea}
          testID="demo.write.area"
        />
      </View>
      <ListSpeech language={language}>
        {measured}
        <BandOver over={bandOver}>
          <Bar.Provider value={bar}>
            <View style={styles.grow}>{children}</View>
          </Bar.Provider>
        </BandOver>
      </ListSpeech>
      {phone && (over != null || !bare) && (
        <>
          <TabFade {...(over != null && { image: over.image })} />
          {over?.children}
        </>
      )}
      {phone && !bare && (
        <>
          <EventBar
            bottom={tabFoot(insets.bottom)}
            at={AREA_WORDS[area]}
            badge={badge}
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
      {bellPlace}
    </View>
  );
  const page = (
    <PhoneFoot tall={!phone ? null : (over?.tall ?? (bare ? 0 : FOOT_FADE))}>{drawn}</PhoneFoot>
  );

  const asked = {
    shown: AREAS,
    onArea: toArea,
    onDates: () => toArea('overview'),
  };
  const rootBack = (
    <RootBack onBack={bellOver ?? closesFirst ?? backToList ?? closes ?? behind.go} />
  );

  if (phone)
    return (
      <>
        {page}
        {assistant != null && (
          <AssistantSheet
            assistant={assistant}
            layout="phone"
            eventName={shown.name}
            area={area}
            areas={asked}
          />
        )}
        {rootBack}
      </>
    );

  return (
    <>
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
              badge={badge}
              without={undefined}
              loading={false}
              behind={{ ...opener, onPress: () => ask(opener.onPress) }}
            />
          </ShellContext.Provider>
        }
      >
        <View style={styles.beside}>
          <View style={styles.grow}>{page}</View>
          {assistant != null && layout === 'landscape' && (
            <AssistantPanel
              assistant={assistant}
              eventName={shown.name}
              area={area}
              areas={asked}
            />
          )}
        </View>
      </Landscape>
      {assistant != null && layout === 'portrait' && (
        <AssistantSheet
          assistant={assistant}
          layout="portrait"
          eventName={shown.name}
          area={area}
          areas={asked}
        />
      )}
      {rootBack}
    </>
  );
}

const UNTOLD = { full: 0, small: 0, laterFull: 0, laterSmall: 0 };

/** The band as it is over the page, and beside a box that is typed in as small as that box’s own words: each is measured there, wherever it stands, with the words it has at first and those of a failed try. */
function useSteps(props: ComponentProps<typeof Band> | null, pane: boolean) {
  const [tall, setTall] = useState(UNTOLD);
  const [hasFailed, setHasFailed] = useState(false);
  // Kept until the band goes, or each new try would move it back.
  const failed = props != null && (hasFailed || props.status != null);
  if (failed !== hasFailed) setHasFailed(failed);
  const band = props == null ? null : <Band {...props} />;
  if (props == null || !pane) return { band, steps: undefined, measured: null };
  const { asOf, side, laterStatus, onRetry } = props;
  const laid = { asOf, side, onRetry };
  const told = (which: keyof typeof UNTOLD) => (high: number, rows: number) =>
    setTall((was) => ({
      ...was,
      [which]: which === 'small' || which === 'laterSmall' ? smallBand(high, rows) : high,
    }));
  const longerFull = Math.max(tall.full, tall.laterFull);
  const steps: Steps | undefined = Object.values(tall).every((high) => high > 0)
    ? {
        // Another size draws Try again anew, so the smaller one is taken before a try and not by its failure.
        full: failed || Number.isFinite(tall.small) ? longerFull : tall.full,
        small: failed ? Math.max(tall.small, tall.laterSmall) : tall.small,
        smaller: <Band {...props} most={FIELD_MOST} />,
      }
    : undefined;

  return {
    band,
    steps,
    measured: (
      <Measured>
        <Band {...laid} onFitted={told('full')} testID="demo.write.band.full" />
        <Band {...laid} most={FIELD_MOST} onFitted={told('small')} testID="demo.write.band.small" />
        <Band
          {...laid}
          status={laterStatus}
          onFitted={told('laterFull')}
          testID="demo.write.band.laterFull"
        />
        <Band
          {...laid}
          status={laterStatus}
          most={FIELD_MOST}
          onFitted={told('laterSmall')}
          testID="demo.write.band.laterSmall"
        />
      </Measured>
    ),
  };
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  gone: { display: 'none' },
  beside: { flex: 1, flexDirection: 'row' },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  statusRoom: { backgroundColor: BOARD.colorPage },
  pressed: { opacity: tokens.opacityPressed },
  bar: { justifyContent: 'space-between', gap: tokens.spaceSm },
  barRow: { height: 56, flexDirection: 'row', alignItems: 'center' },
  barRows: { paddingVertical: tokens.spaceSm },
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
  backAbove: { alignSelf: 'flex-start' },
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
  assistantPhone: { paddingHorizontal: 13 },
  assistantOpen: { borderWidth: 1.5, borderColor: tokens.colorAccent },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
});

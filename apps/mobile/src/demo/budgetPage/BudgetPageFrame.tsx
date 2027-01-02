import { type Href, router } from 'expo-router';
import { type ReactNode, type Ref, useMemo, useState } from 'react';
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { Measured } from '../../components/Measured.tsx';
import { PHONE_TAB_BAR } from '../../components/TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AssistantProvider } from '../assistant/AssistantState.tsx';
import { startOf } from '../assistant/assistantModel.ts';
import { EventBar, EventSidebar, MoreSheet, useFrameWord } from '../events/EventFrame.tsx';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS, W } from '../events/EventsWords.ts';
import { FOOT_FADE } from '../guestList/footFade.ts';
import type { Layout } from '../guestList/guestListRules.ts';
import { AreaStrip } from '../overviewStages/AreaStrip.tsx';
import { BarWords, Dots, Mark } from '../overviewStages/StageMarks.tsx';
import { RootBack } from '../overviewStages/RootBack.tsx';
import { wayTo } from '../overviewStages/overviewStagesLinks.ts';
import { shownSample } from '../overviewStages/overviewStagesSample.ts';
import type { Seen } from '../overviewStages/overviewStagesVisit.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useAssistantWord } from '../overviewStages/useAssistantWord.ts';
import { useBehind } from '../overviewStages/useBehind.ts';
import { useEventWays, useToGuests } from '../overviewStages/useEventWays.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import { Landscape } from '../settings/Frame.tsx';
import { overFade, tabFoot } from '../tabFoot.ts';
import { NOW } from './budgetPageLines.ts';
import { useSpeech } from './BudgetPageSpeech.tsx';

export const sideOf = (layout: Layout): number =>
  layout === 'phone' ? tokens.spaceXxl : tokens.space5xl;

export const phoneFoot = (bottomInset: number): number =>
  overFade(tabFoot(bottomInset) + PHONE_TAB_BAR + tokens.spaceXl);

export interface Back {
  name: string;
  heard: string;
  onPress: () => void;
}

interface FrameProps {
  layout: Layout;
  seen: Seen;
  area: 'budget' | 'overview';
  /** Without Budget for a member who has no access to it. */
  reads: boolean;
  /** A phone's Notifications stands over the event, with no tabs. */
  alone: boolean;
  /** A page under Budget on a phone goes back to it in place of Budget's own way out. */
  back: Back | null;
  /** What Android's Back and iOS's swipe close first. */
  closes: (() => void) | null;
  moreOpen: boolean;
  /** The bar's edge, once the page has gone under it. */
  edge: boolean;
  bellRef: Ref<ViewInstance>;
  onBell: (() => void) | null;
  onBudget: () => void;
  onElse: (what: string) => void;
  over?: ReactNode;
  children: ReactNode;
}

export function BudgetPageFrame(props: FrameProps) {
  const { language } = useSpeech();

  return (
    <AssistantProvider start={{ ...startOf('titleMessages'), area: 'budget', titleIn: language }}>
      <Framed {...props} />
    </AssistantProvider>
  );
}

function Framed({
  layout,
  seen,
  area,
  reads,
  alone,
  back,
  closes,
  moreOpen,
  edge,
  bellRef,
  onBell,
  onBudget,
  onElse,
  over,
  children,
}: FrameProps) {
  const { language } = useSpeech();
  const { told } = seen;
  const word = useFrameWord();
  const insets = useSafeAreaInsets();
  const [more, setMore] = useState(moreOpen);
  const phone = layout === 'phone';
  const landscape = layout === 'landscape';
  const shown = useMemo(
    () => shownSample({ event: told.event, now: NOW.toISOString() }),
    [told.event],
  );
  const ways = useEventWays(seen, language);
  const toGuests = useToGuests(told);
  const behind = useBehind();
  const bell = useStageBell(told.event.id);
  const without: AreaKey | undefined = reads ? undefined : 'budget';
  const out: Back = back ?? { name: behind.name, heard: behind.heard, onPress: behind.onPress };
  const onArea = (next: AreaKey) => {
    setMore(false);
    if (next === 'budget') return onBudget();
    if (next === area) return undefined;
    const way = ways[AREA_WORDS[next]];
    if (next === 'guests') return toGuests();
    if (way != null) return way();

    return router.push(wayTo(next, told) as Href);
  };

  const page = (
    <PhoneFoot tall={phone && !alone ? FOOT_FADE : null}>
      <View style={styles.page}>
        <View style={styles.grow} collapsable={false}>
          <View
            style={[
              {
                paddingTop: phone ? insets.top : landscape ? tokens.spaceSm : 0,
                paddingHorizontal: sideOf(layout),
              },
              styles.top,
              edge && styles.topEdge,
            ]}
          >
            <PageBar
              back={landscape ? null : out}
              plain={alone}
              onElse={onElse}
              bellRef={onBell == null ? bell.bellRef : bellRef}
              onBell={onBell ?? bell.onBell}
            />
          </View>
          {layout === 'portrait' && (
            <AreaStrip
              chosen={area}
              without={without}
              word={word}
              onArea={onArea}
              testID="demo.budget.area"
            />
          )}
          <View style={styles.grow}>{children}</View>
          {phone && !alone && (
            <>
              <TabFade />
              <EventBar
                bottom={tabFoot(insets.bottom)}
                at={area === 'budget' ? W.more : AREA_WORDS.overview}
                badge={null}
                onTab={(next) => (next == null ? setMore(true) : onArea(next))}
              />
              <MoreSheet
                open={more}
                onClose={() => setMore(false)}
                area={area}
                onArea={onArea}
                without={without}
              />
            </>
          )}
        </View>
        {bell.place}
        {over}
      </View>
    </PhoneFoot>
  );
  const rootBack = <RootBack onBack={bell.covered ?? closes ?? out.onPress} />;
  if (phone)
    return (
      <>
        {page}
        {rootBack}
      </>
    );

  return (
    <>
      <Landscape
        column={null}
        uprightTop={
          landscape ? undefined : <View style={[styles.statusRoom, { height: insets.top }]} />
        }
        sidebar={
          <EventSidebar
            event={shown}
            now={NOW}
            area={area}
            onArea={onArea}
            badge={null}
            without={without}
            loading={false}
            behind={behind}
          />
        }
      >
        {page}
      </Landscape>
      {rootBack}
    </>
  );
}

/** A place's whole name, or Back where the bar has no room for it on one line. Either way it is heard by name. */
export function BackPill({
  back,
  room,
  plain = false,
  onLayout,
}: {
  back: Back;
  room: number;
  plain?: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { t } = useSpeech();
  const [wide, setWide] = useState({ name: '', width: 0 });
  const short = plain || (room > 0 && wide.name === back.name && wide.width > room);

  return (
    <>
      <Measured>
        <View
          style={styles.natural}
          onLayout={({ nativeEvent }) =>
            setWide({ name: back.name, width: nativeEvent.layout.width })
          }
        >
          <BarWords size={15} weight="semibold">
            {back.name}
          </BarWords>
        </View>
      </Measured>
      <Pressable
        onPress={back.onPress}
        onLayout={onLayout}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={back.heard}
        testID="demo.budget.back"
      >
        <Glyph name="back" size={20} ink={tokens.colorInk} weight={2.4} />
        <BarWords size={15} weight="semibold">
          {short ? t('frame.back') : back.name}
        </BarWords>
      </Pressable>
    </>
  );
}

const PILL_ROOM = tokens.spaceMd + 20 + tokens.spaceXxs + tokens.spaceXl;
const BAR_GAPS = 3 * tokens.spaceSm;

function PageBar({
  back,
  plain,
  onElse,
  bellRef,
  onBell,
}: {
  back: Back | null;
  plain: boolean;
  onElse: (what: string) => void;
  bellRef: Ref<ViewInstance>;
  onBell: () => void;
}) {
  const { t } = useSpeech();
  const { worded, widthOf } = useAssistantWord();
  const [bar, setBar] = useState(0);
  const [assistant, setAssistant] = useState(0);
  const room =
    bar === 0 || assistant === 0 ? 0 : bar - assistant - 2 * tokens.sizeHit - BAR_GAPS - PILL_ROOM;

  return (
    <View
      style={styles.bar}
      onLayout={(event) => {
        setBar(event.nativeEvent.layout.width);
        widthOf('bar')(event);
      }}
    >
      {back == null ? (
        <View />
      ) : (
        <BackPill back={back} room={room} plain={plain} onLayout={widthOf('back')} />
      )}
      <View style={styles.ends}>
        <Pressable
          key={worded ? 'word' : 'mark'}
          onPress={() => onElse(t('assistant.title'))}
          onLayout={(event) => {
            if (!worded) return;
            setAssistant(event.nativeEvent.layout.width);
            widthOf('word')(event);
          }}
          style={({ pressed }) => [
            worded ? styles.assistant : styles.round,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('assistant.title')}
          testID="demo.budget.assistant"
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
          testID="demo.budget.actions"
        >
          <Dots />
        </Pressable>
        <Pressable
          ref={bellRef}
          onPress={onBell}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('notifications.heading')}
          testID="demo.budget.bell"
        >
          <Glyph name="bell" size={19} ink={tokens.colorInk} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minHeight: 0 },
  page: { flex: 1, minWidth: 0, backgroundColor: BOARD.colorPage },
  statusRoom: { backgroundColor: BOARD.colorPage },
  pressed: { opacity: tokens.opacityPressed },
  top: { borderBottomWidth: 1, borderBottomColor: 'transparent' },
  topEdge: { borderBottomColor: BOARD.colorLine },
  bar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceSm,
  },
  natural: { alignSelf: 'flex-start' },
  back: {
    height: tokens.sizeHit,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    marginVertical: tokens.spaceXs,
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

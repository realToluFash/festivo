import { type ReactNode, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Measured } from '../../components/Measured.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { PHONE_TAB_BAR, tabBarFoot } from '../../components/TodayCover.tsx';
import { Words, useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import { lineIsHeld } from '../overviewStages/overviewStagesFit.ts';
import { type FrameFoot, useFoot } from '../writeToGuests/WriteFrame.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Act } from './automaticFlow.ts';
import { type Hold, INK2, marksOver } from './AutomaticParts.tsx';
import { CARD_MOST, ResendBar } from './AutomaticResendBar.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import type { WhoPage } from './automaticWho.ts';
import type { Who } from './automaticWhoFlow.ts';
import { useWhoInset } from './AutomaticWhoHead.tsx';
import { story } from './automaticWords.ts';
import { type ReviewGuard, useReviewGuard } from './useReviewGuard.ts';

const OVER_EDGE = 24;
const BUTTON = 52;
const LIST_MOST = 560;
const FADED = 44;
const CLEAR = 24;
const fade = (over: number) =>
  `linear-gradient(180deg, rgba(244,244,247,0) 0px, #F4F4F7 ${over}px)`;
const LIST_FADE = fade(32);

/** A review's two buttons, and over them the one line of what it takes. */
const BAR = { high: 129, over: 8, faded: 36, clear: 12, fade: fade(28) };
/** Where nothing stands over the tabs, larger text needs all but this much over them. */
const TABS = { over: 12, fade: fade(12) };

export interface WhoFoot {
  /** What the page leaves under itself. */
  room: number;
  /** What stands over the page's end: a phone has it over the tabs, an iPad at its pane's foot. */
  foot: FrameFoot | null;
  /** The way on, where it follows the page's last row in place of standing over it. */
  follows: ReactNode;
  /** A review's buttons stand over its page; or else they end its card. */
  stands: boolean;
  /** How far up the page what it ends over reaches, where its buttons do not stand there. */
  tabs: number;
  guard: ReviewGuard;
  /** Told how tall the frame around the page is, down to the screen's foot: the page itself ends higher with a screen reader on, by what stands there. */
  onSeen: (high: number) => void;
  measured: ReactNode;
}

/** What is at the end of a receipt or of a review: it stands over the page for as long as enough of that stays clear, and follows it where it would not. */
export function useWhoFoot(
  who: Who | null,
  page: WhoPage | null,
  act: (one: Act) => void,
  hold: Hold,
): WhoFoot {
  const { t } = useWords();
  const phone = useShellLayout() === 'phone';
  const plain = useFoot();
  const { paddingHorizontal: side } = useWhoInset(0);
  const { bottom } = useSafeAreaInsets();
  const stacked = useStacked();
  const over = marksOver(useTextScale());
  const { width, fontScale } = useWindowDimensions();
  const guard = useReviewGuard(who?.resend ?? null, act);
  const [seen, setSeen] = useState(Infinity);
  const reviewing = who?.resend != null;
  const most = reviewing ? CARD_MOST : LIST_MOST;
  const alone = phone && who?.receipt === 'written';
  const tabs = phone && !alone ? tabBarFoot(bottom) + PHONE_TAB_BAR : 0;
  const key = `${reviewing}|${width}|${fontScale}`;
  const { tallest, onTall } = useTallest(key);
  const high = tallest ?? (reviewing ? BAR.high : BUTTON);

  const under = reviewing
    ? phone
      ? (tabs === 0 ? Math.max(bottom, CLEAR) : tabs) + BAR.over
      : OVER_EDGE
    : alone
      ? Math.max(bottom, CLEAR)
      : phone
        ? plain
        : OVER_EDGE;
  const tall = under + high + (reviewing ? BAR.faded : FADED);
  const stands = lineIsHeld(0, seen - tall);
  const nothing =
    who == null || page?.foot == null || who.offers != null ? null : page.foot === 'resend';
  const way = (measured: boolean): ReactNode => {
    if (who?.resend != null)
      return <ResendBar resend={who.resend} guard={guard} measured={measured} />;
    if (nothing == null) return null;
    if (!nothing)
      return (
        <View style={styles.line} testID={measured ? undefined : 'demo.automatic.who.readOnly'}>
          <Words size={14} line={1.4} ink={INK2} accessible style={styles.centred}>
            {t('eventMessages.onlySend')}
          </Words>
        </View>
      );

    return (
      <WideButton
        {...(!measured && { ref: hold('who.resend') })}
        label={story(t, 'resendOptions')}
        kind="main"
        glyph="again"
        tall
        over={over}
        onPress={() => act({ do: 'who', act: { do: 'resend' } })}
        testID={`demo.automatic.who.resend${measured ? '.measured' : ''}`}
      />
    );
  };
  const some = reviewing || nothing != null;
  const ends = alone ? bottom + CLEAR : plain;
  const shared = {
    tabs,
    guard,
    onSeen: setSeen,
    measured: some && (
      <Measured>
        <View
          key={key}
          style={{ marginHorizontal: side, maxWidth: most }}
          onLayout={({ nativeEvent }) => onTall(nativeEvent.layout.height)}
        >
          {way(true)}
        </View>
      </Measured>
    ),
  };
  if (!some || !stands)
    return {
      ...shared,
      stands: false,
      room: ends,
      follows: some && !reviewing ? way(false) : null,
      foot:
        tabs > 0 && stacked && who != null
          ? { tall: tabs + TABS.over, image: TABS.fade, children: null }
          : null,
    };

  return {
    ...shared,
    stands,
    room: tall + (reviewing ? BAR.clear : CLEAR),
    follows: null,
    foot: {
      tall,
      image: reviewing ? BAR.fade : LIST_FADE,
      children: (
        <View
          style={[styles.standing, { bottom: under, left: side, right: side, maxWidth: most }]}
          pointerEvents="box-none"
        >
          {way(false)}
        </View>
      ),
    },
  };
}

/** The tallest it has been since `key` changed: what stands is not to come down on a count. */
function useTallest(key: string) {
  const [told, setTold] = useState({ key, high: 0 });

  return {
    tallest: told.key === key && told.high > 0 ? told.high : null,
    onTall: (high: number) =>
      setTold((was) => (was.key === key && was.high >= high ? was : { key, high })),
  };
}

const styles = StyleSheet.create({
  standing: { position: 'absolute' },
  line: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  centred: { textAlign: 'center' },
});

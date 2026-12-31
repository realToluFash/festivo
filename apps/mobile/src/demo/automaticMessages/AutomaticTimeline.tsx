import { type RefObject, useImperativeHandle, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { ScreenScroll } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { TurningMark } from '../../components/Summary.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { useLayerScroll } from '../layerHooks.ts';
import { PillWords, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { FootScroll, useEndsOver } from '../phoneFoot.tsx';
import { Pressable } from '../pressedRow.tsx';
import { EventLine } from '../writeToGuests/WriteEvent.tsx';
import { unbroken } from '../writeToGuests/writeLines.ts';
import { HelpLine } from '../writeToGuests/WriteParts.tsx';
import type { Act, Flow } from './automaticFlow.ts';
import { sendTime, warningWords } from './automaticLines.ts';
import { type Warning, warningsOf } from './automaticPaid.ts';
import { type Hold, INK2, NoteLine, useDayHeld } from './AutomaticParts.tsx';
import { Rail } from './AutomaticRail.tsx';
import { ReplyBySaved } from './AutomaticReplyBy.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

const TITLE_ID = 'demo.automatic.title';
const EVENT_ID = 'demo.automatic.event';

export type Where = 'above' | 'on' | 'below';

export interface Scroller {
  /** Moves what is under the finger back to where it was, as far as the page goes. */
  by: (down: number) => void;
  /** Where a row standing there is: on screen where its middle is between the bar and the tabs. */
  finds: (row: { y: number; height: number }, then: (where: Where) => void) => void;
  /** Goes on only where not all of `line` is over the tabs, and then until its card ends over them, never past the line's first words. */
  show: (line: ViewInstance, card: ViewInstance, glides: boolean) => void;
  /** Moves by the least that has all of a notice in sight, or its first words where it is taller than the page. */
  shows: (notice: ViewInstance) => void;
  /** To the page's end, or as near it as keeps a line's first words in sight. */
  toEnd: (line: ViewInstance) => void;
}

const LINE_KEPT = 8;

/** Automatic messages: when they go, the way to the delivery rules, and the timeline of what is still to go. */
export function Timeline({
  flow,
  act,
  hold,
  onElse,
  titleRef,
  scroller,
  covered,
  onLaidOut,
  size,
  inset,
}: {
  flow: Flow;
  act: (one: Act) => void;
  hold: Hold;
  onElse: (what: string) => void;
  titleRef: RefObject<TextHandle | null>;
  scroller: RefObject<Scroller | null>;
  covered: boolean;
  onLaidOut: () => void;
  size: number;
  /** `clear` is what a card shown whole leaves between it and the foot, and `fade` how far up the page fades out. */
  inset: { top: number; side: number; foot: number; clear: number; fade: number };
}) {
  const speech = useWords();
  const { t } = speech;
  const stacked = useStacked();
  const turning = useMarkSize(18);
  const phone = useShellLayout() === 'phone';
  const scroll = useRef<ScrollViewInstance>(null);
  const tall = useRef(0);
  const body = useLayerScroll(scroll, {});
  const endsOver = useEndsOver();
  const { setup } = flow.live;

  const by = (down: number, animated = false) => {
    if (Math.abs(down) < 1) return;
    scroll.current?.scrollTo({ y: Math.max(0, body.offset.current + down), animated });
  };
  const glide = (down: number) =>
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => by(down, !still));
  const inWindow = (then: (top: number, floor: number) => void) =>
    (scroll.current as unknown as ViewInstance | null)?.measureInWindow((_x, top, _wide, room) =>
      then(top, top + room + endsOver - inset.foot),
    );

  useImperativeHandle(scroller, () => ({
    by,
    finds: ({ y, height }, then) =>
      inWindow((top, floor) => {
        const middle = y + height / 2;
        if (middle <= top) then('above');
        else then(middle < floor ? 'on' : 'below');
      }),
    show: (line, card, glides) =>
      inWindow((top, floor) =>
        line.measureInWindow((_x, y, _wide, height) => {
          const over = y + height + LINE_KEPT - (floor + inset.foot - inset.fade);
          if (glides ? over <= 0 : y + height <= floor) return;
          card.measureInWindow((_left, cardY, _across, cardHeight) => {
            const least = glides ? over : cardY + cardHeight + inset.clear - floor;
            const down = Math.min(least, y - top - LINE_KEPT);
            if (!glides) by(down);
            else glide(down);
          });
        }),
      ),
    shows: (notice) =>
      inWindow((top, floor) =>
        notice.measureInWindow((_x, y, _wide, height) => {
          const over = y - top - LINE_KEPT;
          const under = y + height + LINE_KEPT - (floor + inset.foot - inset.fade);
          if (over < 0) glide(over);
          else if (under > 0) glide(Math.min(over, under));
        }),
      ),
    toEnd: (line) =>
      inWindow((top, floor) =>
        line.measureInWindow((_x, y) => {
          const room = floor + inset.foot - endsOver - top;
          by(Math.min(tall.current - room - body.offset.current, y - top - LINE_KEPT));
        }),
      ),
  }));

  return (
    <FootScroll
      ref={scroll}
      foot={inset.foot}
      style={styles.grow}
      contentContainerStyle={{ paddingTop: inset.top, paddingHorizontal: inset.side }}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      // On an iPad, iOS takes a press on a sheet's Close for its own way to the top, after it has closed.
      scrollsToTop={phone}
      onContentSizeChange={(_, height) => {
        tall.current = height;
        body.laidOut();
        onLaidOut();
      }}
      onLayout={() => {
        body.laidOut();
        body.resized();
      }}
      {...body.handlers}
      testID="demo.automatic.timeline"
    >
      <ScreenScroll.Provider value={body.screenScroll}>
        <View experimental_accessibilityOrder={phone ? [TITLE_ID, EVENT_ID] : undefined}>
          {phone && (
            <View nativeID={EVENT_ID}>
              <EventLine />
            </View>
          )}
          <View nativeID={TITLE_ID} style={styles.title}>
            <Words
              ref={titleRef}
              size={size}
              line={1.1}
              weight="bold"
              tracking={-0.02}
              accessible
              accessibilityRole="header"
            >
              {t('eventMessages.automatic.heading')}
            </Words>
          </View>
        </View>
        <View style={[styles.under, stacked && styles.underStacked]}>
          <Words size={15} ink={INK2} figures accessible style={styles.shrink}>
            {t('eventMessages.automatic.time', { time: sendTime(speech) })}
          </Words>
          <RulesLink hold={hold} act={act} open={flow.layer?.kind === 'rules'} />
        </View>
        {setup.live && !setup.may.manage && (
          <View style={styles.locked}>
            <HelpLine glyph="lock" size={14} words={t('eventMessages.automatic.noSwitch')} />
          </View>
        )}
        <View style={styles.below}>
          {flow.dated && <ReplyBySaved setup={setup} hold={hold} />}
          {!setup.live && <NoteLine testID="demo.automatic.draft">{story(t, 'whenLive')}</NoteLine>}
          {warningsOf(setup).map((warning) => (
            <CreditsNotice
              key={`${warning.message}.${warning.day}`}
              warning={warning}
              heard={!covered}
              testID="demo.automatic.credits"
            />
          ))}
          {flow.loading ? (
            <HeardAsOne
              said={t('eventMessages.automatic.loading')}
              style={styles.loading}
              accessibilityState={{ busy: true }}
            >
              <TurningMark side={turning} />
              <Words size={15} line={1.4} ink={INK2} style={styles.shrink}>
                {t('eventMessages.automatic.loading')}
              </Words>
            </HeardAsOne>
          ) : (
            <Rail flow={flow} act={act} hold={hold} onElse={onElse} />
          )}
        </View>
      </ScreenScroll.Provider>
    </FootScroll>
  );
}

function RulesLink({ hold, act, open }: { hold: Hold; act: (one: Act) => void; open: boolean }) {
  const { t } = useWords();
  const mark = useMarkSize(18);
  const rules = story(t, 'rules');

  return (
    <Pressable
      ref={hold('rules')}
      onPress={() => act({ do: 'rules' })}
      hitSlop={{ left: 12, right: 12 }}
      style={({ pressed }) => [styles.rules, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={rules}
      accessibilityState={{ expanded: open }}
      testID="demo.automatic.rules"
    >
      <KitMark name="info" size={mark} ink={tokens.colorAccent} weight={2.1} />
      <PillWords size={15} weight="semibold" ink={tokens.colorAccent} style={styles.shrink}>
        {rules}
      </PillWords>
    </Pressable>
  );
}

/** Read out as it comes, and only where it is the one in front. */
export function CreditsNotice({
  warning,
  heard,
  testID,
}: {
  warning: Warning;
  heard: boolean;
  testID: string;
}) {
  const { title, text } = warningWords(useWords(), warning);
  const words = unbroken(useDayHeld(true)(text, warning.day));
  const [quiet] = useState(!heard);

  return (
    <Notice
      whole
      kind="heed"
      title={title}
      words={words}
      says={text}
      quiet={quiet}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  title: { minHeight: 44, justifyContent: 'center' },
  under: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  underStacked: { flexDirection: 'column', alignItems: 'flex-start', paddingTop: 6 },
  rules: { minHeight: 44, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  locked: { paddingTop: 2 },
  below: { gap: 12, paddingTop: 12 },
  loading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    paddingLeft: 2,
  },
});

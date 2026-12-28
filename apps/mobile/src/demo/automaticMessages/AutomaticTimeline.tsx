import { type RefObject, useImperativeHandle, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { ScreenScroll } from '../../components/Screen.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { useLayerScroll } from '../layerHooks.ts';
import { PillWords, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { HelpLine } from '../writeToGuests/WriteParts.tsx';
import type { Act, Flow } from './automaticFlow.ts';
import { sendTime, warningWords } from './automaticLines.ts';
import { type Warning, warningsOf } from './automaticPaid.ts';
import { type Hold, INK2, NoteLine } from './AutomaticParts.tsx';
import { Rail } from './AutomaticRail.tsx';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

export interface Scroller {
  /** Moves what is under the finger back to where it was, as far as the page goes. */
  by: (down: number) => void;
}

/** Automatic messages: when they go, the way to the delivery rules, and the timeline of what is still to go. */
export function Timeline({
  flow,
  act,
  hold,
  onElse,
  titleRef,
  scroller,
  covered,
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
  size: number;
  inset: { top: number; side: number; foot: number };
}) {
  const speech = useWords();
  const { t } = speech;
  const stacked = useStacked();
  const turning = useMarkSize(18);
  const scroll = useRef<ScrollViewInstance>(null);
  const body = useLayerScroll(scroll, {});
  const { setup } = flow.live;

  useImperativeHandle(scroller, () => ({
    by: (down) => {
      if (Math.abs(down) < 1) return;
      const y = Math.max(0, body.offset.current + down);
      scroll.current?.scrollTo({ y, animated: false });
    },
  }));

  return (
    <ScrollView
      ref={scroll}
      style={styles.grow}
      contentContainerStyle={{
        paddingTop: inset.top,
        paddingHorizontal: inset.side,
        paddingBottom: inset.foot,
      }}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onContentSizeChange={body.laidOut}
      onLayout={() => {
        body.laidOut();
        body.resized();
      }}
      {...body.handlers}
      testID="demo.automatic.timeline"
    >
      <ScreenScroll.Provider value={body.screenScroll}>
        <View style={styles.title}>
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
            <View style={styles.loading} accessible accessibilityState={{ busy: true }}>
              <TurningMark side={turning} />
              <Words size={15} line={1.4} ink={INK2} style={styles.shrink}>
                {t('eventMessages.automatic.loading')}
              </Words>
            </View>
          ) : (
            <Rail flow={flow} act={act} hold={hold} onElse={onElse} />
          )}
        </View>
      </ScreenScroll.Provider>
    </ScrollView>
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
  const [quiet] = useState(!heard);

  return <Notice kind="heed" title={title} words={text} quiet={quiet} testID={testID} />;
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

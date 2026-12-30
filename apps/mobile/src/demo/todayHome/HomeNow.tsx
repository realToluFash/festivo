import { type ReactNode, type Ref, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { useBandNeeds } from '../BandPlace.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { unheard } from './HomeParts.tsx';
import type { Opens } from './homePlaces.ts';
import { PILL, panelFill } from './homeWash.ts';
import { type Panel, shareOf } from './todayHomeRules.ts';
import type { Speech } from './todayHomeSpeech.ts';
import {
  type ArrivedWords,
  type CueWords,
  type PanelWords,
  arrivedWords,
  panelWords,
} from './todayHomeWords.ts';

const ON = tokens.colorInkOnDark;
const RING = { side: 34, thick: 5, faint: 0.3 } as const;
/** With more stops than this a phone leaves their names to the run of show. */
const NAMED_ON_PHONE = 2;
const CUE_LINES = 2;
/** Over the panel's words, with the page's own edge. */
const PILLS_AND_EDGES = 64;

function Pill({
  live = false,
  said,
  children,
}: {
  live?: boolean;
  said?: string;
  children: string;
}) {
  const tall = useMarkSize(26);
  const dot = useMarkSize(7);

  return (
    <View
      style={[styles.pill, { minHeight: tall, borderRadius: tall / 2 }, live && styles.pillLive]}
      accessible
      accessibilityLabel={said ?? children}
    >
      {live && <View style={[styles.liveDot, { width: dot, height: dot }]} />}
      <Words
        size={13}
        line={1.25}
        weight="semibold"
        ink={live ? tokens.colorInk : ON}
        figures
        style={styles.shrink}
      >
        {children}
      </Words>
    </View>
  );
}

function Kicker({ children }: { children: string }) {
  return (
    <Words size={12} weight="bold" ink={ON} tracking={0.06}>
      {children.toLocaleUpperCase()}
    </Words>
  );
}

function BothHours({ cue: { planned, about } }: { cue: CueWords }) {
  return (
    <Words size={14} weight="medium" ink={ON} figures>
      {`${planned} `}
      <Words size={14} weight="bold" ink={ON} figures>
        {about?.replaceAll(' ', '\u00a0')}
      </Words>
    </Words>
  );
}

function Lead({
  words,
  phone,
  asOf,
  titleRef,
}: {
  words: PanelWords;
  phone: boolean;
  asOf: string | null;
  titleRef: Ref<ViewInstance> | undefined;
}) {
  const { fontScale } = useWindowDimensions();
  const wifi = useMarkSize(15);
  const { name, kicker, title, until, lead, ends, status } = words;
  const when =
    until ?? (lead == null || lead.planned != null ? null : { words: lead.when, said: lead.when });

  return (
    <View style={styles.lead}>
      {name != null && (
        <Words size={14} weight="semibold" ink={ON} accessible>
          {name}
        </Words>
      )}
      <View
        ref={titleRef}
        style={styles.title}
        accessible
        accessibilityRole="header"
        accessibilityLabel={[kicker, title].filter((part) => part != null).join(', ')}
      >
        {kicker != null && <Kicker>{kicker}</Kicker>}
        <Wording
          size={phone ? 28 : 30}
          line={1.1}
          weight="bold"
          ink={ON}
          tracking={-0.02}
          {...(phone && fontScale <= 1 && { numberOfLines: CUE_LINES })}
        >
          {title}
        </Wording>
      </View>
      {lead?.planned != null && (
        <View accessible accessibilityLabel={`${lead.planned} ${lead.about}`}>
          <BothHours cue={lead} />
        </View>
      )}
      {(when != null || status != null) && (
        <View style={styles.standing}>
          {when != null && (
            <Words
              size={16}
              weight="semibold"
              ink={ON}
              figures
              accessible
              accessibilityLabel={when.said}
            >
              {when.words}
            </Words>
          )}
          {status != null && <Pill said={status.said}>{status.words}</Pill>}
        </View>
      )}
      {ends != null && (
        <Words size={15} weight="medium" ink={ON} figures accessible>
          {ends}
        </Words>
      )}
      {asOf != null && (
        <View
          style={styles.offline}
          accessible
          accessibilityLabel={asOf}
          testID="demo.todayHome.now.offline"
        >
          <Glyph name="wifiOff" size={wifi} ink={ON} weight={2.4} />
          <Words size={14} weight="semibold" ink={ON} figures style={styles.shrink}>
            {asOf}
          </Words>
        </View>
      )}
    </View>
  );
}

type Stop = PanelWords['stops'][number];

function Dot({ state }: { state: Stop['state'] }) {
  return (
    <View style={styles.dotRoom}>
      <View
        style={[
          styles.dot,
          (state === 'done' || state === 'now') && styles.dotFull,
          state === 'now' && styles.dotNow,
        ]}
      />
    </View>
  );
}

/** The day as it is planned. At the accessibility sizes its stops stand one under the other, each hour beside its name. */
function Strip({ words, phone, heading }: { words: PanelWords; phone: boolean; heading: string }) {
  const big = useStacked();
  const { stops, stopsSaid } = words;
  const named = !phone || stops.length <= NAMED_ON_PHONE;
  const bold = ({ state }: Stop) => state === 'now';

  return (
    <View
      style={styles.strip}
      accessible
      accessibilityLabel={`${heading}. ${stopsSaid}`}
      testID="demo.todayHome.now.strip"
    >
      <Kicker>{heading}</Kicker>
      {big ? (
        stops.map((stop) => (
          <View key={stop.key} style={styles.stopLine}>
            <Dot state={stop.state} />
            <Words
              size={12.5}
              line={1.25}
              weight={bold(stop) ? 'bold' : 'medium'}
              ink={ON}
              figures
              style={styles.shrink}
            >
              {`${stop.time} ${stop.title}`}
            </Words>
          </View>
        ))
      ) : (
        <View style={styles.stops}>
          <View style={styles.line} />
          {stops.map((stop) => (
            <View key={stop.key} style={styles.stop}>
              <Dot state={stop.state} />
              <Words
                size={12.5}
                line={1.2}
                weight={bold(stop) ? 'bold' : 'medium'}
                ink={ON}
                figures
                numberOfLines={1}
              >
                {stop.time}
              </Words>
              {named && (
                <Words
                  size={12.5}
                  line={1.25}
                  weight={bold(stop) ? 'semibold' : 'regular'}
                  ink={ON}
                  numberOfLines={2}
                >
                  {stop.title}
                </Words>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function Ring({ share }: { share: number }) {
  const side = useMarkSize(RING.side);
  const middle = RING.side / 2;
  const reach = middle - RING.thick / 2;
  const round = 2 * Math.PI * reach;

  return (
    <Svg
      width={side}
      height={side}
      viewBox={`0 0 ${RING.side} ${RING.side}`}
      {...unheard}
      testID="demo.todayHome.now.ring"
    >
      <Circle
        cx={middle}
        cy={middle}
        r={reach}
        fill="none"
        stroke={ON}
        strokeOpacity={RING.faint}
        strokeWidth={RING.thick}
      />
      {share > 0 && (
        <Circle
          cx={middle}
          cy={middle}
          r={reach}
          fill="none"
          stroke={ON}
          strokeWidth={RING.thick}
          strokeDasharray={`${round * Math.min(1, share)} ${round}`}
          transform={`rotate(-90 ${middle} ${middle})`}
        />
      )}
    </Svg>
  );
}

function Arrivals({ words, share }: { words: ArrivedWords; share: number | null }) {
  const { count, of, word, said } = words;
  const big = useStacked();
  const alone = share == null;

  return (
    <View
      style={styles.arrivals}
      accessible
      accessibilityLabel={said}
      testID="demo.todayHome.now.arrivals"
    >
      {share != null && <Ring share={share} />}
      <View style={alone && !big ? styles.alone : styles.shrink}>
        <Words size={alone ? 20 : 18} line={1.1} weight="bold" ink={ON} figures>
          {count}
          {of != null && (
            <Words size={18} line={1.1} weight="medium" ink={ON} figures>
              {` ${of}`}
            </Words>
          )}
        </Words>
        <Words size={12.5} line={1.2} weight="medium" ink={ON}>
          {word}
        </Words>
      </View>
    </View>
  );
}

function NextCue({ cue, heading }: { cue: CueWords; heading: string }) {
  const { title, when, planned, about } = cue;
  const heard = planned == null ? when : `${planned} ${about}`;

  return (
    <View
      style={styles.next}
      accessible
      accessibilityLabel={`${heading}, ${title}, ${heard}`}
      testID="demo.todayHome.now.next"
    >
      <Kicker>{heading}</Kicker>
      {planned == null ? (
        <Words size={16} weight="semibold" ink={ON}>
          <Words size={16} weight="bold" ink={ON} figures>
            {when}
          </Words>
          {` ${title}`}
        </Words>
      ) : (
        <>
          <Words size={19} line={1.25} weight="bold" ink={ON}>
            {title}
          </Words>
          <BothHours cue={cue} />
        </>
      )}
    </View>
  );
}

/** What is on: the event that started first, in its own colours. */
export function HomeNow({
  panel,
  now,
  phone,
  asOf,
  speech,
  opens,
  ref,
}: {
  panel: Panel;
  now: Date;
  phone: boolean;
  asOf: string | null;
  speech: Speech;
  opens: Opens;
  ref?: Ref<ViewInstance>;
}) {
  const big = useStacked();
  const [needs, setNeeds] = useState<number | null>(null);
  useBandNeeds(needs);
  const arrow = useMarkSize(17);
  const words = panelWords(panel, now, speech);
  const { event, arrivals, leads } = panel;
  const beside = !phone && !big;
  const place = [words.dayOf, phone && words.dayOf != null ? null : words.place]
    .filter((part) => part != null)
    .join(' · ');

  const lead = (
    <View onLayout={({ nativeEvent }) => setNeeds(nativeEvent.layout.height + PILLS_AND_EDGES)}>
      <Lead words={words} phone={phone} asOf={asOf} titleRef={ref} />
    </View>
  );
  const strip = words.stops.length > 0 && (
    <Strip words={words} phone={phone} heading={speech.story('planned')} />
  );
  const next = (words.next != null || arrivals != null) && (
    <View
      style={[
        styles.nextRow,
        words.next?.planned != null && styles.nextTight,
        big && styles.nextStacked,
      ]}
    >
      {words.next == null ? (
        !big && <View style={styles.next} />
      ) : (
        <NextCue cue={words.next} heading={speech.t('runView.next')} />
      )}
      {arrivals != null && (
        <Arrivals words={arrivedWords(arrivals, speech)} share={shareOf(arrivals)} />
      )}
    </View>
  );
  const button: ReactNode = (
    <Pressable
      ref={opens.from('now')}
      onPress={() => (leads.kind === 'event' ? opens.event : opens.run)(event, 'now')}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={words.opens}
      testID="demo.todayHome.now.open"
    >
      <Words size={16} line={1.2} weight="semibold" style={styles.shrink}>
        {words.opens}
      </Words>
      <Glyph name="arrow" size={arrow} ink={tokens.colorInk} weight={2.2} />
    </Pressable>
  );

  return (
    <View style={styles.shadow} testID="demo.todayHome.now">
      <View
        style={[
          styles.panel,
          phone ? styles.phone : styles.wide,
          panelFill(event.now ?? event.colours),
        ]}
      >
        <View style={styles.pills}>
          <Pill live>{words.live}</Pill>
          {place !== '' && <Pill>{place}</Pill>}
        </View>
        {beside ? (
          <>
            <View style={styles.beside}>
              <View style={styles.grow}>{lead}</View>
              <View style={[styles.end, words.next?.planned != null && styles.endWide]}>
                {next}
                {button}
              </View>
            </View>
            {strip}
          </>
        ) : (
          <>
            {lead}
            {strip}
            {next}
            {button}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  shadow: { borderRadius: BOARD.radiusCover, boxShadow: BOARD.coverShadow },
  panel: { borderRadius: BOARD.radiusCover, overflow: 'hidden' },
  phone: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  wide: {
    gap: tokens.spacePillEnd,
    paddingVertical: tokens.spaceXxl,
    paddingHorizontal: tokens.space4xl,
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  pill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceMd,
    backgroundColor: `rgba(255, 255, 255, ${PILL})`,
  },
  pillLive: { backgroundColor: tokens.colorCard },
  liveDot: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorBroken },
  lead: { gap: tokens.spaceXxs, minWidth: 0 },
  title: { gap: tokens.spaceXxs },
  standing: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  offline: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  strip: { gap: tokens.spaceXs },
  stops: { flexDirection: 'row', gap: tokens.spaceXs },
  line: {
    position: 'absolute',
    left: 4,
    right: '12%',
    top: 6,
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  stop: { flex: 1, minWidth: 0, gap: 5 },
  stopLine: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  dotRoom: { height: 14, minWidth: 8, justifyContent: 'center' },
  dot: { width: 8, height: 8, borderWidth: 2, borderColor: ON, borderRadius: 4 },
  dotFull: { backgroundColor: ON },
  dotNow: {
    width: 14,
    height: 14,
    borderRadius: 7,
    boxShadow: '0 0 0 4px rgba(255, 255, 255, 0.3)',
  },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  nextTight: { gap: tokens.spaceSm },
  nextStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  next: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 1 },
  arrivals: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  alone: { alignItems: 'flex-end' },
  beside: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.space4xl },
  end: { width: 320, gap: tokens.spaceLg },
  endWide: { width: 332 },
  button: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
  },
});

import { type Ref, useState } from 'react';
import {
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Glyph } from '../../components/Glyph.tsx';
import { TitleCap } from '../../components/Text.tsx';
import { CappedWholeWords, usePageTitleDrawn } from '../../components/Title.tsx';
import type { CoverLayout } from '../../components/TodayCover.tsx';
import { titleSize } from '../../layout/textSize.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { useBandNeeds } from '../BandPlace.tsx';
import { cardShadeFill } from '../eventsHome/cardWash.ts';
import { across as washed } from '../todayHome/homeWash.ts';
import { useLaid } from '../useLaid.ts';
import { DotKept } from './DotKept.tsx';
import { useMarkSize, useTextScale, Words } from './StageMarks.tsx';
import { COVER_NAME, COVER_TOP, NAME_AS_TITLE, coverName, onOneLine } from './overviewStagesFit.ts';
import { coverIsStacked } from './overviewStagesRules.ts';
import type { Pill, PillMark, StageSample } from './overviewStagesSample.ts';
import { BOARD } from './overviewStagesTokens.ts';

const SHAPES = {
  tall: [
    { right: -34, bottom: -50, width: 124, height: 124, round: 62, sun: true, seen: 0.9 },
    { right: 84, bottom: 0, width: 46, height: 23, flatSide: 'foot', seen: 0.95 },
    { right: -20, top: -26, width: 58, height: 58, round: 29, seen: 0.75 },
  ],
  day: [
    { right: -38, top: -40, width: 72, height: 72, round: 36, sun: true, seen: 0.9 },
    { right: -26, bottom: -34, width: 52, height: 52, round: 26, seen: 0.75 },
  ],
  across: [
    { right: -20, top: -46, width: 120, height: 120, round: 60, sun: true, seen: 0.9 },
    { right: 86, top: 20, width: 44, height: 22, flatSide: 'top', seen: 0.95 },
    { right: 150, top: 52, width: 9, height: 36, round: 5, bar: true, seen: 0.8 },
    { right: 40, bottom: -30, width: 70, height: 70, round: 35, seen: 0.75 },
  ],
} as const satisfies Record<string, readonly Shape[]>;

interface Shape {
  right: number;
  top?: number;
  bottom?: number;
  width: number;
  height: number;
  round?: number;
  flatSide?: 'foot' | 'top';
  sun?: boolean;
  bar?: boolean;
  seen: number;
}

function shapeStyle({ round, flatSide, sun, bar, seen, ...box }: Shape): ViewStyle {
  return {
    ...box,
    position: 'absolute',
    opacity: seen,
    backgroundColor:
      bar === true ? tokens.colorInkOnDark : sun === true ? BOARD.colorSun : BOARD.colorRose,
    ...(round != null && { borderRadius: round }),
    ...(flatSide === 'foot' && { borderTopLeftRadius: 23, borderTopRightRadius: 23 }),
    ...(flatSide === 'top' && { borderBottomLeftRadius: 22, borderBottomRightRadius: 22 }),
    ...(bar === true && { transform: [{ rotate: '24deg' }] }),
  };
}

/** The shapes behind a cover's words, under the shade that keeps the words clear of them. */
export function CoverShapes({
  look,
  shade,
}: {
  look: keyof typeof SHAPES;
  /** A shade of its own, for colours the drawn one leaves white unread on. */
  shade?: string;
}) {
  return (
    <>
      {SHAPES[look].map((shape, index) => (
        <View key={index} style={shapeStyle(shape)} />
      ))}
      <View
        style={[
          styles.shade,
          look === 'across' && styles.shadeAcross,
          shade != null && { backgroundImage: shade },
        ]}
      />
    </>
  );
}

const ON_COVER = tokens.colorInkOnDark;

/** The cover says the whole name, however long: nothing is cut. A phone on the day keeps to the name and its status; date, time and venue are a press away, in About this event. */
export function StageCover({
  event,
  layout,
  access = null,
  statusRef,
}: {
  event: StageSample;
  layout: CoverLayout;
  /** What somebody with access to this event alone may do on it, and until when. */
  access?: string | null;
  /** Where the event stands, for a screen reader's focus once that has changed. */
  statusRef?: Ref<ViewInstance>;
}) {
  const scale = useTextScale();
  const stacked = coverIsStacked(scale);
  const phone = layout === 'phone';
  const across = layout === 'landscape' && !stacked;
  const day = event.stage === 'day';
  const when = event.when.split(' · ');
  const place = [when.join(onOneLine(' · ')), event.venue]
    .filter((part) => part != null)
    .join(' · ');
  const asTitle = useAccessibilitySizes();
  const { fontScale } = useWindowDimensions();
  const drawn = usePageTitleDrawn();
  const [room, setRoom] = useState(0);
  const [laid, onLaid] = useLaid<'words' | 'stands' | 'across'>();
  useBandNeeds(
    across
      ? (laid.across?.height ?? null)
      : laid.words == null || laid.stands == null
        ? null
        : laid.stands.y + laid.stands.height - laid.words.y,
  );
  const name = asTitle ? (
    <TitleCap.Provider value={titleSize(NAME_AS_TITLE, fontScale)}>
      <CappedWholeWords
        size={NAME_AS_TITLE}
        room={room}
        breakAfterHyphens
        line={1.15}
        weight="bold"
        onDrawn={drawn}
        accessible
        accessibilityRole="header"
        style={styles.nameAsTitle}
      >
        {event.name}
      </CappedWholeWords>
    </TitleCap.Provider>
  ) : (
    <Words
      size={across ? 26 : coverName(scale)}
      line={COVER_NAME.line}
      weight="bold"
      ink={ON_COVER}
      tracking={-0.02}
      accessible
      accessibilityRole="header"
      style={across && styles.grow}
    >
      {event.name}
    </Words>
  );
  const pills = (
    <View
      style={[styles.pills, across && styles.pillsAcross]}
      onLayout={onLaid('stands')}
      testID="demo.overviewStages.cover.stands"
    >
      {event.pills.map((pill, index) => (
        <CoverPill key={pill.word} pill={pill} {...(index === 0 && { ref: statusRef })} />
      ))}
      {event.asOf != null && (
        <Words
          size={13}
          weight="medium"
          ink={ON_COVER}
          figures
          accessible
          style={phone ? styles.asOfEnd : styles.asOf}
        >
          {`As of ${event.asOf}`}
        </Words>
      )}
    </View>
  );
  const may = access != null && (
    <Words
      size={phone ? 15 : 16}
      weight="semibold"
      ink={ON_COVER}
      accessible
      style={across && styles.clear}
      testID="demo.overviewStages.cover.access"
    >
      {access}
    </Words>
  );
  const where = (
    <Words size={16} weight="medium" ink={ON_COVER} accessible style={across && styles.clear}>
      {place}
    </Words>
  );

  return (
    <View style={styles.shadow}>
      <View
        style={[
          styles.cover,
          phone ? (day ? styles.phoneDay : styles.phone) : across ? styles.across : styles.upright,
          !phone && !across && day && styles.uprightDay,
          event.colours != null && washed(event.colours),
        ]}
        testID="demo.overviewStages.cover"
      >
        <CoverShapes
          look={across ? 'across' : phone && day ? 'day' : 'tall'}
          {...(event.colours != null && { shade: cardShadeFill(event.colours) })}
        />
        {across ? (
          <>
            <View
              style={[styles.lineAcross, styles.clear]}
              onLayout={onLaid('across')}
              testID="demo.overviewStages.cover.across"
            >
              {name}
              {pills}
            </View>
            {where}
            {may}
          </>
        ) : (
          <>
            <View
              style={styles.words}
              onLayout={(event) => {
                setRoom(event.nativeEvent.layout.width);
                onLaid('words')(event);
              }}
              testID="demo.overviewStages.cover.words"
            >
              {name}
              {phone && !day && (
                <>
                  <DotKept facts={when} room={room} size={15} weight="semibold" ink={ON_COVER} />
                  {event.venue != null && (
                    <Words size={15} ink={ON_COVER} accessible>
                      {event.venue}
                    </Words>
                  )}
                </>
              )}
              {!phone && where}
              {may}
            </View>
            {pills}
          </>
        )}
      </View>
    </View>
  );
}

function CoverPill({ pill, ref }: { pill: Pill; ref?: Ref<ViewInstance> | undefined }) {
  return (
    <View ref={ref} style={styles.pill} accessible accessibilityLabel={pill.word}>
      {pill.mark != null && <CoverMark mark={pill.mark} />}
      <Words size={13} line={1.2} weight="semibold" ink={ON_COVER}>
        {pill.word}
      </Words>
    </View>
  );
}

function CoverMark({ mark }: { mark: PillMark }) {
  const dot = useMarkSize(9);
  const ring = useMarkSize(10);
  const tick = useMarkSize(12);

  if (mark === 'finished') return <Glyph name="tick" size={tick} ink={ON_COVER} weight={3.2} />;
  if (mark === 'calledOff') return <Glyph name="x" size={tick} ink={ON_COVER} weight={3.2} />;
  if (mark === 'paused') return <Glyph name="pause" size={tick} ink={ON_COVER} weight={4} />;
  if (mark === 'draft')
    return (
      <Svg width={ring} height={ring} viewBox="0 0 10 10">
        <Circle
          cx={5}
          cy={5}
          r={4}
          fill="none"
          stroke={ON_COVER}
          strokeWidth={2}
          strokeDasharray="3 2.03"
        />
      </Svg>
    );

  return (
    <View
      style={[
        styles.dot,
        { width: dot, height: dot, borderRadius: dot / 2 },
        mark === 'now' && styles.now,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  nameAsTitle: { color: ON_COVER, letterSpacing: NAME_AS_TITLE * -0.02 },
  shadow: { borderRadius: BOARD.radiusCover, boxShadow: BOARD.coverShadow },
  cover: {
    borderRadius: BOARD.radiusCover,
    overflow: 'hidden',
    backgroundColor: tokens.coverParty,
    backgroundImage: BOARD.coverFill,
  },
  phone: { paddingVertical: COVER_TOP, paddingHorizontal: 18, gap: tokens.spaceLg },
  phoneDay: { paddingVertical: tokens.spacePillEnd, paddingHorizontal: 18, gap: tokens.spaceMd },
  upright: {
    paddingVertical: tokens.spaceXl,
    paddingHorizontal: tokens.space3xl,
    gap: tokens.spaceLg,
  },
  uprightDay: { gap: tokens.spaceMd },
  across: {
    minHeight: 92,
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 18,
    paddingHorizontal: tokens.space3xl,
  },
  lineAcross: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxl },
  clear: { marginRight: 150 },
  shade: { ...StyleSheet.absoluteFill, backgroundImage: BOARD.coverShade },
  shadeAcross: { backgroundImage: BOARD.coverShadeAcross },
  words: { gap: tokens.spaceHair },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  pillsAcross: { flexShrink: 0, flexWrap: 'nowrap' },
  pill: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 9,
    paddingRight: 11,
    borderRadius: tokens.spacePillEnd,
    backgroundColor: BOARD.colorCoverPill,
  },
  asOfEnd: { marginLeft: 'auto' },
  asOf: { marginLeft: tokens.spaceXs },
  dot: { backgroundColor: ON_COVER },
  now: { boxShadow: `0 0 0 3px ${BOARD.colorNowRing}` },
});

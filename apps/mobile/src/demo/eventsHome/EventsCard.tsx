import { wallDay } from '@soirely/domain';
import { StyleSheet, View } from 'react-native';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { CoverShapes } from '../overviewStages/StageCover.tsx';
import {
  AtFirstLine,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useWidths } from '../overviewStages/useWidths.ts';
import { Pressable } from '../pressedRow.tsx';
import { across } from '../todayHome/HomeParts.tsx';
import { PILL } from '../todayHome/homeWash.ts';
import { type Speech, dayInTwo } from '../todayHome/todayHomeSpeech.ts';
import { Wording } from '../WholeLine.tsx';
import { cardShadeFill } from './cardWash.ts';
import { CueLines } from './EventsCue.tsx';
import { EventFigures } from './EventsFigures.tsx';
import { type Cue, type Figures, type Listed, type Step, tileDays } from './eventsHomeRules.ts';
import {
  type Tag,
  cardTags,
  daysWords,
  guideWords,
  nextWords,
  placeWords,
} from './eventsHomeWords.ts';
import type { Goes } from './eventsPlaces.ts';
import { WhitePill, wordsHeld } from './EventsParts.tsx';

const ON = tokens.colorInkOnDark;
/** The tiles only repeat the dates, so they stop growing here. */
const DAY_TEXT = 1.35;
const COLUMN_LEAST = 150;

function TagPill({ tag: { kind, words } }: { tag: Tag }) {
  const live = kind === 'live';
  const big = useStacked();
  const tall = useMarkSize(26);
  const dot = useMarkSize(7);

  return (
    <View
      style={[
        styles.pill,
        big && styles.fromTop,
        { minHeight: tall, borderRadius: tall / 2 },
        live && styles.pillLive,
      ]}
      accessible
      accessibilityLabel={words}
    >
      {live && (
        <AtFirstLine on={big} words={13} line={1.25} mark={dot}>
          <View style={[styles.liveDot, { width: dot, height: dot }]} />
        </AtFirstLine>
      )}
      <Words
        size={13}
        line={1.25}
        weight="semibold"
        ink={live ? tokens.colorInk : ON}
        figures
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

function OwnerPill({ glyph, children }: { glyph: GlyphName; children: string }) {
  const big = useStacked();
  const mark = useMarkSize(13);
  const tall = useMarkSize(24);

  return (
    <View style={[styles.owner, big && styles.fromTop, { minHeight: tall }]}>
      <AtFirstLine on={big} words={12.5} line={1.25} mark={mark}>
        <Glyph name={glyph} size={mark} ink={ON} weight={2.4} />
      </AtFirstLine>
      <PillWords size={12.5} line={1.25} weight="semibold" ink={ON} style={styles.shrink}>
        {children}
      </PillWords>
    </View>
  );
}

/** The event's days as tiles, which repeat its dates and are not read aloud; today's is white. */
function DayTiles({ event, now, speech }: { event: Listed; now: Date; speech: Speech }) {
  const wide = useMarkSize(46);
  const tall = useMarkSize(50);
  const today = wallDay(now, event.zone);
  const days = tileDays(event);

  return (
    <View
      style={styles.days}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="demo.eventsHome.card.days"
    >
      {days.map((day) => {
        const on = day === today;

        return (
          <View
            key={day}
            style={[styles.day, { minWidth: wide, minHeight: tall }, on && styles.dayOn]}
            {...(on && { testID: 'demo.eventsHome.card.today' })}
          >
            <Words
              size={12}
              line={1.1}
              weight="semibold"
              ink={on ? tokens.colorInkSecondary : ON}
              maxFontSizeMultiplier={DAY_TEXT}
            >
              {dayInTwo(day, speech)[0]}
            </Words>
            <Words
              size={17}
              line={1.1}
              weight="bold"
              ink={on ? tokens.colorInk : ON}
              figures
              maxFontSizeMultiplier={DAY_TEXT}
            >
              {String(Number(day.slice(-2)))}
            </Words>
          </View>
        );
      })}
    </View>
  );
}

/** What it waits for beside its button, or over it where the button would leave the words too narrow a column. */
function Guide({
  event,
  step,
  speech,
  goes,
}: {
  event: Listed;
  step: Exclude<Step, { kind: 'next' }>;
  speech: Speech;
  goes: Goes;
}) {
  const big = useStacked();
  const { widths, onWidth } = useWidths();
  const { line, action } = guideWords(step, speech);
  const { row, act } = widths;
  const narrow = row != null && act != null && row - act - tokens.spaceLg < COLUMN_LEAST;
  const under = big || (action != null && narrow);

  return (
    <View
      style={[styles.foot, styles.guide, under && styles.guideStacked]}
      onLayout={onWidth('row')}
      testID="demo.eventsHome.card.guide"
    >
      <Words
        size={14.5}
        line={1.4}
        weight="medium"
        ink={ON}
        accessible
        style={under ? null : styles.grow}
        testID="demo.eventsHome.card.step"
      >
        {line}
      </Words>
      {action != null && (
        <View style={styles.whole} onLayout={onWidth('act')} testID="demo.eventsHome.card.acts">
          <WhitePill
            ref={goes.from(`act.${event.id}`)}
            label={action}
            says={`${action}, ${event.name}`}
            onPress={() => goes.step(event, step, `act.${event.id}`)}
            testID="demo.eventsHome.card.act"
          />
        </View>
      )}
    </View>
  );
}

function Foot({
  event,
  step,
  cue,
  cueOld,
  now,
  speech,
  goes,
}: {
  event: Listed;
  step: Step | null;
  cue: Cue | null;
  cueOld: number | null;
  now: Date;
  speech: Speech;
  goes: Goes;
}) {
  const { t } = speech;
  if (cue != null)
    return (
      <View style={styles.foot}>
        <CueLines {...{ cue, event, now, speech }} asOf={cueOld} look="card" />
      </View>
    );
  if (step == null) return null;
  if (step.kind !== 'next') return <Guide {...{ event, step, speech, goes }} />;
  const { title, when } = nextWords(event, step, now, speech);
  const owned = step.next.of === 'due' && step.next.yours;
  const [you, late] = [t('timeline.owner_you'), t('timeline.overdue')];

  return (
    <View
      style={[styles.foot, styles.next]}
      accessible
      accessibilityLabel={[...(owned ? [you] : []), ...(step.late ? [late] : []), title, when].join(
        '. ',
      )}
      testID="demo.eventsHome.card.step"
    >
      {(owned || step.late) && (
        <View style={styles.owners}>
          {owned && <OwnerPill glyph="user">{you}</OwnerPill>}
          {step.late && <OwnerPill glyph="warn">{late}</OwnerPill>}
        </View>
      )}
      <Wording size={15.5} weight="bold" ink={ON} figures>
        {title}
      </Wording>
      <Words size={13.5} line={1.35} weight="medium" ink={ON} figures>
        {when}
      </Words>
    </View>
  );
}

export interface OnPage {
  step: Step | null;
  cue: Cue | null;
  /** When the cue's programme was last read, once that is said. */
  cueOld: number | null;
  figures: Figures | null;
  /** When the arrivals were last read, while they are kept ones. */
  countOld: number | null;
}

/** The first event of Upcoming and of Drafts, on its own colours: where it stands, when and where it is, its days, and its one step or what it has on now. */
export function EventsCard({
  event,
  on: { step, cue, cueOld, figures, countOld },
  now,
  wide,
  speech,
  goes,
}: {
  event: Listed;
  on: OnPage;
  now: Date;
  wide: boolean;
  speech: Speech;
  goes: Goes;
}) {
  const big = useStacked();
  const key = `event.${event.id}`;
  const [days, place] = [daysWords(event, now, speech), placeWords(event, speech)];
  const tiled = tileDays(event).length > 0;
  const beside = wide && !big && tiled;
  const tiles = tiled && <DayTiles {...{ event, now, speech }} />;
  const name = (
    <Pressable
      ref={goes.from(key)}
      onPress={() => goes.event(event, key)}
      style={({ pressed }) => [styles.name, beside && styles.grow, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${event.name}, ${days}, ${place}`}
      testID="demo.eventsHome.card.open"
    >
      <Wording size={24} line={1.2} weight="bold" ink={ON} tracking={-0.01}>
        {event.name}
      </Wording>
      <Words size={14.5} line={1.4} weight="medium" ink={ON} figures>
        {wordsHeld(`${days} · ${place}`)}
      </Words>
    </Pressable>
  );

  return (
    <View testID="demo.eventsHome.lead">
      <View style={styles.shadow}>
        <View
          style={[styles.card, wide ? styles.wide : styles.phone, across(event.colours)]}
          testID={`demo.eventsHome.card.${event.id}`}
        >
          <CoverShapes look="day" shade={cardShadeFill(event.colours)} />
          <View style={styles.pills}>
            {cardTags(event, now, speech).map((tag) => (
              <TagPill key={tag.words} tag={tag} />
            ))}
          </View>
          {beside ? (
            <View style={styles.beside}>
              {name}
              {tiles}
            </View>
          ) : (
            <>
              {name}
              {tiles !== false && <View style={styles.under}>{tiles}</View>}
            </>
          )}
          <Foot {...{ event, step, cue, cueOld, now, speech, goes }} />
        </View>
      </View>
      {figures != null && (
        <EventFigures {...{ event, figures, now, speech, goes }} old={countOld} inset={0} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  whole: { maxWidth: '100%' },
  pressed: { opacity: tokens.opacityPressed },
  fromTop: { alignItems: 'flex-start' },
  shadow: { borderRadius: BOARD.radiusCover, boxShadow: BOARD.coverShadow },
  card: { minHeight: 200, gap: 5, borderRadius: BOARD.radiusCover, overflow: 'hidden' },
  phone: { paddingVertical: tokens.spaceXl, paddingHorizontal: 18 },
  wide: { paddingVertical: 18, paddingHorizontal: tokens.space3xl },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceXs,
    marginBottom: tokens.spaceXxs,
  },
  pill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceHair,
    paddingHorizontal: tokens.spaceMd,
    backgroundColor: `rgba(255, 255, 255, ${PILL})`,
  },
  pillLive: { backgroundColor: tokens.colorCard },
  liveDot: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorBroken },
  name: { minHeight: tokens.sizeHit, justifyContent: 'center', gap: 3 },
  beside: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxl },
  under: { marginTop: tokens.spaceXs },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  day: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingHorizontal: tokens.spaceXxs,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  dayOn: { backgroundColor: tokens.colorCard },
  foot: { marginTop: 'auto', paddingTop: tokens.spacePillEnd },
  next: { gap: 1 },
  guide: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  guideStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  owners: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceXs,
    marginBottom: tokens.spaceXxs,
  },
  owner: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 7,
    paddingRight: 9,
    borderRadius: 12,
    backgroundColor: `rgba(255, 255, 255, ${PILL})`,
  },
});

import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  Chevron,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { EventMark, StatePill } from '../todayHome/HomeParts.tsx';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import { Wording } from '../WholeLine.tsx';
import type { OnPage } from './EventsCard.tsx';
import { CueLines } from './EventsCue.tsx';
import { EventFigures } from './EventsFigures.tsx';
import { type Listed, type Step, type Tab, piecesOf } from './eventsHomeRules.ts';
import {
  TAB_WORDS,
  awayWords,
  daysWords,
  guideWords,
  nextWords,
  opensInWords,
  placeWords,
  tagOf,
} from './eventsHomeWords.ts';
import type { Goes } from './eventsPlaces.ts';
import { RowsCard, TextAction, useWidest, wordsHeld } from './EventsParts.tsx';

/** The event's mark and the gap after it, under which its step and its guests start. */
const INSET = 60;
const NAME = 16;
const TONE = { live: 'live', stage: 'soon', plain: 'plain' } as const;

function StepLine({
  event,
  step,
  now,
  wide,
  speech,
  goes,
}: {
  event: Listed;
  step: Step;
  now: Date;
  wide: boolean;
  speech: Speech;
  goes: Goes;
}) {
  const big = useStacked();
  const [clock, user, arrow] = [useMarkSize(14), useMarkSize(15), useMarkSize(14)];
  const key = `act.${event.id}`;
  const testID = `demo.eventsHome.step.${event.id}`;
  if (step.kind !== 'next') {
    const { line, action } = guideWords(step, speech);
    const beside = wide && !big;

    return (
      <View
        style={[
          styles.guide,
          !beside && styles.stacked,
          action == null && styles.guideAlone,
          { paddingLeft: big ? 0 : INSET },
        ]}
      >
        <Words
          size={13.5}
          line={1.4}
          weight="medium"
          ink={tokens.colorInkSecondary}
          accessible
          style={beside && styles.guideWords}
          testID={testID}
        >
          {line}
        </Words>
        {action != null && (
          <TextAction
            ref={goes.from(key)}
            label={action}
            says={`${action}, ${event.name}`}
            size={14.5}
            onPress={() => goes.step(event, step, key)}
            testID={`${testID}.act`}
          />
        )}
      </View>
    );
  }
  const { row } = nextWords(event, step, now, speech);
  const links = step.acts && step.next.of === 'due' && step.next.yours;
  const late = step.late ? speech.t('timeline.overdue') : null;

  return (
    <View style={[styles.next, { paddingLeft: big ? 0 : INSET }]}>
      {late != null && (
        <View style={styles.late} accessible accessibilityLabel={late}>
          <StatePill tone="soon">{late}</StatePill>
        </View>
      )}
      {links ? (
        <Pressable
          ref={goes.from(key)}
          onPress={() => goes.step(event, step, key)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          accessible
          accessibilityRole="button"
          accessibilityLabel={opensInWords(row, event)}
          testID={testID}
        >
          <AtFirstLine on words={14.5} mark={user}>
            <Glyph name="user" size={user} ink={tokens.colorAccent} weight={2.3} />
          </AtFirstLine>
          <Words
            size={14.5}
            weight="semibold"
            ink={tokens.colorAccent}
            figures
            style={styles.shrink}
          >
            {`${wordsHeld(row)}\u00a0`}
            <View style={[styles.after, { width: arrow, height: arrow }]}>
              <Glyph name="arrow" size={arrow} ink={tokens.colorAccent} weight={2.4} />
            </View>
          </Words>
        </Pressable>
      ) : (
        <View
          style={[styles.plain, late != null && styles.underLate]}
          accessible
          accessibilityLabel={row}
          testID={testID}
        >
          <AtFirstLine on words={13.5} line={1.35} mark={clock}>
            <Glyph name="clock" size={clock} ink={tokens.colorInkSecondary} weight={2.2} />
          </AtFirstLine>
          <Words
            size={13.5}
            line={1.35}
            weight="medium"
            ink={tokens.colorInkSecondary}
            figures
            style={styles.shrink}
          >
            {wordsHeld(row)}
          </Words>
        </View>
      )}
    </View>
  );
}

/** A name with what a search found in it in bold. Its longest word steps it down rather than break. */
function FoundName({ name, query }: { name: string; query: string }) {
  const big = useStacked();
  const [room, setRoom] = useState(0);
  const words = name.split(' ');
  const { widest, measure } = useWidest(words, NAME, 'bold');
  const size = big && room > 0 && widest != null && widest > room ? (NAME * room) / widest : NAME;

  return (
    <View
      style={big ? styles.whole : styles.shrink}
      onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
    >
      {big && measure}
      <Words size={size} weight="medium">
        {piecesOf(name, query).map(({ words: piece, match }, index) =>
          match ? (
            <Words key={index} size={size} weight="bold">
              {piece}
            </Words>
          ) : (
            piece
          ),
        )}
      </Words>
    </View>
  );
}

export function EventsRow({
  event,
  on: { step, cue, cueOld, figures, countOld },
  among,
  query = null,
  now,
  wide,
  speech,
  goes,
}: {
  event: Listed;
  on: OnPage;
  among: 'tab' | 'results';
  /** The search it answers, whose matches are in bold. */
  query?: string | null;
  now: Date;
  wide: boolean;
  speech: Speech;
  goes: Goes;
}) {
  const big = useStacked();
  const mark = useMarkSize(48);
  const whole = useWholeRow();
  const key = `event.${event.id}`;
  const [days, place] = [daysWords(event, now, speech), placeWords(event, speech)];
  const away = wide ? awayWords(event, now, speech) : null;
  const tag = tagOf(event, among, speech);
  const more = cue != null || step != null || figures != null;
  const { venue } = event;
  const inset = big ? 0 : INSET;

  return (
    <View ref={whole} collapsable={false} testID={`demo.eventsHome.row.${event.id}`}>
      <Pressable
        ref={goes.from(key)}
        onPress={() => goes.event(event, key)}
        style={({ pressed }) => [
          styles.row,
          big && styles.fromTop,
          more && styles.rowMore,
          pressed && styles.pressed,
        ]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={[event.name, tag?.words, days, place, away]
          .filter((part) => part != null)
          .join(', ')}
        testID={`demo.eventsHome.row.${event.id}.open`}
      >
        <AtFirstLine on={big} words={NAME} mark={mark}>
          <EventMark event={event} side={48} round={14} />
        </AtFirstLine>
        <View style={styles.words}>
          <View style={[styles.named, big && styles.stacked]}>
            {query == null ? (
              <Wording size={NAME} weight="semibold" {...(!big && { style: styles.shrink })}>
                {event.name}
              </Wording>
            ) : (
              <FoundName name={event.name} query={query} />
            )}
            {tag != null && <StatePill tone={TONE[tag.kind]}>{tag.words}</StatePill>}
          </View>
          <Words size={13.5} line={1.4} ink={tokens.colorInkSecondary}>
            {query == null ? (
              wordsHeld(days)
            ) : (
              <Words size={13.5} line={1.4} weight="semibold">
                {wordsHeld(days)}
              </Words>
            )}
            {'\u00a0· '}
            {query == null || venue == null
              ? place
              : piecesOf(venue, query).map(({ words, match }, index) =>
                  match ? (
                    <Words
                      key={index}
                      size={13.5}
                      line={1.4}
                      weight="bold"
                      ink={tokens.colorInkSecondary}
                    >
                      {words}
                    </Words>
                  ) : (
                    words
                  ),
                )}
            {query != null && venue != null && place.slice(venue.length)}
          </Words>
          {big && away != null && <Away words={away} />}
        </View>
        {!big && away != null && <Away words={away} />}
        {!big && <Chevron />}
      </Pressable>
      {cue != null ? (
        <View style={[{ paddingLeft: inset }, figures == null && styles.lastLine]}>
          <CueLines {...{ cue, event, now, speech }} asOf={cueOld} look="row" />
        </View>
      ) : (
        step != null && <StepLine {...{ event, step, now, wide, speech, goes }} />
      )}
      {figures != null && (
        <EventFigures {...{ event, figures, now, speech, goes, inset }} old={countOld} />
      )}
    </View>
  );
}

function Away({ words }: { words: string }) {
  return (
    <Words size={14} weight="medium" ink={tokens.colorInkSecondary} figures>
      {words}
    </Words>
  );
}

/** A group of results under the tab they belong to, with how many there are. */
export function ResultsGroup({
  tab,
  events,
  speech,
  children,
}: {
  tab: Tab;
  events: readonly Listed[];
  speech: Speech;
  children: (event: Listed) => ReactNode;
}) {
  const name = speech.t(TAB_WORDS[tab]);

  return (
    <View testID={`demo.eventsHome.group.${tab}`}>
      <View
        style={styles.group}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${name}, ${events.length}`}
      >
        <Words size={15} weight="bold">
          {name}
        </Words>
        <Words size={14} weight="semibold" ink={tokens.colorInkSecondary} figures>
          {String(events.length)}
        </Words>
      </View>
      <RowsCard items={events}>{children}</RowsCard>
    </View>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  whole: { width: '100%' },
  pressed: { opacity: tokens.opacityPressed },
  fromTop: { alignItems: 'flex-start' },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  rowMore: { paddingBottom: tokens.spaceXxs },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  named: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: tokens.spaceXxs,
    columnGap: tokens.spaceSm,
  },
  lastLine: { paddingBottom: tokens.spaceLg },
  plain: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    paddingBottom: tokens.spaceLg,
  },
  underLate: { paddingTop: tokens.spaceXs },
  next: { alignItems: 'flex-start' },
  late: { maxWidth: '100%', paddingTop: tokens.spaceHair },
  link: {
    minHeight: tokens.sizeHit,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    paddingVertical: 11,
  },
  /** Drawn 2 under the line the words stand on. */
  after: { transform: [{ translateY: 2 }] },
  guide: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spaceXl,
  },
  guideAlone: { paddingBottom: tokens.spaceLg },
  guideWords: { flex: 1, minWidth: 0 },
  group: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXxs,
    paddingBottom: tokens.spaceXs,
  },
});

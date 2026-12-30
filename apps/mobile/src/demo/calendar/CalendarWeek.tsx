import { memo } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { BOARD, jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Fixed, INK, KindMark, PhaseMark, unheard, washed } from './CalendarMarks.tsx';
import { type Speech, cellAloud, monthOverFirst, numberSaid, phaseSaid } from './calendarSpeech.ts';
import { type Phase, countsOf, lateBy, phaseOf } from './dayRules.ts';
import type { Bar, CellLine, CellPlan, Entry, MonthLook, WeekPlan } from './weekRules.ts';

export interface WeekSkin {
  look: MonthLook;
  /** An iPad's cells are wide enough to name what the month counts. */
  wide: boolean;
  big: boolean;
}

const SEVENTH = 100 / 7;
/** A phone narrower than this has its counts closer together, so that two stay in a cell. */
const ROOMY = 390;
const at = (column: number) => `${column * SEVENTH}%` as const;

/** From a cell's edge to its number, and on to the words under it. */
const numberInset = ({ wide, big }: WeekSkin) => (wide && !big ? 6 : 4);
const lineInset = (skin: WeekSkin) => numberInset(skin) + (skin.wide || skin.big ? 4 : 2);

const OVER: readonly Phase[] = ['finished', 'calledOff'];

/** A booking's name on its bar with the state it is in: first where a phone may cut the name, else after it. */
function barSaid({ event, from, to }: Bar, phase: Phase, { wide }: WeekSkin, speech: Speech) {
  if (phase === 'published' || phase === 'happening') return event.name;
  const status = phaseSaid(phase, speech);
  if (wide) return speech.t('calendar.barStatus', { name: event.name, status });

  return to > from ? speech.t('calendar.barStatusFirst', { name: event.name, status }) : event.name;
}

function EventBar({
  bar,
  top,
  skin,
  phase,
  speech,
}: {
  bar: Bar;
  top: number;
  skin: WeekSkin;
  phase: Phase;
  speech: Speech;
}) {
  const { event, from, to, first, last } = bar;
  const { look, big, wide } = skin;
  const over = OVER.includes(phase);
  const draft = phase === 'draft';

  return (
    <View
      style={[
        styles.lane,
        { top, height: look.bar, left: at(from), width: at(to - from + 1) },
        { paddingLeft: first ? 2 : 0, paddingRight: last ? 2 : 0 },
      ]}
      testID={`calendar.bar.${event.id}`}
    >
      <View
        style={[
          styles.bar,
          { backgroundColor: over ? INK.sunk : washed(event.colour) },
          first && [
            styles.barStarts,
            { borderLeftColor: over ? tokens.colorInkTertiary : event.colour },
          ],
          last && styles.barEnds,
          draft && [styles.barDraft, { borderColor: event.colour }],
        ]}
      >
        {!first && !big && !wide && (
          <Glyph name="back" size={10} ink={tokens.colorInkSecondary} weight={2.8} />
        )}
        <PhaseMark phase={phase} />
        {!big && (
          <Fixed
            size={wide ? 12.5 : 12}
            weight="semibold"
            ink={over ? tokens.colorInkSecondary : tokens.colorInk}
            style={styles.cut}
          >
            {barSaid(bar, phase, skin, speech)}
          </Fixed>
        )}
      </View>
    </View>
  );
}

function entrySaid(row: Entry, { t }: Speech): string {
  const title =
    row.kind === 'meeting'
      ? t('calendar.consultationLine', { client: row.meeting.client })
      : row.milestone.title;

  return row.clock == null ? title : `${row.clock} ${title}`;
}

function EntryLine({ row, now, speech }: { row: Entry; now: Date; speech: Speech }) {
  const late = row.kind === 'milestone' && lateBy(row.milestone, now) != null;
  const kind =
    row.kind === 'meeting'
      ? 'meeting'
      : late
        ? 'late'
        : row.milestone.owner === 'you'
          ? 'needs'
          : 'milestone';

  return (
    <>
      <KindMark kind={kind} />
      <Fixed
        size={12.5}
        weight={late ? 'semibold' : 'medium'}
        ink={late ? tokens.colorBrokenText : tokens.colorInkSecondary}
        style={styles.cut}
      >
        {entrySaid(row, speech)}
      </Fixed>
    </>
  );
}

const COUNT_INK = {
  late: tokens.colorBrokenText,
  needs: tokens.colorInk,
  milestone: tokens.colorInkSecondary,
  meeting: tokens.colorInk,
} as const;

function LineOf({
  line,
  skin,
  now,
  speech,
}: {
  line: CellLine;
  skin: WeekSkin;
  now: Date;
  speech: Speech;
}) {
  const tight = useWindowDimensions().width < ROOMY;
  if (line.kind === 'entry') return <EntryLine row={line.row} now={now} speech={speech} />;
  const size = skin.big ? 22 : skin.wide ? 12.5 : 12;

  return line.marks.map(({ kind, count }, index) => (
    <View
      key={kind}
      style={[
        styles.count,
        index > 0 && { marginLeft: tight ? 3 : 5 },
        tight && styles.countTight,
        skin.big && styles.countBig,
      ]}
    >
      <KindMark kind={kind} big={skin.big} />
      <Fixed size={size} weight="semibold" figures ink={COUNT_INK[kind]}>
        {String(count)}
      </Fixed>
    </View>
  ));
}

function DayNumber({
  day,
  today,
  open,
  skin,
}: {
  day: string;
  today: boolean;
  open: boolean;
  skin: WeekSkin;
}) {
  const side = skin.look.number;
  const first = day.endsWith('-01');
  const ink = today ? tokens.colorInkOnDark : open || first ? tokens.colorAccent : tokens.colorInk;

  return (
    <View
      style={[
        styles.disc,
        { width: side, height: side, borderRadius: side / 2 },
        today ? jewelFill('violet') : open && styles.discOpen,
      ]}
    >
      <Fixed
        size={skin.big ? 24 : 13}
        weight={today || open || first ? 'bold' : 'semibold'}
        figures
        ink={ink}
      >
        {numberSaid(day)}
      </Fixed>
    </View>
  );
}

function Cell({
  cell,
  column,
  plan,
  skin,
  now,
  today,
  open,
  speech,
  onDay,
  onNode,
}: {
  cell: CellPlan;
  column: number;
  plan: WeekPlan;
  skin: WeekSkin;
  now: Date;
  today: string;
  open: boolean;
  speech: Speech;
  onDay: (day: string) => void;
  onNode: (day: string, node: ViewInstance | null) => void;
}) {
  const { look, wide, big } = skin;
  const numberTop = look.top + (plan.first == null ? 0 : look.named + look.gap);
  const inset = lineInset(skin);
  const line = (index: number, height: number) => [
    styles.line,
    { top: plan.tops[cell.from + index] ?? 0, height, paddingLeft: inset },
  ];

  return (
    <Pressable
      ref={(node: ViewInstance | null) => onNode(cell.day, node)}
      onPress={() => onDay(cell.day)}
      style={[styles.cell, { left: at(column) }]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={cellAloud(cell.day, today, countsOf(cell.rows, now), speech)}
      accessibilityState={{ selected: open }}
      testID={`calendar.day.${cell.day}`}
    >
      <View style={[styles.number, { top: numberTop, left: numberInset(skin) }]}>
        <DayNumber day={cell.day} today={cell.day === today} open={open} skin={skin} />
      </View>
      {cell.lines.map((one, index) => (
        <View key={index} style={[line(index, look.line), one.kind === 'entry' && styles.named]}>
          <LineOf line={one} skin={skin} now={now} speech={speech} />
        </View>
      ))}
      {cell.more > 0 && (
        <View style={line(cell.lines.length, look.line - 1)}>
          <Fixed
            size={big ? 22 : wide ? 12.5 : 12}
            weight="semibold"
            ink={tokens.colorInkSecondary}
            testID={`calendar.more.${cell.day}`}
          >
            {speech.t(wide && !big ? 'calendar.moreItems' : 'calendar.more', { count: cell.more })}
          </Fixed>
        </View>
      )}
    </Pressable>
  );
}

/** Where a month begins the grid is ruled, stepping round the last days of the month before. */
function MonthStep({ first }: { first: number }) {
  return (
    <>
      <View style={[styles.step, styles.stepAcross, { left: at(first) }]} />
      {first > 0 && (
        <>
          <View style={[styles.step, styles.stepDown, { left: at(first) }]} />
          <View style={[styles.step, styles.stepUnder, { width: at(first) }]} />
        </>
      )}
    </>
  );
}

export const Week = memo(function Week({
  plan,
  skin,
  now,
  today,
  open,
  topmost,
  speech,
  onDay,
  onNode,
}: {
  plan: WeekPlan;
  skin: WeekSkin;
  now: Date;
  today: string;
  /** The day standing open, where it is in this week. */
  open: string | null;
  topmost: boolean;
  speech: Speech;
  onDay: (day: string) => void;
  onNode: (day: string, node: ViewInstance | null) => void;
}) {
  const { look, big } = skin;
  const { first, bars, cells, tops, height } = plan;
  const opened = cells.findIndex(({ day }) => day === open);

  return (
    <View style={{ height }} testID={`calendar.week.${plan.start}`}>
      <View {...unheard} style={StyleSheet.absoluteFill} pointerEvents="none">
        {!topmost && <View style={styles.above} />}
        {[1, 2, 3, 4, 5, 6].map((column) => (
          <View key={column} style={[styles.between, { left: at(column) }]} />
        ))}
        {opened >= 0 && (
          <View style={[styles.openCell, { left: at(opened) }]}>
            <View style={styles.openTint} />
          </View>
        )}
        {first != null && (
          <Fixed
            size={big ? 22 : skin.wide ? 12.5 : 12}
            line={look.named / (big ? 22 : skin.wide ? 12.5 : 12)}
            weight="bold"
            ink={tokens.colorAccent}
            style={[
              styles.monthNamed,
              { top: look.top, left: at(first), paddingLeft: numberInset(skin) + 4 },
            ]}
          >
            {monthOverFirst(cells[first]?.day ?? plan.start, speech.language)}
          </Fixed>
        )}
        {bars.map((bar) => (
          <EventBar
            key={bar.event.id}
            bar={bar}
            top={tops[bar.lane] ?? 0}
            skin={skin}
            phase={phaseOf(bar.event, now)}
            speech={speech}
          />
        ))}
      </View>
      {cells.map((cell, column) => (
        <Cell
          key={cell.day}
          {...{ cell, column, plan, skin, now, today, speech, onDay, onNode }}
          open={cell.day === open}
        />
      ))}
      {first != null && (
        <View {...unheard} style={styles.steps} pointerEvents="none">
          <MonthStep first={first} />
        </View>
      )}
    </View>
  );
});

/** A week still loading: its real dates, with grey bars where events will stand. */
export function WaitingWeek({
  plan,
  skin,
  today,
  bones,
  topmost,
  speech,
}: {
  plan: WeekPlan;
  skin: WeekSkin;
  today: string;
  bones: readonly (readonly [column: number, lane: number, days: number])[];
  topmost: boolean;
  speech: Speech;
}) {
  const { look } = skin;
  const lead = plan.first == null ? 0 : look.named + look.gap;
  const under = look.top + lead + look.number;
  const lanes = Math.max(0, ...bones.map(([, lane]) => lane + 1));
  const height = Math.max(look.least + lead, under + lanes * (look.gap + look.bar) + look.foot);

  return (
    <View style={{ height }} testID={`calendar.waits.${plan.start}`}>
      {!topmost && <View style={styles.above} />}
      {[1, 2, 3, 4, 5, 6].map((column) => (
        <View key={column} style={[styles.between, { left: at(column) }]} />
      ))}
      {plan.first != null && (
        <>
          <Fixed
            size={skin.big ? 22 : 12}
            line={look.named / (skin.big ? 22 : 12)}
            weight="bold"
            ink={tokens.colorAccent}
            style={[
              styles.monthNamed,
              { top: look.top, left: at(plan.first), paddingLeft: numberInset(skin) + 4 },
            ]}
          >
            {monthOverFirst(plan.cells[plan.first]?.day ?? plan.start, speech.language)}
          </Fixed>
          <MonthStep first={plan.first} />
        </>
      )}
      {plan.cells.map(({ day }, column) => (
        <View key={day} style={[styles.waitingNumber, { top: look.top + lead, left: at(column) }]}>
          <View style={{ marginLeft: numberInset(skin) }}>
            <DayNumber day={day} today={day === today} open={false} skin={skin} />
          </View>
        </View>
      ))}
      {bones.map(([column, lane, days]) => (
        <View
          key={`${column}.${lane}`}
          style={[
            styles.lane,
            styles.boneRoom,
            {
              top: under + look.gap + lane * (look.gap + look.bar),
              height: look.bar,
              left: at(column),
              width: at(days),
            },
          ]}
        >
          <View style={styles.bone} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  above: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: BOARD.colorHairline,
  },
  between: {
    position: 'absolute',
    top: 1,
    bottom: 0,
    width: 1,
    backgroundColor: BOARD.colorHairline,
  },
  openCell: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: at(1),
    paddingLeft: 2,
    paddingRight: 1,
  },
  openTint: { flex: 1, borderRadius: 10, backgroundColor: tokens.colorAccentTint },
  monthNamed: { position: 'absolute' },
  lane: { position: 'absolute' },
  bar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
  barStarts: { borderLeftWidth: 3, borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
  barEnds: { borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  barDraft: { borderWidth: 1.5, borderLeftWidth: 1.5, backgroundColor: tokens.colorCard },
  cut: { flexShrink: 1, minWidth: 0 },
  cell: { position: 'absolute', top: 0, bottom: 0, width: at(1) },
  number: { position: 'absolute' },
  disc: { alignItems: 'center', justifyContent: 'center' },
  discOpen: { backgroundColor: tokens.colorCard },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  named: { gap: 5, paddingRight: tokens.spaceXs },
  count: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  countTight: { gap: 2 },
  countBig: { gap: 5 },
  steps: { ...StyleSheet.absoluteFill, zIndex: 2 },
  step: { position: 'absolute', zIndex: 2, backgroundColor: INK.step },
  stepAcross: { top: -1, right: 0, height: 2 },
  stepDown: { top: -1, bottom: -1, width: 2, marginLeft: -1 },
  stepUnder: { bottom: -1, left: 0, height: 2 },
  waitingNumber: { position: 'absolute' },
  boneRoom: { paddingHorizontal: tokens.spaceHair },
  bone: { flex: 1, borderRadius: 6, backgroundColor: INK.sunk },
});

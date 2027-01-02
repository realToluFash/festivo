import { wallDay } from '@soirely/domain';
import {
  Fragment,
  type ReactNode,
  type Ref,
  type RefObject,
  useContext,
  useRef,
  useState,
} from 'react';
import { type PressableProps, StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Pressable, useWholeRow } from '../pressedRow.tsx';
import { onEarlierDay, readAt } from '../guestList/guestListRules.ts';
import {
  DottedParts,
  AtFirstLine,
  CardHeading,
  Chevron,
  Hairline,
  JewelDisc,
  MainAction,
  Mark,
  StageCard,
  type StageGlyph,
  TintDisc,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from './StageMarks.tsx';
import { onOneLine, unitsKept } from './overviewStagesFit.ts';
import {
  type Destination,
  type Figure,
  type NeedRow,
  type Needs,
  type RowMark,
  type Run,
  type SetUp,
  type SetUpRow,
  type SetUpStep,
  type Stage,
  WORDS,
  dayWords,
  figureLines,
  figuresAreRows,
  heardFigure,
  heardNeed,
  heardRun,
  needsTone,
  runLeft,
  showAllHeard,
  showAllWords,
  shownNeeds,
  timeWords,
  untilWords,
} from './overviewStagesRules.ts';
import type { ComingRow, StageSample } from './overviewStagesSample.ts';
import { BOARD, JEWELS, jewelFill } from './overviewStagesTokens.ts';

/** `from` is what was pressed: a form or a question opened over the page hands focus back to it. */
export type Open = (to: Destination, from?: ViewInstance | null) => void;

function Opener({
  onOpen,
  ...rest
}: Omit<PressableProps, 'onPress' | 'ref'> & { onOpen: (from: ViewInstance | null) => void }) {
  const self = useRef<ViewInstance>(null);

  return <Pressable {...rest} ref={self} onPress={() => onOpen(self.current)} />;
}

const SECONDARY = tokens.colorInkSecondary;

const ROW_GLYPH: Record<RowMark, StageGlyph> = {
  mail: 'mail',
  message: 'request',
  warn: 'warn',
  flag: 'flag',
  nobody: 'userX',
  clock: 'clock',
  seat: 'seat',
  missed: 'missed',
};

export function FiguresCard({
  figures,
  phone,
  pairs,
  open,
}: {
  figures: readonly Figure[];
  phone: boolean;
  pairs: boolean;
  open: Open;
}) {
  const rows = figuresAreRows(useTextScale(), phone);
  const lines = rows ? figures.map((figure) => [figure]) : figureLines(figures, pairs);

  return (
    <View style={styles.figuresShadow}>
      <View style={styles.figures}>
        {lines.map((line, index) => (
          <View
            key={line.map((figure) => figure.key).join()}
            style={[styles.figureLine, index > 0 && styles.figureUnder]}
          >
            {line.map((figure, at) => (
              <FigurePart key={figure.key} figure={figure} row={rows} beside={at > 0} open={open} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function FigurePart({
  figure,
  row,
  beside,
  open,
}: {
  figure: Figure;
  row: boolean;
  beside: boolean;
  open: Open;
}) {
  const { to } = figure;
  const label = (
    <Words size={row ? 14 : 13} weight="medium" ink={SECONDARY} style={row && styles.figureLabel}>
      {figure.label}
    </Words>
  );
  const value = (
    <Words size={row ? 19 : 24} line={1.2} weight="bold" figures tracking={row ? 0 : -0.02}>
      {figure.value}
    </Words>
  );
  const line = figure.line != null && (
    <Words size={13} ink={SECONDARY} figures>
      {figure.line}
    </Words>
  );
  const arrow = to != null && <Chevron small />;
  const said = (
    <View style={styles.figureValue}>
      {value}
      {figure.suffix != null && (
        <Words size={13} weight="medium" ink={SECONDARY}>
          {figure.suffix}
        </Words>
      )}
    </View>
  );
  const inside = row ? (
    <>
      <View style={styles.figureWraps}>
        {label}
        <View style={[styles.figureSaid, figure.suffix != null && styles.figureUnderValue]}>
          {said}
          {line}
        </View>
      </View>
      {arrow}
    </>
  ) : (
    <>
      <View style={styles.figureHead}>
        {label}
        {arrow}
      </View>
      {said}
      {line}
    </>
  );
  const box = [row ? styles.figureRow : styles.figure, beside && styles.figureBeside];
  const testID = `demo.overviewStages.figure.${figure.key}`;

  if (to == null)
    return (
      <View style={box} accessible accessibilityLabel={heardFigure(figure)} testID={testID}>
        {inside}
      </View>
    );

  return (
    <Pressable
      onPress={() => open(to)}
      style={({ pressed }) => [...box, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={heardFigure(figure)}
      testID={testID}
    >
      {inside}
    </Pressable>
  );
}

export function NeedsCard({
  stage,
  needs,
  offline,
  startsOpen,
  onAll,
  open,
  onCover,
  onRetry,
  coverRef,
}: {
  stage: Stage;
  needs: Needs;
  offline: boolean;
  startsOpen: boolean;
  onAll: () => void;
  open: Open;
  onCover: (station: string) => void;
  onRetry: () => void;
  coverRef: RefObject<ViewInstance | null>;
}) {
  const [all, setAll] = useState(startsOpen);
  const badge = useMarkSize(22);
  const shown = shownNeeds(stage, needs.rows, all);
  const tone = needsTone(needs.rows);
  const partFailed = needs.failed != null;
  const count = shown.showAll == null && (needs.count ?? 0) > 0 ? needs.count : null;

  return (
    <StageCard foot={4} testID="demo.overviewStages.needs">
      <CardHeading
        glyph="inbox"
        title="Needs you"
        said={count == null ? undefined : `Needs you, ${count}`}
        end={
          shown.showAll != null ? (
            <ShowAll
              shown={shown.rows.length}
              total={shown.showAll}
              tone={tone}
              onPress={() => {
                setAll(true);
                onAll();
              }}
            />
          ) : (
            count != null && (
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.count,
                  { minWidth: badge, minHeight: badge, borderRadius: tokens.radiusPill },
                  jewelFill(tone),
                ]}
              >
                <Words size={12.5} line={1.2} weight="bold" ink={tokens.colorInkOnDark} figures>
                  {String(count)}
                </Words>
              </View>
            )
          )
        }
      />
      {needs.rows.length === 0 && !partFailed && (
        <View style={styles.need} accessible accessibilityLabel={WORDS.nothingNeedsYou}>
          <JewelDisc jewel="emerald" glyph="tick" weight={2.8} />
          <Words size={16} weight="semibold" style={styles.grow}>
            {WORDS.nothingNeedsYou}
          </Words>
        </View>
      )}
      {needs.failed != null && (
        <View style={styles.failedRow}>
          <JewelDisc jewel="ruby" glyph="failed" weight={2.6} />
          <Words size={16} weight="semibold" accessible style={styles.grow}>
            {needs.failed}
          </Words>
          <TintButton label="Try again" glyph="refresh" onPress={onRetry} />
        </View>
      )}
      {shown.rows.map((row, index) => (
        <Fragment key={row.key}>
          {(index > 0 || partFailed) && <Hairline inset={40} />}
          <NeedLine row={row} offline={offline} open={open} onCover={onCover} coverRef={coverRef} />
        </Fragment>
      ))}
    </StageCard>
  );
}

function ShowAll({
  shown,
  total,
  tone,
  onPress,
}: {
  shown: number;
  total: number;
  tone: 'topaz' | 'ruby' | 'violet' | 'emerald';
  onPress: () => void;
}) {
  const down = useMarkSize(14);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.allTarget, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={showAllHeard(shown, total)}
      accessibilityState={{ expanded: false }}
      testID="demo.overviewStages.all"
    >
      <View style={[styles.all, jewelFill(tone)]}>
        <Words size={13} line={1.2} weight="bold" ink={tokens.colorInkOnDark} figures>
          {showAllWords(total)}
        </Words>
        <Glyph name="down" size={down} ink={tokens.colorInkOnDark} weight={2.6} />
      </View>
    </Pressable>
  );
}

function NeedLine({
  row,
  offline,
  open,
  onCover,
  coverRef,
}: {
  row: NeedRow;
  offline: boolean;
  open: Open;
  onCover: (station: string) => void;
  coverRef: RefObject<ViewInstance | null>;
}) {
  const place = useContext(MainAction);
  const whole = useWholeRow();
  const under = useStacked();
  const indent = useMarkSize(28) + tokens.spaceLg;
  const arrow = useMarkSize(15);
  const station = row.cover;
  const { to } = row;
  const inside = (
    <>
      <AtFirstLine on={under} words={16} mark={indent - tokens.spaceLg}>
        <JewelDisc jewel={row.tone} glyph={ROW_GLYPH[row.mark]} />
      </AtFirstLine>
      <View style={styles.needWords}>
        <Words size={16} weight="semibold">
          {row.title}
        </Words>
        {row.parts != null ? (
          <DottedParts parts={row.parts} size={14} {...(row.late === true && LATE)} />
        ) : (
          row.line != null && (
            <Words size={14} line={1.35} ink={SECONDARY} figures>
              {unitsKept(row.line)}
            </Words>
          )
        )}
        {row.warn != null && (
          <View style={styles.warn}>
            <Glyph name="warn" size={13} ink={JEWELS.topaz[0]} weight={2.4} />
            <Words size={14} line={1.35} weight="semibold" ink={JEWELS.topaz[0]}>
              {row.warn}
            </Words>
          </View>
        )}
      </View>
    </>
  );
  const testID = `demo.overviewStages.need.${row.key}`;
  if (to == null)
    return (
      <View
        ref={row.key === 'invite' ? place?.invite : undefined}
        collapsable={false}
        style={[styles.need, under && styles.needStacked]}
        accessible
        accessibilityLabel={heardNeed(row)}
        testID={testID}
      >
        {inside}
      </View>
    );

  const words = (
    <Opener
      onOpen={(from) => open(to, from)}
      style={({ pressed }) => [
        styles.need,
        under && styles.needStacked,
        styles.grow,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={heardNeed(row)}
      testID={testID}
    >
      {inside}
      {station == null && (
        <AtFirstLine on={under} words={16} mark={CHEVRON}>
          <Chevron />
        </AtFirstLine>
      )}
    </Opener>
  );
  if (station == null) return <View style={styles.row}>{words}</View>;

  return (
    <>
      <View ref={whole} collapsable={false} style={under ? styles.needUnder : styles.needBeside}>
        <View style={under ? null : styles.wordsBeside}>{words}</View>
        <Pressable
          ref={coverRef}
          onPress={() => onCover(station)}
          disabled={offline}
          style={({ pressed }) => [
            styles.coverTarget,
            under && [styles.coverUnder, { marginLeft: indent }],
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Cover ${station}`}
          accessibilityState={{ disabled: offline }}
          {...(offline ? { accessibilityHint: WORDS.needsConnection } : {})}
          testID="demo.overviewStages.cover.open"
        >
          <View style={[styles.coverPill, offline && styles.coverOff]}>
            <Glyph
              name={offline ? 'wifiOff' : 'arrow'}
              size={arrow}
              ink={offline ? SECONDARY : tokens.colorInkOnDark}
              weight={2.4}
            />
            <Words size={15} weight="semibold" ink={offline ? SECONDARY : tokens.colorInkOnDark}>
              Cover
            </Words>
          </View>
        </Pressable>
      </View>
      {offline && (
        <Words size={14} line={1.35} ink={SECONDARY} accessible style={styles.needsConnection}>
          {WORDS.needsConnection}
        </Words>
      )}
    </>
  );
}

const CHEVRON = 18;
const LATE = { weight: 'semibold', after: 'regular', firstInk: tokens.colorInk } as const;

const STEP: Record<SetUpStep, { label: string; glyph: StageGlyph | null; opens: Destination }> = {
  makeLive: { label: WORDS.makeLive, glyph: null, opens: 'makeLive' },
  addHost: { label: WORDS.addHost, glyph: 'plus', opens: 'hosts' },
  changeDates: { label: WORDS.changeDates, glyph: 'calendar', opens: 'dates' },
};

export function SetUpCard({ setUp, open }: { setUp: SetUp; open: Open }) {
  const place = useContext(MainAction);
  const tick = useMarkSize(17);
  const ready = setUp.needed.length === 0;
  const { step } = setUp;

  return (
    <StageCard testID="demo.overviewStages.setUp">
      <CardHeading glyph="clipboard" title="Set up" ref={place?.heading} />
      <GroupLabel ref={place?.needed}>Needed to go live</GroupLabel>
      {ready ? (
        <View style={styles.readyRow}>
          <View style={styles.box}>
            <Glyph name="tick" size={tick} ink={BOARD.colorReady} weight={2.8} />
          </View>
          <Words size={16} weight="semibold" ink={BOARD.colorReady} accessible style={styles.grow}>
            Ready to go live
          </Words>
        </View>
      ) : (
        <SetUpRows rows={setUp.needed} open={open} />
      )}
      {setUp.canWait.length > 0 && (
        <>
          <View style={styles.canWait}>
            <GroupLabel>Can wait</GroupLabel>
          </View>
          <SetUpRows rows={setUp.canWait} open={open} />
        </>
      )}
      {(ready || step != null) && (
        <View style={ready ? styles.goReady : styles.go}>
          {ready && (
            <Words size={14} line={1.4} ink={SECONDARY} accessible>
              {WORDS.guestsBlocked}
            </Words>
          )}
          {step != null && (
            <JewelButton
              label={STEP[step].label}
              glyph={STEP[step].glyph}
              onPress={(from) => open(STEP[step].opens, from)}
            />
          )}
        </View>
      )}
    </StageCard>
  );
}

function GroupLabel({ ref, children }: { ref?: Ref<ViewInstance> | undefined; children: string }) {
  return (
    <View ref={ref} accessible accessibilityRole="header" accessibilityLabel={children}>
      <Words size={13} weight="semibold" ink={SECONDARY}>
        {children}
      </Words>
    </View>
  );
}

function SetUpRows({ rows, open }: { rows: readonly SetUpRow[]; open: Open }) {
  return rows.map((row, index) => {
    const { to } = row;
    const inside = (
      <>
        {to != null && (
          <View style={styles.box}>
            <View style={styles.openRing} />
          </View>
        )}
        <View style={[styles.grow, styles.oneApart]}>
          <View style={styles.setUpWords}>
            <Words size={16} weight="semibold">
              {row.label}
            </Words>
            {row.value != null && (
              <Words size={15} ink={SECONDARY} style={styles.atEnd}>
                {row.value}
              </Words>
            )}
          </View>
          {row.line != null && (
            <Words size={14} line={1.35} ink={SECONDARY}>
              {row.line}
            </Words>
          )}
        </View>
      </>
    );
    const testID = `demo.overviewStages.setUp.${row.key}`;

    return (
      <Fragment key={row.key}>
        {index > 0 && <Hairline inset={to == null ? 0 : 32} />}
        {to == null ? (
          <View style={styles.setUpRow} accessible accessibilityLabel={row.heard} testID={testID}>
            {inside}
          </View>
        ) : (
          <Opener
            onOpen={(from) => open(to, from)}
            style={({ pressed }) => [styles.setUpRow, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={row.heard}
            testID={testID}
          >
            {inside}
            <Chevron />
          </Opener>
        )}
      </Fragment>
    );
  });
}

export function ComingUpCard({ event, open }: { event: StageSample; open: Open }) {
  const nothing = event.coming.length === 0;
  const tick = useMarkSize(17);

  return (
    <StageCard testID="demo.overviewStages.coming">
      <CardHeading glyph="calendar" title="Coming up" />
      {nothing ? (
        <>
          <View style={styles.nothing}>
            <View style={styles.box}>
              <Glyph name="tick" size={tick} ink={BOARD.colorReady} weight={2.8} />
            </View>
            <Words size={15} line={1.4} ink={SECONDARY} accessible style={styles.grow}>
              {WORDS.nothingComing}
            </Words>
          </View>
          {event.stage === 'finished' && event.reader.creates && (
            <View style={styles.duplicate}>
              <TintButton label="Duplicate" glyph="copy" wide onPress={() => open('duplicate')} />
            </View>
          )}
        </>
      ) : (
        event.coming.map((row, index) => (
          <Fragment key={row.title}>
            {index > 0 && <Hairline inset={36} />}
            <DateRow
              row={row}
              today={event.today}
              first={index === 0}
              last={index === event.coming.length - 1}
              nextUp={index === 0 && event.stage !== 'day'}
            />
          </Fragment>
        ))
      )}
      <Hairline inset={nothing ? 0 : 36} />
      <OpenRow glyph="events" title="All dates" onPress={() => open('allDates')} />
    </StageCard>
  );
}

function DateRow({
  row,
  today,
  first,
  last,
  nextUp,
}: {
  row: ComingRow;
  today: string;
  first: boolean;
  last: boolean;
  nextUp: boolean;
}) {
  const day = dayWords(row.day);
  const until = untilWords(today, row.day);
  const kind = row.kind === 'event' ? 'Event' : 'Automatic';

  return (
    <View
      style={styles.dateRow}
      accessible
      accessibilityLabel={[row.title, day, kind, nextUp ? 'Next up' : null, until]
        .filter((part) => part != null)
        .join(', ')}
    >
      <View style={styles.rail}>
        {!(first && last) && (
          <View style={[styles.line, first && styles.lineFirst, last && styles.lineLast]} />
        )}
        <View style={first ? styles.dotFirst : styles.dot} />
      </View>
      <View style={[styles.grow, styles.dateWords]}>
        <View style={styles.wrapPair}>
          <Words size={17} style={styles.pairTitle}>
            {row.title}
          </Words>
          <Words size={17} ink={SECONDARY} figures style={styles.atEnd}>
            {day}
          </Words>
        </View>
        <View style={styles.chips}>
          <View style={styles.chip}>
            {row.kind === 'event' ? (
              <View style={styles.eventMark} />
            ) : (
              <Glyph name="arrow" size={12} ink={SECONDARY} weight={2.6} />
            )}
            <Words size={12} line={1.2} weight="semibold" ink={SECONDARY}>
              {kind}
            </Words>
          </View>
          {nextUp && (
            <View style={[styles.chip, styles.chipNext]}>
              <Words size={12} line={1.2} weight="semibold" ink={tokens.colorAccent}>
                Next up
              </Words>
            </View>
          )}
          <Words size={13} line={1.4} ink={SECONDARY}>
            {until}
          </Words>
        </View>
      </View>
    </View>
  );
}

function OpenRow({
  glyph,
  title,
  value,
  line,
  onPress,
}: {
  glyph: StageGlyph;
  title: string;
  value?: string;
  line?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.openRow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={[title, value, line].filter((part) => part != null).join(', ')}
      testID={`demo.overviewStages.open.${glyph}`}
    >
      <TintDisc glyph={glyph} />
      <View style={[styles.grow, styles.twoLines]}>
        <View style={styles.wrapPair}>
          <Words size={17} style={styles.pairTitle}>
            {title}
          </Words>
          {value != null && (
            <Words size={17} ink={SECONDARY} figures style={styles.atEnd}>
              {value}
            </Words>
          )}
        </View>
        {line != null && <DottedParts parts={line.split(' · ')} size={13} line={1.4} />}
      </View>
      <Chevron />
    </Pressable>
  );
}

export function RunCard({
  run,
  now,
  zone,
  offlineAsOf,
  open,
}: {
  run: Run;
  now: string;
  zone: string;
  offlineAsOf: string | null;
  open: Open;
}) {
  const left = runLeft(run, now);
  const topaz = JEWELS.topaz[0];
  const stacked = useStacked();
  const line = stacked ? styles.runBlock : styles.runLine;
  const mark = useMarkSize(13);

  return (
    <StageCard testID="demo.overviewStages.run">
      <CardHeading
        glyph="clock"
        title="Run of show"
        under={run.behind === 0 && offlineAsOf != null && onEarlierDay(offlineAsOf)}
        end={
          run.behind > 0 ? (
            <View style={styles.onTime} accessible accessibilityLabel={`${run.behind} min behind`}>
              <Glyph name="clock" size={mark} ink={topaz} weight={2.6} />
              <Words size={13} weight="semibold" ink={topaz} figures>
                {`${run.behind} min behind`}
              </Words>
            </View>
          ) : offlineAsOf == null ? (
            <View style={styles.onTime} accessible accessibilityLabel="On time">
              <Glyph name="tick" size={mark} ink={BOARD.colorDone} weight={3} />
              <Words size={13} weight="semibold" ink={BOARD.colorDone}>
                On time
              </Words>
            </View>
          ) : (
            <Words size={13} weight="medium" ink={SECONDARY} figures accessible>
              {`On time${stacked ? '\n' : ' · '}as of ${readAt(offlineAsOf)}`}
            </Words>
          )
        }
      />
      <Pressable
        onPress={() => open('runOfShow')}
        style={({ pressed }) => [styles.run, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={heardRun(run, now, zone)}
        testID="demo.overviewStages.runOfShow"
      >
        <View style={styles.grow}>
          {run.now != null && (
            <View style={line}>
              <Words size={13} weight="semibold" ink={tokens.colorAccent} style={styles.runWhen}>
                Now
              </Words>
              <Words size={16} weight="semibold" style={!stacked && styles.grow}>
                {run.now}
              </Words>
              {left != null && (
                <Words size={15} weight="medium" figures>
                  {onOneLine(left)}
                </Words>
              )}
            </View>
          )}
          {run.now != null && run.next != null && <Hairline />}
          {run.next != null && (
            <View style={line}>
              <Words size={13} weight="semibold" ink={SECONDARY} style={styles.runWhen}>
                Next
              </Words>
              <Words size={16} weight="semibold" style={!stacked && styles.grow}>
                {run.next}
              </Words>
              {run.nextAt != null && (
                <Words size={15} ink={SECONDARY} figures>
                  {timeWords(run.nextAt, zone)}
                </Words>
              )}
            </View>
          )}
        </View>
        {!stacked && <Chevron />}
      </Pressable>
    </StageCard>
  );
}

export function ServiceCard({ line, open }: { line: string; open: Open }) {
  return (
    <StageCard testID="demo.overviewStages.service">
      <CardHeading glyph="flame" title="Service" />
      <Words size={14} line={1.4} ink={SECONDARY} figures accessible style={styles.sentence}>
        {line}
      </Words>
      <OpenRow glyph="seat" title="Floor" value="All tables" onPress={() => open('floor')} />
      <Hairline inset={36} />
      <OpenRow
        glyph="tablet"
        title="Kitchen station"
        value="Pick a station"
        onPress={() => open('kitchen')}
      />
    </StageCard>
  );
}

export function ThanksCard({ open }: { open: Open }) {
  const place = useContext(MainAction);

  return (
    <StageCard testID="demo.overviewStages.thanks">
      <CardHeading glyph="mail" title="A thank-you for your guests" ref={place?.heading} />
      <Words size={14} line={1.4} ink={SECONDARY} accessible style={styles.thanksLine}>
        Every guest sees it on their page, signed with the hosts’ names.
      </Words>
      <View style={styles.thanksButton}>
        <JewelButton label="Add a thank-you" glyph="edit" onPress={() => open('thanks')} />
      </View>
    </StageCard>
  );
}

export function WentCard({ event, open }: { event: StageSample; open: Open }) {
  return (
    <View style={[styles.plainCard, styles.went]} testID="demo.overviewStages.went">
      <OpenRow
        glyph="flame"
        title="How service went"
        line={`Service ended ${dayWords(wallDay(event.event.endsAt, event.zone))} · 3 of 3 courses fired`}
        onPress={() => open('serviceWent')}
      />
      <Hairline inset={36} />
      <OpenRow
        glyph="clock"
        title="Hours worked"
        line="In Staff, by person"
        onPress={() => open('hours')}
      />
    </View>
  );
}

export function JewelButton({
  label,
  glyph = null,
  onPress,
}: {
  label: string;
  glyph?: StageGlyph | null;
  onPress: (from: ViewInstance | null) => void;
}) {
  const place = useContext(MainAction);

  return (
    <View ref={place?.action} collapsable={false}>
      <Opener
        onOpen={onPress}
        style={({ pressed }) => [styles.button, jewelFill('violet'), pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="demo.overviewStages.main"
      >
        {glyph != null && <Mark name={glyph} size={18} ink={tokens.colorInkOnDark} weight={2.4} />}
        <Words size={16} line={1.2} weight="semibold" ink={tokens.colorInkOnDark}>
          {label}
        </Words>
      </Opener>
    </View>
  );
}

function TintButton({
  label,
  glyph,
  wide = false,
  onPress,
}: {
  label: string;
  glyph: StageGlyph;
  wide?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles.tintButton,
        !wide && styles.tintSmall,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`demo.overviewStages.${glyph}`}
    >
      <Mark name={glyph} size={18} ink={tokens.colorAccent} weight={2.2} />
      <Words size={wide ? 16 : 15} line={1.2} weight="semibold" ink={tokens.colorAccent}>
        {label}
      </Words>
    </Pressable>
  );
}

export function PlainCard({
  children,
  radius = BOARD.radiusCard,
  testID,
}: {
  children: ReactNode;
  radius?: number;
  testID?: string;
}) {
  return (
    <View style={[styles.plainCard, { borderRadius: radius }]} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row' },
  pressed: { opacity: tokens.opacityPressed },
  twoLines: { gap: tokens.spaceHair },
  oneApart: { gap: 1 },
  atEnd: { marginLeft: 'auto', textAlign: 'right' },
  figuresShadow: { borderRadius: BOARD.radiusCard, boxShadow: BOARD.shadowCard },
  figures: {
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  figureLine: { flexDirection: 'row' },
  figureUnder: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  figureBeside: { borderLeftWidth: 1, borderLeftColor: tokens.colorBorder },
  figure: {
    flex: 1,
    minWidth: 0,
    gap: 1,
    paddingTop: tokens.spaceMd,
    paddingRight: tokens.spaceSm,
    paddingBottom: 11,
    paddingLeft: tokens.spaceLg,
  },
  figureHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceXxs,
  },
  figureValue: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5 },
  figureLabel: { flexGrow: 1 },
  figureWraps: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
  },
  figureSaid: {
    flexShrink: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: tokens.spaceSm,
    marginLeft: 'auto',
  },
  /** Two amounts: the second never follows the first one's word. */
  figureUnderValue: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-end' },
  figureRow: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceSm,
    paddingRight: tokens.spaceSm,
    paddingLeft: tokens.spacePillEnd,
  },
  need: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  needStacked: { alignItems: 'flex-start' },
  needWords: { flex: 1, minWidth: 0, gap: 1 },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coverUnder: { alignSelf: 'flex-start', marginVertical: 0, marginBottom: tokens.spaceXs },
  needBeside: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  needUnder: { paddingBottom: tokens.spaceSm },
  wordsBeside: { flex: 1, minWidth: 0, flexDirection: 'row' },
  coverTarget: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignSelf: 'flex-end',
    justifyContent: 'center',
    marginVertical: 'auto',
  },
  coverPill: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingLeft: 11,
    paddingRight: tokens.spacePillEnd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorAccent,
  },
  coverOff: { backgroundColor: BOARD.colorHairline },
  needsConnection: { marginTop: -3, marginBottom: 9, marginLeft: 40 },
  count: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  allTarget: {
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    marginVertical: -tokens.spaceSm,
  },
  all: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: 11,
    paddingRight: tokens.spaceSm,
    borderRadius: tokens.radiusPill,
  },
  failedRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
  },
  canWait: { marginTop: tokens.spaceMd },
  setUpRow: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: 9,
  },
  setUpWords: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: tokens.spaceMd,
  },
  box: { width: 20, minHeight: 20, alignItems: 'center', justifyContent: 'center' },
  openRing: {
    width: 20,
    height: 20,
    borderWidth: 2,
    borderColor: SECONDARY,
    borderRadius: tokens.spaceMd,
  },
  readyRow: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  go: { marginTop: tokens.spaceSm, marginBottom: tokens.spaceMd },
  goReady: { gap: tokens.spaceLg, marginTop: tokens.spaceXs, marginBottom: tokens.spaceMd },
  nothing: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceHair,
    paddingBottom: tokens.spaceLg,
  },
  duplicate: { marginBottom: tokens.spaceMd },
  dateRow: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  dateWords: { gap: tokens.spaceXs },
  rail: { width: 20, marginRight: tokens.spaceXxs },
  line: {
    position: 'absolute',
    left: 9,
    top: -13,
    bottom: -13,
    width: 2,
    backgroundColor: BOARD.colorLine,
  },
  lineFirst: { top: 11 },
  lineLast: { bottom: undefined, height: 24 },
  dotFirst: {
    position: 'absolute',
    left: 4,
    top: 5,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: tokens.colorAccent,
    boxShadow: `0 0 0 3px ${tokens.colorAccentTint}`,
  },
  dot: {
    position: 'absolute',
    left: 5,
    top: 6,
    width: 10,
    height: 10,
    borderWidth: 2,
    borderColor: BOARD.colorLine,
    borderRadius: 5,
    backgroundColor: tokens.colorCard,
  },
  wrapPair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceLg,
    rowGap: tokens.spaceHair,
  },
  pairTitle: { flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceXs },
  chip: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 7,
    paddingRight: tokens.spaceSm,
    borderRadius: 11,
    backgroundColor: BOARD.colorHairline,
  },
  chipNext: {
    paddingLeft: tokens.spaceSm,
    borderWidth: 1,
    borderColor: BOARD.colorNextBorder,
    backgroundColor: tokens.colorAccentTint,
  },
  eventMark: { width: 8, height: 8, borderWidth: 2, borderRadius: 2, borderColor: SECONDARY },
  openRow: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  onTime: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  run: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingBottom: tokens.spaceHair,
  },
  runLine: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
  },
  runBlock: { gap: tokens.spaceHair, paddingVertical: tokens.spaceMd },
  runWhen: { minWidth: 38, flexShrink: 0 },
  sentence: { marginBottom: tokens.spaceHair },
  thanksLine: { marginBottom: tokens.spaceLg },
  thanksButton: { marginBottom: tokens.spaceMd },
  plainCard: {
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  went: {
    borderRadius: BOARD.radiusCard,
    paddingVertical: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceXl,
  },
  button: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: tokens.space3xl,
  },
  tintButton: { backgroundColor: tokens.colorAccentTint },
  tintSmall: { minHeight: tokens.sizeHit },
});

import { Fragment, type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  CardHeading,
  Chevron,
  Hairline,
  JewelDisc,
  Mark,
  StageCard,
  type StageGlyph,
  TintDisc,
  Words,
  useMarkSize,
  useTextScale,
} from './StageMarks.tsx';
import {
  type Destination,
  type Figure,
  type NeedRow,
  type RowMark,
  type Stage,
  dayWords,
  figureLines,
  figuresAreRows,
  heardFigure,
  heardNeed,
  minutesLeft,
  needsTone,
  shownNeeds,
  timeWords,
  untilWords,
} from './overviewStagesRules.ts';
import type { ComingRow, SetUpRow, StageSample } from './overviewStagesSample.ts';
import { BOARD, jewelFill } from './overviewStagesTokens.ts';

export type Open = (to: Destination) => void;

const COVER_GOES_UNDER = 1.6;
const SECONDARY = tokens.colorInkSecondary;

const ROW_GLYPH: Record<RowMark, StageGlyph> = {
  message: 'request',
  warn: 'warn',
  flag: 'flag',
  nobody: 'userX',
  clock: 'clock',
  seat: 'seat',
};

export function FiguresCard({
  figures,
  phone,
  open,
}: {
  figures: readonly Figure[];
  phone: boolean;
  open: Open;
}) {
  const rows = figuresAreRows(useTextScale());
  const lines = rows ? figures.map((figure) => [figure]) : figureLines(figures, phone);

  return (
    <View style={styles.figuresShadow}>
      <View style={styles.figures}>
        {lines.map((line, index) => (
          <View
            key={line.map((figure) => figure.key).join()}
            style={[styles.figureLine, index > 0 && styles.figureUnder]}
          >
            {line.map((figure, at) => (
              <FigurePart
                key={figure.key}
                figure={figure}
                row={rows}
                beside={at > 0}
                onPress={() => open(figure.to)}
              />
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
  onPress,
}: {
  figure: Figure;
  row: boolean;
  beside: boolean;
  onPress: () => void;
}) {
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
  const line = (
    <Words size={13} ink={SECONDARY} figures>
      {figure.line}
    </Words>
  );

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        row ? styles.figureRow : styles.figure,
        beside && styles.figureBeside,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={heardFigure(figure)}
      testID={`demo.overviewStages.figure.${figure.key}`}
    >
      {row ? (
        <>
          <View style={styles.figureWraps}>
            {label}
            <View style={styles.figureSaid}>
              {value}
              {line}
            </View>
          </View>
          <Chevron small />
        </>
      ) : (
        <>
          <View style={styles.figureHead}>
            {label}
            <Chevron small />
          </View>
          <View style={styles.figureValue}>
            {value}
            {figure.suffix != null && (
              <Words size={13} weight="medium" ink={SECONDARY}>
                {figure.suffix}
              </Words>
            )}
          </View>
          {line}
        </>
      )}
    </Pressable>
  );
}

export function NeedsCard({
  stage,
  needs,
  open,
  onRetry,
}: {
  stage: Stage;
  needs: StageSample['needs'];
  open: Open;
  onRetry: () => void;
}) {
  const [all, setAll] = useState(false);
  const badge = useMarkSize(22);

  if (needs === 'failed')
    return (
      <StageCard foot={4} testID="demo.overviewStages.needs">
        <CardHeading glyph="inbox" title="Needs you" />
        <View style={styles.failedRow}>
          <JewelDisc jewel="ruby" glyph="failed" weight={2.6} />
          <Words size={16} weight="semibold" accessible style={styles.grow}>
            The dates did not load.
          </Words>
          <TintButton label="Try again" glyph="refresh" onPress={onRetry} />
        </View>
      </StageCard>
    );

  const shown = shownNeeds(stage, needs, all);

  return (
    <StageCard foot={4} testID="demo.overviewStages.needs">
      <CardHeading
        glyph="inbox"
        title="Needs you"
        end={
          shown.allOf != null ? (
            <AllPill
              count={shown.allOf}
              open={all}
              tone={needsTone(needs)}
              onPress={() => setAll((now) => !now)}
            />
          ) : (
            needs.length > 0 && (
              <View
                style={[
                  styles.count,
                  { minWidth: badge, minHeight: badge, borderRadius: badge / 2 },
                  jewelFill(needsTone(needs)),
                ]}
              >
                <Words
                  size={12.5}
                  line={1.2}
                  weight="bold"
                  ink={tokens.colorInkOnDark}
                  figures
                  accessible
                >
                  {String(needs.length)}
                </Words>
              </View>
            )
          )
        }
      />
      {needs.length === 0 && (
        <View style={styles.need} accessible accessibilityLabel="Nothing needs you">
          <JewelDisc jewel="emerald" glyph="tick" weight={2.8} />
          <Words size={16} weight="semibold" style={styles.grow}>
            Nothing needs you
          </Words>
        </View>
      )}
      {shown.rows.map((row, index) => (
        <Fragment key={row.key}>
          {index > 0 && <Hairline inset={40} />}
          <NeedLine row={row} open={open} />
        </Fragment>
      ))}
    </StageCard>
  );
}

function AllPill({
  count,
  open,
  tone,
  onPress,
}: {
  count: number;
  open: boolean;
  tone: 'topaz' | 'ruby' | 'violet' | 'emerald';
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.allTarget, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`All ${count}. ${open ? 'Closes' : 'Opens'} the rest here`}
      accessibilityState={{ expanded: open }}
      testID="demo.overviewStages.all"
    >
      <View style={[styles.all, jewelFill(tone)]}>
        <Words size={13} line={1.2} weight="bold" ink={tokens.colorInkOnDark} figures>
          {`All ${count}`}
        </Words>
        <Glyph name={open ? 'up' : 'down'} size={14} ink={tokens.colorInkOnDark} weight={2.6} />
      </View>
    </Pressable>
  );
}

function NeedLine({ row, open }: { row: NeedRow; open: Open }) {
  const under = useTextScale() >= COVER_GOES_UNDER;
  const station = row.cover;
  const words = (
    <Pressable
      onPress={() => open(row.to)}
      style={({ pressed }) => [styles.need, styles.grow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={heardNeed(row)}
      testID={`demo.overviewStages.need.${row.key}`}
    >
      <JewelDisc jewel={row.tone} glyph={ROW_GLYPH[row.mark]} />
      <View style={styles.needWords}>
        <Words size={16} weight="semibold">
          {row.title}
        </Words>
        {row.line != null && (
          <Words size={14} line={1.35} ink={SECONDARY} figures>
            {row.line}
          </Words>
        )}
      </View>
      {station == null && <Chevron />}
    </Pressable>
  );
  if (station == null) return <View style={styles.row}>{words}</View>;

  return (
    <View style={under ? styles.needUnder : styles.needBeside}>
      <View style={under ? null : styles.wordsBeside}>{words}</View>
      <Pressable
        onPress={() => open('cover')}
        style={({ pressed }) => [styles.coverTarget, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Cover ${station}`}
        testID="demo.overviewStages.cover.open"
      >
        <View style={styles.coverPill}>
          <Glyph name="arrow" size={15} ink={tokens.colorInkOnDark} weight={2.4} />
          <Words size={15} weight="semibold" ink={tokens.colorInkOnDark}>
            Cover
          </Words>
        </View>
      </Pressable>
    </View>
  );
}

export function SetUpCard({ rows, open }: { rows: NonNullable<StageSample['setUp']>; open: Open }) {
  const tick = useMarkSize(17);

  return (
    <StageCard testID="demo.overviewStages.setUp">
      <CardHeading glyph="clipboard" title="Set up" />
      <GroupLabel>Needed to go live</GroupLabel>
      <SetUpRows rows={rows.needed} open={open} />
      <View style={styles.canWait}>
        <GroupLabel>Can wait</GroupLabel>
      </View>
      <SetUpRows rows={rows.canWait} open={open} />
      <View style={styles.ready}>
        <View style={styles.readyWords}>
          <View style={styles.box}>
            <Glyph name="tick" size={tick} ink={BOARD.colorReady} weight={2.8} />
          </View>
          <View style={[styles.grow, styles.twoLines]}>
            <Words size={15} weight="semibold" ink={BOARD.colorReady} accessible>
              Ready to go live
            </Words>
            <Words size={14} line={1.4} ink={SECONDARY} accessible>
              The venue and a reply date can wait. Guests can’t be invited until this event is live.
            </Words>
          </View>
        </View>
        <JewelButton label="Make live" onPress={() => open('makeLive')} />
      </View>
    </StageCard>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <Words size={13} weight="semibold" ink={SECONDARY} accessible accessibilityRole="header">
      {children}
    </Words>
  );
}

function SetUpRows({ rows, open }: { rows: readonly SetUpRow[]; open: Open }) {
  const tick = useMarkSize(17);

  return rows.map((row, index) => (
    <Fragment key={row.key}>
      {index > 0 && <Hairline inset={32} />}
      <Pressable
        onPress={() => open(row.to)}
        style={({ pressed }) => [styles.setUpRow, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={[row.label, row.done ? 'done' : 'still open', row.line, row.value]
          .filter((part) => part != null)
          .join(', ')}
        testID={`demo.overviewStages.setUp.${row.key}`}
      >
        <View style={styles.box}>
          {row.done ? (
            <Glyph name="tick" size={tick} ink={BOARD.colorDone} weight={2.8} />
          ) : (
            <View style={styles.openRing} />
          )}
        </View>
        <View style={[styles.grow, styles.oneApart]}>
          <View style={styles.setUpWords}>
            <Words size={16} weight={row.done ? 'regular' : 'semibold'}>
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
        <Chevron />
      </Pressable>
    </Fragment>
  ));
}

export function ComingUpCard({ event, open }: { event: StageSample; open: Open }) {
  const finished = event.stage === 'finished';
  const tick = useMarkSize(17);

  return (
    <StageCard testID="demo.overviewStages.coming">
      <CardHeading glyph="calendar" title="Coming up" />
      {finished ? (
        <>
          <View style={styles.nothing}>
            <View style={styles.box}>
              <Glyph name="tick" size={tick} ink={BOARD.colorReady} weight={2.8} />
            </View>
            <Words size={15} line={1.4} ink={SECONDARY} accessible style={styles.grow}>
              Nothing coming up. Every date on this event has passed.
            </Words>
          </View>
          <View style={styles.duplicate}>
            <TintButton label="Duplicate" glyph="copy" wide onPress={() => open('duplicate')} />
          </View>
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
      <Hairline inset={finished ? 0 : 36} />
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
        {line != null && (
          <Words size={13} line={1.4} ink={SECONDARY}>
            {line}
          </Words>
        )}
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
  run: NonNullable<StageSample['run']>;
  now: string;
  zone: string;
  offlineAsOf: string | null;
  open: Open;
}) {
  const left = `${minutesLeft(now, run.ends)} min left`;
  const nextAt = timeWords(run.nextAt, zone);

  return (
    <StageCard testID="demo.overviewStages.run">
      <CardHeading
        glyph="clock"
        title="Run of show"
        end={
          offlineAsOf == null ? (
            <View style={styles.onTime} accessible accessibilityLabel="On time">
              <Glyph name="tick" size={13} ink={BOARD.colorDone} weight={3} />
              <Words size={13} weight="semibold" ink={BOARD.colorDone}>
                On time
              </Words>
            </View>
          ) : (
            <Words size={13} weight="medium" ink={SECONDARY} figures accessible>
              {`On time · as of ${offlineAsOf}`}
            </Words>
          )
        }
      />
      <Pressable
        onPress={() => open('runOfShow')}
        style={({ pressed }) => [styles.run, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Run of show. Now: ${run.now}, ${left}. Next: ${run.next} at ${nextAt}`}
        testID="demo.overviewStages.runOfShow"
      >
        <View style={styles.grow}>
          <View style={styles.runLine}>
            <Words size={13} weight="semibold" ink={tokens.colorAccent} style={styles.runWhen}>
              Now
            </Words>
            <Words size={16} weight="semibold" style={styles.grow}>
              {run.now}
            </Words>
            <Words size={15} weight="medium" figures>
              {left}
            </Words>
          </View>
          <Hairline />
          <View style={styles.runLine}>
            <Words size={13} weight="semibold" ink={SECONDARY} style={styles.runWhen}>
              Next
            </Words>
            <Words size={16} weight="semibold" style={styles.grow}>
              {run.next}
            </Words>
            <Words size={15} ink={SECONDARY} figures>
              {nextAt}
            </Words>
          </View>
        </View>
        <Chevron />
      </Pressable>
    </StageCard>
  );
}

export function ServiceCard({ open }: { open: Open }) {
  return (
    <StageCard testID="demo.overviewStages.service">
      <CardHeading glyph="flame" title="Service" />
      <Words size={14} line={1.4} ink={SECONDARY} accessible style={styles.sentence}>
        Service hasn’t started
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
  return (
    <StageCard testID="demo.overviewStages.thanks">
      <CardHeading glyph="mail" title="A thank-you for your guests" />
      <Words size={14} line={1.4} ink={SECONDARY} accessible style={styles.thanksLine}>
        Every guest sees it on their page, signed with the hosts’ names.
      </Words>
      <View style={styles.thanksButton}>
        <JewelButton label="Add a thank-you" glyph="edit" onPress={() => open('thanks')} />
      </View>
    </StageCard>
  );
}

export function WentCard({ open }: { open: Open }) {
  return (
    <View style={[styles.plainCard, styles.went]} testID="demo.overviewStages.went">
      <OpenRow
        glyph="flame"
        title="How service went"
        line="Service ended Sat 7 Nov · 3 of 3 courses fired"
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
  glyph,
  onPress,
}: {
  label: string;
  glyph?: StageGlyph;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.button, jewelFill('violet'), pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="demo.overviewStages.main"
    >
      {glyph != null && <Mark name={glyph} size={18} ink={tokens.colorInkOnDark} weight={2.4} />}
      <Words size={16} line={1.2} weight="semibold" ink={tokens.colorInkOnDark}>
        {label}
      </Words>
    </Pressable>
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
  needWords: { flex: 1, minWidth: 0, gap: 1 },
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
    borderRadius: 22,
    backgroundColor: tokens.colorAccent,
  },
  count: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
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
    borderRadius: tokens.spacePillEnd,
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
  ready: { gap: tokens.spacePillEnd, marginTop: tokens.spaceXxs, marginBottom: tokens.spaceMd },
  readyWords: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceLg,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
  },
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

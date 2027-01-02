import type { HowItsGoingRead, ServiceRoom } from '@soirely/domain';
import { roomControls } from '@soirely/domain';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import {
  AtFirstLine,
  Mark,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Card, Heard, INK2, Strip, useLanding } from '../serviceNext/NextKit.tsx';
import { spoken } from '../serviceNext/nextWords.ts';
import { PressZone, usePress } from '../serviceNext/PressZone.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { GREEN, MarkLine, RUBY } from './LeadKit.tsx';
import { StepPress, type StepState } from '../serviceNext/StepPress.tsx';
import { type Now, type Result, type Sent, isGoing, isOnline, stepsOf } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import {
  type Step,
  courseWord,
  firedLine,
  runningLine,
  stillLine,
  storyWords,
} from './leadWords.ts';
import { type Course, MAIN } from './leadEvening.ts';
import { isCourse, nameOfTable } from './leadWorld.ts';

export function ServiceCard({
  now,
  room,
  going,
  manage,
  short,
  changes,
  acts,
  beside,
}: {
  now: Now;
  room: ServiceRoom;
  going: HowItsGoingRead;
  manage: boolean;
  /** As a phone has it: the running course in fewer words, and the steps across the card. */
  short: boolean;
  /** Goes up with each change of what can be pressed here. */
  changes: number;
  acts: LeadActs;
  /** An iPad's own way to the thresholds. */
  beside?: ReactNode;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const counts = going.counts;
  const title =
    room.phase === 'notStarted'
      ? t('service.run.lineNotStarted')
      : room.phase === 'ended'
        ? t('service.run.lineEnded')
        : runningLine(speech, room, short);
  const figures =
    room.phase === 'on' && counts != null && counts.due > 0
      ? t('service.queue.servedOf', { served: counts.served, count: counts.due })
      : null;
  const lines = linesOf(now, room, speech);
  const { noMenu } = roomControls(room, manage);

  return (
    <Card style={styles.card} testID="lead.service">
      <View style={styles.inside}>
        <Heard
          said={spoken([title, figures, ...lines.map(({ words }) => words)])}
          style={styles.says}
        >
          <View style={styles.title}>
            <AtFirstLine on words={17} line={1.3} mark={14}>
              <PhaseDot phase={room.phase} />
            </AtFirstLine>
            <Words size={17} line={1.3} weight="semibold" figures style={styles.grow}>
              {title}
            </Words>
          </View>
          {(figures != null || lines.length > 0) && (
            <KeptLines
              kept={now.keeps == null || isGoing(now) ? null : longest(speech, now.keeps)}
              figures={figures}
              lines={lines}
            />
          )}
        </Heard>
        {noMenu && <NoMenu />}
        {room.phase === 'ended' && (
          <Words size={14} line={1.4} ink={INK2} accessible>
            {t('service.run.endedLine')}
          </Words>
        )}
        <Steps {...{ now, room, short, changes, acts, beside }} />
      </View>
      <Outcome now={now} />
    </Card>
  );
}

interface Line {
  look: 'plain' | 'failed' | 'done';
  words: string;
}

function unanswered(
  speech: ReturnType<typeof useSpeech>,
  { step, targets }: Sent,
  stage: 'checking' | 'unknown',
): Line[] {
  const says = storyWords(speech)[stage][step];

  return [
    { look: 'failed', words: speech.t('service.run.failed') },
    ...(step === 'fire' ? targets.map(nameOfTable) : ['']).map((table): Line => ({
      look: 'plain',
      words: says(table),
    })),
  ];
}

/** What is under the running course: what a step without an answer is doing, or what it came to, and what is still to fire. */
function linesOf(now: Now, room: ServiceRoom, speech: ReturnType<typeof useSpeech>): Line[] {
  const { sent, result } = now;
  if (sent != null && sent.stage !== 'sent') return unanswered(speech, sent, sent.stage);
  const still = stillLine(speech, room);
  const plain: Line[] = still == null ? [] : [{ look: 'plain', words: still }];
  if (result?.kind !== 'found') return plain;
  if (result.step === 'next' && result.course != null)
    return [{ look: 'done', words: movedOn(speech, result.course) }];
  const { course } = result;
  if (result.step !== 'fire' || course == null) return plain;

  return [
    ...result.tables.map((key): Line => ({
      look: 'done',
      words: firedLine(
        speech,
        key,
        room.tables.find((table) => table.key === key)?.fired[course] ?? now.at,
      ),
    })),
    ...plain,
  ];
}

const movedOn = (speech: ReturnType<typeof useSpeech>, course: Course) =>
  speech.t('service.run.movedOn', { course: courseWord(speech, course) });

/** The longer of what an unanswered step can come to say. */
function longest(speech: ReturnType<typeof useSpeech>, sent: Sent): Line[] {
  const [one, other] = (['checking', 'unknown'] as const).map((stage) =>
    unanswered(speech, sent, stage),
  ) as [Line[], Line[]];
  const long = (lines: Line[]) => lines.reduce((sum, { words }) => sum + words.length, 0);

  return long(one) >= long(other) ? one : other;
}

function LinesOf({ figures, lines }: { figures: string | null; lines: readonly Line[] }) {
  return (
    <>
      {figures != null && (
        <Words size={22} line={1.2} weight="bold" tracking={-0.01} figures>
          {figures}
        </Words>
      )}
      {lines.map(({ look, words }) =>
        look === 'plain' ? (
          <Words key={words} size={14} line={1.35} ink={INK2} figures>
            {words}
          </Words>
        ) : (
          <MarkLine
            key={words}
            glyph={look === 'failed' ? 'failed' : 'tick'}
            ink={look === 'failed' ? RUBY : GREEN}
          >
            {words}
          </MarkLine>
        ),
      )}
    </>
  );
}

/** From when a step is sent its lines have their room, so that the steps under them stay where they are. */
function KeptLines({
  kept,
  figures,
  lines,
}: {
  kept: Line[] | null;
  figures: string | null;
  lines: Line[];
}) {
  const own = useRef<ViewInstance>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    setRoom(own.current?.getBoundingClientRect().height ?? 0);
  }, [kept]);

  return (
    <View style={styles.under}>
      <View style={[styles.lines, kept != null && { minHeight: room }]}>
        <LinesOf {...{ figures, lines }} />
      </View>
      {kept != null && (
        <View
          ref={own}
          collapsable={false}
          onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.height)}
          style={[styles.lines, styles.unseen]}
          {...hiddenBehind(true)}
        >
          <LinesOf figures={figures} lines={kept} />
        </View>
      )}
    </View>
  );
}

function PhaseDot({ phase }: { phase: ServiceRoom['phase'] }) {
  return (
    <View
      style={[
        styles.dot,
        phase === 'on' ? styles.dotOn : phase === 'ended' ? styles.dotEnded : styles.dotBefore,
      ]}
    />
  );
}

function NoMenu() {
  const { t } = useSpeech();
  const mark = useMarkSize(16);

  return (
    <View style={styles.noMenu}>
      <AtFirstLine on words={15} line={1.35} mark={mark}>
        <Mark name="info" size={mark} ink={INK2} weight={2.2} />
      </AtFirstLine>
      <Words size={15} line={1.35} ink={INK2} accessible style={styles.grow}>
        {t('service.run.noMenu')}
      </Words>
    </View>
  );
}

const stateOf = (now: Now, step: Step): StepState =>
  now.sent?.step === step ? 'waits' : now.sent != null || !isOnline(now) ? 'off' : 'on';

function Steps({
  now,
  room,
  short,
  changes,
  acts,
  beside,
}: {
  now: Now;
  room: ServiceRoom;
  short: boolean;
  changes: number;
  acts: LeadActs;
  beside: ReactNode;
}) {
  const speech = useSpeech();
  const { t, language } = speech;
  const words = storyWords(speech);
  const steps = stepsOf(now);
  const stacked = useStacked() || (short && language !== 'en');
  const course = room.course?.id;
  const any = steps.start || steps.fire != null || steps.next || steps.end;
  if (!any) return null;
  const unknown = now.sent?.stage === 'unknown';

  return (
    <PressZone stands={changes} strict style={styles.steps}>
      <View
        style={[styles.stepRow, stacked ? styles.stepsStacked : !short && styles.stepsOfAnIPad]}
        testID="lead.steps"
      >
        {unknown ? (
          <View style={stacked || short ? styles.whole : undefined}>
            <StepPress
              label={words.checkAgain}
              kind="second"
              state={isOnline(now) ? 'on' : 'off'}
              wide={short || stacked}
              lands="step"
              onPress={acts.checkAgain}
              testID="lead.checkAgain"
            />
          </View>
        ) : (
          <>
            {steps.start && (
              <StepPlace short={short} stacked={stacked}>
                <StepPress
                  label={t('service.run.start')}
                  state={stateOf(now, 'start')}
                  wide={short || stacked}
                  lands="step"
                  onPress={acts.start}
                  testID="lead.start"
                />
              </StepPlace>
            )}
            {steps.fire != null && (
              <StepPlace short={short} stacked={stacked}>
                <StepPress
                  label={
                    steps.fire === 'course'
                      ? t('service.run.fire', {
                          course: courseWord(
                            speech,
                            course != null && isCourse(course) ? course : MAIN,
                          ),
                        })
                      : words.fireAnother
                  }
                  kind={steps.fire === 'course' ? 'main' : 'second'}
                  state={stateOf(now, 'fire')}
                  wide={short || stacked}
                  lands="step"
                  onPress={acts.openFire}
                  testID="lead.fire"
                />
              </StepPlace>
            )}
            {(steps.next || steps.end) && (
              <StepPlace short={short} stacked={stacked}>
                <StepPress
                  label={t(steps.end ? 'service.run.end' : 'service.run.next')}
                  kind="second"
                  state={stateOf(now, steps.end ? 'end' : 'next')}
                  wide={short || stacked}
                  lands="step.second"
                  onPress={() => acts.ask(steps.end ? 'end' : 'next')}
                  testID={steps.end ? 'lead.end' : 'lead.next'}
                />
              </StepPlace>
            )}
          </>
        )}
        {beside != null && <View style={styles.beside}>{beside}</View>}
      </View>
      {!isOnline(now) && (
        <Strip
          look="ruby"
          glyph="wifiOff"
          words={t(
            room.phase === 'notStarted' ? 'service.run.offlineBefore' : 'service.run.offline',
          )}
          testID="lead.steps.offline"
        />
      )}
    </PressZone>
  );
}

function StepPlace({
  short,
  stacked,
  children,
}: {
  short: boolean;
  stacked: boolean;
  children: ReactNode;
}) {
  return <View style={short && !stacked ? styles.share : stacked && styles.whole}>{children}</View>;
}

/** What a step without an answer came to, read out as the page shows it. */
function Outcome({ now }: { now: Now }) {
  const speech = useSpeech();
  const { sent, result } = now;
  useReadOut(said(speech, sent, result));

  return null;
}

function said(
  speech: ReturnType<typeof useSpeech>,
  sent: Sent | null,
  result: Result | null,
): string | null {
  const { t } = speech;
  const words = storyWords(speech);
  const names = sent?.step === 'fire' ? sent.targets.map(nameOfTable) : [''];
  if (sent?.stage === 'checking')
    return spoken([t('service.run.failed'), ...names.map(words.checking[sent.step])]);
  if (sent?.stage === 'unknown')
    return spoken([t('service.run.failed'), ...names.map(words.unknown[sent.step])]);
  if (result?.kind !== 'found') return null;
  if (result.step === 'next' && result.course != null) return movedOn(speech, result.course);
  if (result.step === 'start' && result.course != null)
    return t('service.run.saidStarted', { course: courseWord(speech, result.course) });

  return result.step === 'end' ? t('service.run.saidEnded') : null;
}

/** When the next course is suggested: a way in, and a row for each course not yet fired. */
export function ThresholdsPress({
  open,
  across = false,
  onPress,
}: {
  open: boolean;
  across?: boolean;
  onPress: () => void;
}) {
  const { t } = useSpeech();
  const press = usePress();
  const ref = useLanding('thresholds');
  const mark = useMarkSize(16);

  return (
    <Pressable
      ref={ref}
      onPress={() => press(onPress)}
      style={({ pressed }) => [
        styles.thresholds,
        across && styles.thresholdsAcross,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={t('service.run.thresholds')}
      accessibilityState={{ expanded: open }}
      testID="lead.thresholds"
    >
      <Words size={15} line={1.3} weight="semibold" ink={tokens.colorAccent} style={styles.shrink}>
        {t('service.run.thresholds')}
      </Words>
      <View style={open && styles.turned}>
        <Mark name="down" size={mark} ink={tokens.colorAccent} weight={2.4} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  turned: { transform: [{ rotate: '180deg' }] },
  card: { paddingVertical: 14, paddingBottom: 14 },
  inside: { gap: 8 },
  says: { gap: 8 },
  title: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  dot: { width: 14, height: 14 },
  dotOn: {
    borderRadius: 7,
    backgroundColor: '#0A7F5E',
    boxShadow: '0 0 0 4px rgba(10,127,94,0.18)',
  },
  dotBefore: { borderRadius: 7, backgroundColor: BOARD.colorLine },
  dotEnded: { borderRadius: 4, backgroundColor: INK2 },
  under: { paddingLeft: 24 },
  lines: { gap: 2 },
  unseen: { position: 'absolute', left: 24, right: 0, top: 0, opacity: 0 },
  noMenu: { flexDirection: 'row', gap: 8 },
  steps: { gap: 8 },
  stepRow: { flexDirection: 'row', gap: 8, paddingTop: 2 },
  stepsStacked: { flexDirection: 'column' },
  stepsOfAnIPad: { flexWrap: 'wrap', alignItems: 'center', paddingTop: 6 },
  share: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  whole: { alignSelf: 'stretch', flexGrow: 1 },
  beside: { marginLeft: 'auto' },
  thresholds: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  thresholdsAcross: { justifyContent: 'space-between' },
});

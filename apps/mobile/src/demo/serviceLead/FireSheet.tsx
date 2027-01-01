import {
  type FireScope,
  type ServiceRoom,
  type ServiceRoomTable,
  courseRelation,
  fireTargets,
  isFiredAt,
  stillToFire,
} from '@soirely/domain';
import { type ReactNode, type Ref, Fragment, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { StationSheet } from '../kitchenStation/StationSheets.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Card, Hair, INK2, Strip, useLanding } from '../serviceNext/NextKit.tsx';
import { hourOf } from '../serviceNext/nextWords.ts';
import { PressZone } from '../serviceNext/PressZone.tsx';
import { StepPress } from '../serviceNext/StepPress.tsx';
import type { BodyHandle } from '../writeToGuests/WriteLayer.tsx';
import { useSpeech } from '../writeToGuests/WriteSpeech.tsx';
import { MAIN } from './leadEvening.ts';
import { OptionRow, SAID_RED } from './LeadKit.tsx';
import { type Now, type Open, isOnline } from './leadNow.ts';
import type { LeadActs } from './leadScreen.ts';
import { courseWord, storyWords } from './leadWords.ts';
import { isCourse, nameOfTable } from './leadWorld.ts';

const UPRIGHT = 480;
const scopeKey = (scope: FireScope) => (scope.kind === 'section' ? scope.id : scope.kind);

/** Which course, at which tables. What is sent is sent once; until its answer comes nothing in here can be changed. */
export function FireSheet({
  now,
  room,
  firing,
  asked,
  acts,
}: {
  now: Now;
  room: ServiceRoom;
  firing: Extract<Open, { kind: 'fire' }>;
  asked: number;
  acts: LeadActs;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const story = storyWords(speech);
  const { course, scope, ticked, error } = firing;
  const body = useRef<BodyHandle>(null);
  const tables = useRef<ViewInstance>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (error) body.current?.show(tables.current);
  }, [error, tries]);
  const word = courseWord(speech, course);
  const sent = now.sent != null;
  const online = isOnline(now);
  const of = (to: FireScope) => fireTargets(room, course, to, ticked);
  const targets = of(scope);
  const scopes: FireScope[] = [
    { kind: 'all' },
    ...room.sections.map(({ id }) => ({ kind: 'section' as const, id })),
    { kind: 'choose' },
  ];

  function offer(id: string): string {
    const count = stillToFire(room, id);
    const relation = courseRelation(room, id);
    if (relation === 'current') return t('service.run.offerNow', { count });
    if (relation === 'later') return t('service.run.offerLater');

    return count === 0
      ? t('service.run.offerEarlierNone')
      : t('service.run.offerEarlier', { count });
  }

  const nameOf = (to: FireScope) =>
    to.kind === 'section'
      ? (room.sections.find(({ id }) => id === to.id)?.name ?? '')
      : t(to.kind === 'all' ? 'service.run.scopeAll' : 'service.run.scopeChoose');

  function lineOf(to: FireScope): string {
    if (to.kind === 'choose') return t('service.run.scopeChooseLine');
    const [first, ...others] = of(to);
    if (first == null) return t('service.run.scopeNone');

    return others.length === 0
      ? story.oneTable(nameOfTable(first.key))
      : t('service.run.scopeCount', { count: others.length + 1 });
  }

  const relation = courseRelation(room, course);
  const choice =
    relation === 'earlier'
      ? t('service.run.choiceEarlier', {
          course: word,
          current: room.course == null ? '' : courseWord(speech, currentOf(room)),
        })
      : t(relation === 'later' ? 'service.run.choiceLater' : 'service.run.choiceCurrent', {
          course: word,
        });
  const [only] = targets;

  return (
    <StationSheet
      title={t('service.run.fire', { course: word })}
      close={t('service.run.dontFire')}
      closeOff={sent}
      onClose={acts.close}
      form={{ beside: 'dimmed', dialog: UPRIGHT }}
      lined
      body={body}
      foot={
        <PressZone stands={asked} strict isNew style={styles.go}>
          {!online && <Strip look="ruby" glyph="wifiOff" words={t('service.run.offline')} />}
          <StepPress
            label={
              only != null && targets.length === 1
                ? story.fireAtOne(word, nameOfTable(only.key))
                : t('service.run.fireAt', { course: word, count: targets.length })
            }
            state={sent ? 'waits' : online ? 'on' : 'off'}
            lands="fire.go"
            onPress={() => {
              setTries((was) => was + 1);
              acts.fire();
            }}
            testID="lead.fire.go"
          />
        </PressZone>
      }
      testID="lead.fireSheet"
    >
      <Part title={t('service.run.course')}>
        <Options>
          {room.courses.map(({ id, name }) => (
            <OptionRow
              key={id}
              name={name}
              line={offer(id)}
              on={id === course}
              still={sent}
              onPress={() => isCourse(id) && acts.changeFire({ course: id, ticked: [] })}
              testID={`lead.fire.course.${id}`}
            />
          ))}
        </Options>
      </Part>
      <Note words={choice} />
      <Part title={t('service.run.tables')}>
        <Options>
          {scopes.map((one) => (
            <OptionRow
              key={scopeKey(one)}
              name={nameOf(one)}
              line={lineOf(one)}
              on={scopeKey(one) === scopeKey(scope)}
              still={sent}
              onPress={() => acts.changeFire({ scope: one })}
              testID={`lead.fire.scope.${scopeKey(one)}`}
            />
          ))}
        </Options>
      </Part>
      {scope.kind === 'section' && <Note words={t('service.run.sectionNote')} />}
      {scope.kind === 'choose' && <Tables {...{ room, firing, sent, acts }} ref={tables} />}
    </StationSheet>
  );
}

const currentOf = ({ course }: ServiceRoom) =>
  course != null && isCourse(course.id) ? course.id : MAIN;

function Tables({
  room,
  firing: { course, ticked, error },
  sent,
  ref,
  acts,
}: {
  room: ServiceRoom;
  firing: Extract<Open, { kind: 'fire' }>;
  sent: boolean;
  ref: Ref<ViewInstance>;
  acts: LeadActs;
}) {
  const { t } = useSpeech();
  const refused = useLanding('fire.refused');
  const groups = [
    ...room.sections.map(({ id, name }) => ({
      name,
      tables: room.tables.filter((table) => table.section?.id === id),
    })),
    {
      name: t('service.run.inNoSection'),
      tables: room.tables.filter((table) => table.section == null),
    },
  ].filter(({ tables }) => tables.length > 0);

  function lineOf(table: ServiceRoomTable): string {
    const at = table.fired[course];
    if (at != null) return t('service.run.tableFired', { time: hourOf(at) });
    if (table.seated === 0) return t('service.run.tableNobody');

    return t(
      table.section == null ? 'service.run.tableSeatedNoSection' : 'service.run.tableSeated',
      {
        count: table.seated,
      },
    );
  }

  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.tables, error && styles.tablesRefused]}
      testID="lead.fire.tables"
    >
      {error && (
        <Words
          ref={refused}
          size={15}
          line={1.35}
          weight="semibold"
          ink={SAID_RED}
          accessible
          style={styles.refused}
          testID="lead.fire.refused"
        >
          {t('service.run.nothingTicked')}
        </Words>
      )}
      {groups.map(({ name, tables }) => (
        <Part key={name} title={name}>
          <Options>
            {tables.map((table) => {
              const fired = isFiredAt(table, course);

              return (
                <OptionRow
                  key={table.key}
                  kind="tick"
                  name={nameOfTable(table.key)}
                  line={lineOf(table)}
                  on={fired || ticked.includes(table.key)}
                  off={fired || table.seated === 0}
                  locked={fired}
                  still={sent}
                  onPress={() => acts.tick(table.key)}
                  testID={`lead.fire.table.${table.key}`}
                />
              );
            })}
          </Options>
        </Part>
      ))}
    </View>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Words
        size={15}
        line={1.3}
        weight="bold"
        accessible
        accessibilityRole="header"
        style={styles.heading}
      >
        {title}
      </Words>
      {children}
    </View>
  );
}

/** Rows of a choice in one card, with a line between each two. */
export function Options({ children }: { children: ReactNode[] }) {
  return (
    <Card style={styles.options}>
      {children.map((row, index) => (
        <Fragment key={index}>
          {index > 0 && <Hair inset={34} />}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

const Note = ({ words }: { words: string }) => (
  <Words size={14} line={1.4} ink={INK2} accessible style={styles.note}>
    {words}
  </Words>
);

const styles = StyleSheet.create({
  go: { gap: 10 },
  heading: { paddingTop: 10, paddingBottom: 6, paddingHorizontal: 4 },
  options: {
    paddingTop: 2,
    paddingBottom: 2,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: 18,
  },
  note: { paddingHorizontal: 4 },
  tables: { gap: 4 },
  tablesRefused: {
    marginHorizontal: -10,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: tokens.colorBrokenTint,
  },
  refused: { paddingHorizontal: 4 },
});

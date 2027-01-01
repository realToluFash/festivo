import { refusalSaid } from '@soirely/api-client';
import {
  type FireResult,
  type FireScope,
  type Freshness,
  type ServiceRoom,
  type ServiceRoomTable,
  SUGGEST_AT_MAX,
  SUGGEST_AT_MIN,
  courseRelation,
  fireTargets,
  hourContext,
  isFiredAt,
  nextCourse,
  roomControls,
  shownCues,
  steppableCourses,
  steppedSuggestAt,
  stillToFire,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import {
  type ReactNode,
  type Ref,
  type RefObject,
  createRef,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { blockName } from '../kit/blockName.ts';
import { serviceClock } from '../kit/serviceClock.ts';
import { useServiceRoom } from '../kit/useServiceRoom.ts';
import { roomShape } from '../kit/serviceUpright.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { DestructiveButton, PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { Strip } from './FloorScreen.tsx';
import { ServiceGoing } from './ServiceGoing.tsx';
import { ServiceQueue } from './ServiceQueue.tsx';
import { ServiceWholeRoom } from './ServiceWholeRoom.tsx';
import { Glyph } from './Glyph.tsx';
import { RadioMark } from './RadioMark.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { useReadOut } from './ReadOut.tsx';
import { openerIntoSight } from './intoView.ts';
import { SHEET_GRABBER_STRIP, Sheet, SheetScrollView } from './Sheet.tsx';
import { Text } from './Text.tsx';
import { BodyTitle } from './Title.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { type RefusedAt, serviceRefusalTitle } from './serviceRefusalTitle.ts';

interface Firing {
  course: string;
  scope: FireScope;
  ticked: string[];
  error: boolean;
}

type Confirming = 'next' | 'end' | null;

type Focus = 'fire' | 'next' | 'end' | 'start' | 'title' | null;

interface Refusal {
  at: RefusedAt;
  course: string;
  line: string;
}

function slot(at: string): { time: string; context?: 'hour1' } {
  const time = serviceClock(at, dateLocale());

  return { time, ...hourContext(time) };
}

function useWords() {
  const { t, i18n } = useTranslation();
  const word = (name: string) => name.toLocaleLowerCase(i18n.language);

  return { t, word, language: i18n.language };
}

function courseOf(room: ServiceRoom, id: string) {
  return room.courses.find((course) => course.id === id);
}

function scopeName(t: TFunction, room: ServiceRoom, scope: FireScope): string {
  if (scope.kind === 'all') return t('service.run.scopeAll');
  if (scope.kind === 'choose') return t('service.run.scopeChoose');

  return room.sections.find((section) => section.id === scope.id)?.name ?? '';
}

/** Service (sc-4009): the app's Service tab, the web's Service page as /demo/service-fire draws it; on a phone, How it's going under it for service.manage (sc-34107), and on a tablet on its side the whole room. */
export interface BackTo {
  onBack: () => void;
  label: string;
  from: 'overview' | 'night' | null;
}

export function ServiceTab({
  eventId,
  event,
  manage,
  back,
  onGoToTable,
  onTeam,
  barRefs,
}: {
  eventId: string;
  event: string;
  /** Without service.manage the room shows no control, no cue and no Alerts (sc-4026). */
  manage: boolean;
  back: BackTo;
  /** An alert's Go to table on the phone, which opens that table on Floor (sc-34107). */
  onGoToTable: (table: string) => void;
  onTeam?: ((place: string) => void) | undefined;
  /** The service tab bar's tabs shown, where Tab leaves Plan and the docked panel for (sc-146603). */
  barRefs?: readonly RefObject<ViewInstance | null>[] | undefined;
}) {
  const { t } = useTranslation();
  const { seen, freshness, happening, answered, retry } = useServiceRoom(eventId);

  if (seen.kind !== 'shown') {
    return (
      <View style={[styles.grow, styles.centred]}>
        <BackLink back={back} />
        <Text size={16} weight="medium">
          {t(seen.kind === 'loading' ? 'service.run.loading' : 'service.run.failed')}
        </Text>
        {seen.kind !== 'loading' && (
          <SecondaryButton
            label={t('service.run.tryAgain')}
            onPress={retry}
            testID="service.retry"
          />
        )}
      </View>
    );
  }

  return (
    <Room
      eventId={eventId}
      event={event}
      manage={manage}
      back={back}
      room={seen.room}
      freshness={freshness}
      happening={happening}
      answered={answered}
      reread={retry}
      onGoToTable={onGoToTable}
      onTeam={onTeam}
      barRefs={barRefs}
    />
  );
}

export function BackLink({ back, ref }: { back: BackTo; ref?: Ref<ViewInstance> | undefined }) {
  return (
    <Pressable
      ref={ref}
      onPress={back.onBack}
      accessibilityRole="button"
      accessibilityLabel={back.label}
      style={styles.back}
      testID="service.back"
    >
      <View style={styles.backTo}>
        {back.from != null && (
          <Text size={15} weight="semibold" style={styles.accent} importantForAccessibility="no">
            ‹
          </Text>
        )}
        <Text size={15} weight="semibold" style={styles.accent}>
          {back.label}
        </Text>
      </View>
    </Pressable>
  );
}

function Room({
  eventId,
  event,
  manage,
  back,
  room,
  freshness,
  happening,
  answered,
  reread,
  onGoToTable,
  onTeam,
  barRefs,
}: {
  eventId: string;
  event: string;
  manage: boolean;
  back: BackTo;
  room: ServiceRoom;
  freshness: Freshness;
  happening: boolean;
  answered: (room: ServiceRoom) => void;
  reread: () => void;
  onGoToTable: (table: string) => void;
  onTeam?: ((place: string) => void) | undefined;
  barRefs: readonly RefObject<ViewInstance | null>[] | undefined;
}) {
  const { t, word, language } = useWords();
  const kind = useLayout().kind;
  const wide = kind === 'tabletLandscape';
  const shape = roomShape(kind);
  const pad = kind === 'phone' ? tokens.spaceXl : 28;
  const [firing, setFiring] = useState<Firing | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [result, setResult] = useState<string[]>([]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [say, setSay] = useState<{ words: string; n: number } | null>(null);
  const [queueSheet, setQueueSheet] = useState<string | null>(null);
  const queueOpener = useRef<ViewInstance | null>(null);
  const roomScroll = useRef<ScrollViewInstance | null>(null);
  const roomOffset = useRef(0);
  const roomOrigin = useRef(0);
  const [offlineTried, setOfflineTried] = useState(false);
  const [thresholdsOpen, setThresholdsOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const fireRef = useRef<ViewInstance | null>(null);
  const backRef = useRef<ViewInstance | null>(null);
  const nextRef = useRef<ViewInstance | null>(null);
  const endRef = useRef<ViewInstance | null>(null);
  const startRef = useRef<ViewInstance | null>(null);
  const thresholdsRef = useRef<ViewInstance | null>(null);
  const promptLaterRef = useRef<ViewInstance | null>(null);
  const promptGoRef = useRef<ViewInstance | null>(null);
  const suggestLaterRef = useRef<ViewInstance | null>(null);
  const suggestGoRef = useRef<ViewInstance | null>(null);
  const titleRef = useRef<ViewInstance | null>(null);
  const refusalRef = useRef<ViewInstance | null>(null);
  const focusTo = useRef<Focus>(null);
  const online = freshness.state !== 'noConnection';
  const controls = roomControls(room, manage, happening);
  const cues = shownCues(room, { manage, online, now });
  const stepsShown = thresholdsOpen && controls.fire && steppableCourses(room).length > 0;
  const stepIds = steppableCourses(room)
    .map((one) => one.id)
    .join(' ');
  const stepRefs = useMemo(
    () =>
      new Map(
        stepIds
          .split(' ')
          .filter((id) => id !== '')
          .flatMap((id) => [
            [`${id}.down`, createRef<ViewInstance>()] as const,
            [`${id}.up`, createRef<ViewInstance>()] as const,
          ]),
      ),
    [stepIds],
  );

  useReadOut(say?.words ?? null, { answer: say?.n ?? 0 });

  useEffect(() => {
    if (cues.held == null) return;
    const wait = new Date(cues.held.until).getTime() - Date.now();
    const timer = setTimeout(() => setNow(new Date()), Math.max(wait, 0) + 500);

    return () => clearTimeout(timer);
  }, [cues.held]);

  useEffect(() => {
    const to = focusTo.current;
    if (to == null) return;
    focusTo.current = null;
    const target = { fire: fireRef, next: nextRef, end: endRef, start: startRef, title: titleRef }[
      to
    ];
    moveScreenReaderFocus(target.current);
  });

  useEffect(() => {
    if (refusal == null) return;
    moveScreenReaderFocus(refusalRef.current);
    // The closed sheet hands focus back to its opener once it has settled; the card has to take it after that.
    const after = setTimeout(() => moveScreenReaderFocus(refusalRef.current), SETTLED_MS);

    return () => clearTimeout(after);
  }, [refusal]);

  const said = (words: string) => setSay((was) => ({ words, n: (was?.n ?? 0) + 1 }));
  const land = (focus: Focus) => {
    focusTo.current = focus;
  };

  const offlineLine = t(
    room.phase === 'notStarted' ? 'service.run.offlineBefore' : 'service.run.offline',
  );

  function closeQueue(): void {
    setQueueSheet(null);
    openerIntoSight(
      { ref: roomScroll, offset: roomOffset, origin: roomOrigin },
      queueOpener.current,
    );
  }

  function tryOffline(): boolean {
    if (online) return false;
    setOfflineTried(true);
    said(offlineLine);

    return true;
  }

  function refuse(error: unknown, at: RefusedAt, course = '') {
    land(null);
    setFiring(null);
    setConfirming(null);
    setResult([]);
    setRefusal({ at, course, line: refusalSaid(error, t('service.run.failed')) });
    reread();
  }

  async function send(
    call: () => Promise<ServiceRoom>,
    saying: (room: ServiceRoom) => string,
    at?: RefusedAt,
    course?: string,
  ) {
    try {
      const next = await call();
      answered(next);
      setRefusal(null);
      said(saying(next));
    } catch (error) {
      if (at != null) refuse(error, at, course);
      else said(refusalSaid(error, t('service.run.failed')));
    }
  }

  function openFire(course = room.course?.id) {
    if (course == null || tryOffline()) return;
    setResult([]);
    setRefusal(null);
    setFiring({ course, scope: { kind: 'all' }, ticked: [], error: false });
  }

  function fired(fire: Firing, answer: FireResult, next: ServiceRoom): string[] {
    const name = courseOf(room, fire.course)?.name ?? '';
    const names = new Map(room.tables.map((table) => [table.key, blockName(t, table)]));

    if (answer.fired.length === 0 && answer.refused.length === 0) {
      return [
        t('service.run.nothingChanged', { course: name, scope: scopeName(t, room, fire.scope) }),
      ];
    }

    return [
      t('service.run.fired', { course: name, count: answer.fired.length }),
      ...answer.refused.map((one) =>
        t('service.run.refused', { table: names.get(one.table) ?? one.table }),
      ),
      ...(answer.movedTo != null && next.course != null
        ? [t('service.run.movedOn', { course: word(next.course.name) })]
        : []),
    ];
  }

  async function pressFire(fire: Firing): Promise<boolean> {
    if (tryOffline()) return false;
    if (fire.scope.kind === 'choose' && fire.ticked.length === 0) {
      setFiring({ ...fire, error: true });
      said(t('service.run.nothingTicked'));
      return true;
    }
    const scope =
      fire.scope.kind === 'section'
        ? { section: fire.scope.id }
        : fire.scope.kind === 'choose'
          ? { tables: fire.ticked }
          : {};

    try {
      const answer = await api.fireCourse(eventId, fire.course, scope);
      const lines = fired(fire, answer.result, answer.room);
      answered(answer.room);
      land('fire');
      setFiring(null);
      setRefusal(null);
      setResult(lines);
      said(lines.join(' '));
    } catch (error) {
      refuse(error, 'fire', courseOf(room, fire.course)?.name);
    }

    return false;
  }

  const refusalCard =
    refusal == null ? null : (
      <RefusalCard
        title={serviceRefusalTitle(t, language, refusal.at, refusal.course)}
        line={refusal.line}
        refusalRef={refusalRef}
      />
    );

  const top = (
    <>
      <BackLink back={back} ref={backRef} />
      <View style={styles.header}>
        <BodyTitle ref={titleRef} size={wide ? 28 : 30} accessibilityRole="header">
          {t('service.run.title')}
        </BodyTitle>
        <Text size={15} weight="medium" style={styles.secondary}>
          {event}
        </Text>
        {shape !== 'column' && <Strip freshness={freshness} marksNotStarted />}
        <Bar
          room={room}
          online={online}
          controls={controls}
          offlineLine={offlineLine}
          offlineTried={offlineTried}
          thresholdsOpen={thresholdsOpen}
          refusal={refusal?.at === 'threshold' ? refusalCard : null}
          fireRef={fireRef}
          nextRef={nextRef}
          endRef={endRef}
          startRef={startRef}
          thresholdsRef={thresholdsRef}
          stepRefs={stepRefs}
          wide={wide}
          onThresholds={() => setThresholdsOpen((open) => !open)}
          onStart={() => {
            if (tryOffline()) return;
            land('fire');
            void send(
              () => api.startService(eventId),
              (next) => t('service.run.saidStarted', { course: word(next.course?.name ?? '') }),
              'start',
            );
          }}
          onFire={() => openFire()}
          onConfirm={(which) => {
            if (tryOffline()) return;
            setRefusal(null);
            setConfirming(which);
          }}
          onStep={(courseId, percent) => {
            if (tryOffline()) return;
            const name = courseOf(room, courseId)?.name ?? '';
            void send(
              () => api.suggestCourseAt(eventId, courseId, percent),
              () => t('service.run.thresholdSaid', { course: name, percent }),
              'threshold',
              name,
            );
          }}
        />
        {shape === 'column' && <Strip freshness={freshness} marksNotStarted />}
      </View>
      {(refusal?.at !== 'threshold' || !stepsShown) && refusalCard}
      {result.length > 0 && (
        <View style={[styles.card, styles.result]} testID="service.result">
          <Glyph name="tick" size={18} ink={tokens.colorInk} />
          <View style={styles.grow}>
            {result.map((line) => (
              <Text key={line} size={15} weight="semibold">
                {line}
              </Text>
            ))}
          </View>
        </View>
      )}
      {cues.prompt != null && (
        <Cue
          title={t('service.run.prompt', {
            item: cues.prompt.item.title,
            course: word(cues.prompt.course.name),
          })}
          why={t('service.run.promptWhy', {
            item: cues.prompt.item.title,
            course: word(cues.prompt.course.name),
          })}
          later={t('service.run.notNow')}
          go={t('service.run.fireNow', { course: word(cues.prompt.course.name) })}
          onLater={() => {
            const course = cues.prompt?.course.id ?? '';
            land('fire');
            void send(
              () => api.notNowCourse(eventId, course),
              () => t('service.run.saidPromptDismissed'),
            );
          }}
          onGo={() => openFire(cues.prompt?.course.id)}
          laterRef={promptLaterRef}
          goRef={promptGoRef}
          id="prompt"
        />
      )}
      {cues.suggestion != null && (
        <Cue
          title={t('service.run.suggestion', {
            served: cues.suggestion.served,
            count: cues.suggestion.of,
            course: cues.suggestion.after.name,
          })}
          why={t('service.run.suggestionWhy', {
            course: cues.suggestion.course.name,
            percent: courseOf(room, cues.suggestion.course.id)?.suggestAt ?? 0,
            current: word(cues.suggestion.after.name),
          })}
          later={t('service.run.notYet')}
          go={t('service.run.fireNow', { course: word(cues.suggestion.course.name) })}
          onLater={() => {
            const course = cues.suggestion?.course.id ?? '';
            land('fire');
            void send(
              () => api.notYetCourse(eventId, course),
              (next) =>
                t(
                  'service.run.saidHeld',
                  slot(next.suggestion?.heldUntil ?? new Date().toISOString()),
                ),
            );
          }}
          onGo={() => openFire(cues.suggestion?.course.id)}
          laterRef={suggestLaterRef}
          goRef={suggestGoRef}
          id="suggest"
        />
      )}
      {cues.held != null && cues.suggestion == null && (
        <View style={styles.line}>
          <Glyph name="info" size={16} ink={tokens.colorInkSecondary} />
          <Text size={14} weight="medium" style={[styles.secondary, styles.grow]}>
            {t('service.run.comesBack', {
              course: word(cues.held.course),
              ...slot(cues.held.until),
            })}
          </Text>
        </View>
      )}
    </>
  );
  const contentStyle = [styles.body, { paddingHorizontal: pad }];

  return (
    <View style={styles.grow}>
      {shape !== 'phone' ? (
        <ServiceWholeRoom
          eventId={eventId}
          phase={room.phase}
          shape={shape}
          top={top}
          topRefs={[
            backRef,
            ...(online ? [startRef, fireRef, nextRef, endRef] : []),
            thresholdsRef,
            ...stepRefs.values(),
            promptLaterRef,
            promptGoRef,
            suggestLaterRef,
            suggestGoRef,
          ]}
          barRefs={barRefs}
          contentStyle={contentStyle}
          onTeam={onTeam}
        />
      ) : (
        <ScrollView
          ref={roomScroll}
          onScroll={(event) => {
            roomOffset.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          contentContainerStyle={contentStyle}
          removeClippedSubviews={false}
          testID="service.room"
        >
          {top}
          {manage && (
            <ServiceGoing
              eventId={eventId}
              freshness={freshness}
              wide={false}
              started={room.phase === 'on'}
              onGoToTable={(alert) => onGoToTable(alert.table)}
              onTeam={onTeam}
              queue={{
                selected: queueSheet,
                onSelect: (section, row) => {
                  queueOpener.current = row;
                  setQueueSheet(section);
                },
                onRow: (section, row) => {
                  if (section === queueSheet) queueOpener.current = row;
                },
                renderPanel: (withList) => (
                  <ServiceQueue
                    eventId={eventId}
                    manage={manage}
                    online={online}
                    layout="phone"
                    section={queueSheet}
                    onSection={(section, row) => {
                      queueOpener.current = row;
                      setQueueSheet(section);
                    }}
                    withList={withList}
                    sheet={{
                      open: queueSheet != null,
                      onClose: closeQueue,
                      opener: queueOpener,
                    }}
                  />
                ),
              }}
            />
          )}
        </ScrollView>
      )}
      <FireSheet
        room={room}
        firing={firing}
        online={online}
        offlineLine={offlineLine}
        offlineTried={offlineTried}
        opener={fireRef}
        wide={wide}
        onChange={setFiring}
        onFire={(fire) => pressFire(fire)}
        onClose={() => {
          land('fire');
          setFiring(null);
        }}
      />
      <ConfirmSheet
        room={room}
        confirming={confirming}
        opener={confirming === 'end' ? endRef : nextRef}
        onClose={() => {
          land(confirming === 'end' ? 'end' : 'next');
          setConfirming(null);
        }}
        onConfirm={() => {
          if (tryOffline()) return;
          const ending = confirming === 'end';
          setConfirming(null);
          land(ending ? 'title' : 'fire');
          void send(
            () => (ending ? api.endService(eventId) : api.nextServiceCourse(eventId)),
            (next) =>
              ending
                ? t('service.run.saidEnded')
                : t('service.run.movedOn', { course: word(next.course?.name ?? '') }),
            ending ? 'end' : 'next',
          );
        }}
      />
    </View>
  );
}

function RefusalCard({
  title,
  line,
  refusalRef,
}: {
  title: string;
  line: string;
  refusalRef: RefObject<ViewInstance | null>;
}) {
  return (
    <View
      ref={refusalRef}
      accessible
      accessibilityLabel={`${title} ${line}`}
      style={styles.refusal}
      testID="service.refusal"
    >
      <Glyph name="warn" size={18} ink={tokens.colorBrokenText} />
      <View style={styles.grow}>
        <Text size={15} weight="semibold" style={styles.refusalTitle}>
          {title}
        </Text>
        <Text size={15}>{line}</Text>
      </View>
    </View>
  );
}

function Bar({
  room,
  online,
  controls,
  offlineLine,
  offlineTried,
  thresholdsOpen,
  refusal,
  fireRef,
  nextRef,
  endRef,
  startRef,
  thresholdsRef,
  stepRefs,
  wide,
  onThresholds,
  onStart,
  onFire,
  onConfirm,
  onStep,
}: {
  room: ServiceRoom;
  online: boolean;
  controls: ReturnType<typeof roomControls>;
  offlineLine: string;
  offlineTried: boolean;
  thresholdsOpen: boolean;
  refusal: ReactNode;
  fireRef: RefObject<ViewInstance | null>;
  nextRef: RefObject<ViewInstance | null>;
  endRef: RefObject<ViewInstance | null>;
  startRef: RefObject<ViewInstance | null>;
  thresholdsRef: RefObject<ViewInstance | null>;
  stepRefs: ReadonlyMap<string, RefObject<ViewInstance | null>>;
  wide: boolean;
  onThresholds: () => void;
  onStart: () => void;
  onFire: () => void;
  onConfirm: (which: 'next' | 'end') => void;
  onStep: (courseId: string, percent: number) => void;
}) {
  const { t, word } = useWords();
  const off = !online;
  const steps = steppableCourses(room);
  const course = room.course;
  const line =
    room.phase === 'notStarted'
      ? t('service.run.lineNotStarted')
      : room.phase === 'ended' || course == null
        ? t('service.run.lineEnded')
        : t('service.run.line', {
            course: course.name,
            number: course.number,
            total: room.courses.length,
            ...slot(course.since),
          });

  return (
    <View style={styles.bar}>
      <View style={styles.line}>
        <View style={[styles.phase, PHASE[room.phase]]} />
        <Text
          size={16}
          weight="semibold"
          style={[styles.grow, styles.number]}
          testID="service.line"
        >
          {line}
        </Text>
      </View>
      {controls.noMenu && (
        <View style={styles.line}>
          <Glyph name="info" size={16} ink={tokens.colorInkSecondary} />
          <Text size={15} weight="medium" style={[styles.secondary, styles.grow]}>
            {t('service.run.noMenu')}
          </Text>
        </View>
      )}
      {(controls.start || controls.fire) && (
        <View style={styles.controls}>
          {controls.start && (
            <PrimaryButton
              ref={startRef}
              label={t('service.run.start')}
              off={off}
              onPress={onStart}
              testID="service.start"
            />
          )}
          {controls.fire && course != null && (
            <PrimaryButton
              ref={fireRef}
              label={t('service.run.fire', { course: word(course.name) })}
              off={off}
              grow={!wide}
              onPress={onFire}
              testID="service.fire"
            />
          )}
          {controls.next && (
            <SecondaryButton
              ref={nextRef}
              label={t('service.run.next')}
              off={off}
              grow={!wide}
              onPress={() => onConfirm('next')}
              testID="service.next"
            />
          )}
          {controls.end && (
            <SecondaryButton
              ref={endRef}
              label={t('service.run.end')}
              off={off}
              grow={!wide}
              onPress={() => onConfirm('end')}
              testID="service.end"
            />
          )}
        </View>
      )}
      {room.phase === 'ended' && (
        <Text size={14} style={styles.secondary}>
          {t('service.run.endedLine')}
        </Text>
      )}
      {off && (controls.start || controls.fire) && (
        <Offline line={offlineLine} tried={offlineTried} />
      )}
      {controls.fire && steps.length > 0 && (
        <View style={styles.thresholds}>
          <View style={styles.start}>
            <QuietButton
              ref={thresholdsRef}
              label={`${t('service.run.thresholds')} ${thresholdsOpen ? '▴' : '▾'}`}
              accessibilityLabel={t('service.run.thresholds')}
              onPress={onThresholds}
              testID="service.thresholds"
            />
          </View>
          {thresholdsOpen && refusal}
          {thresholdsOpen &&
            steps.map((one) => {
              const v = one.suggestAt;
              const lower = off || v <= SUGGEST_AT_MIN;
              const raise = off || v >= SUGGEST_AT_MAX;
              const label = t('service.run.thresholdGroup', { course: word(one.name) });
              const value = t('service.run.thresholdValue', { percent: v });

              return (
                <View key={one.id} style={styles.stepRow}>
                  <View style={styles.grow}>
                    <Text size={16} weight="semibold">
                      {one.name}
                    </Text>
                    <Text size={13} style={styles.secondary}>
                      {t('service.run.thresholdHint')}
                    </Text>
                  </View>
                  <Pressable
                    ref={stepRefs.get(`${one.id}.down`)}
                    onPress={() => v > SUGGEST_AT_MIN && onStep(one.id, steppedSuggestAt(v, -1))}
                    accessibilityRole="button"
                    accessibilityLabel={t('service.run.thresholdLower', { course: word(one.name) })}
                    accessibilityState={{ disabled: lower }}
                    style={[styles.step, lower && styles.stepOff]}
                    testID={`service.step.${one.id}.down`}
                  >
                    <Text size={20} weight="semibold">
                      −
                    </Text>
                  </Pressable>
                  <Text
                    size={17}
                    weight="bold"
                    style={[styles.stepValue, styles.number]}
                    accessibilityLabel={`${label} ${value}`}
                  >
                    {value}
                  </Text>
                  <Pressable
                    ref={stepRefs.get(`${one.id}.up`)}
                    onPress={() => v < SUGGEST_AT_MAX && onStep(one.id, steppedSuggestAt(v, 1))}
                    accessibilityRole="button"
                    accessibilityLabel={t('service.run.thresholdRaise', { course: word(one.name) })}
                    accessibilityState={{ disabled: raise }}
                    style={[styles.step, raise && styles.stepOff]}
                    testID={`service.step.${one.id}.up`}
                  >
                    <Text size={20} weight="semibold">
                      +
                    </Text>
                  </Pressable>
                </View>
              );
            })}
        </View>
      )}
    </View>
  );
}

function Offline({ line, tried }: { line: string; tried: boolean }) {
  return (
    <View style={[styles.line, tried && styles.offlineTried]} testID="service.offline">
      <Glyph name="wifiOff" size={16} ink={tokens.colorInk} />
      <Text size={14} weight="semibold" style={styles.grow}>
        {line}
      </Text>
    </View>
  );
}

function Cue({
  title,
  why,
  later,
  go,
  onLater,
  onGo,
  laterRef,
  goRef,
  id,
}: {
  title: string;
  why: string;
  later: string;
  go: string;
  onLater: () => void;
  onGo: () => void;
  laterRef: RefObject<ViewInstance | null>;
  goRef: RefObject<ViewInstance | null>;
  id: string;
}) {
  return (
    <View style={styles.cue} testID={`service.${id}`}>
      <View style={styles.line}>
        <Glyph name="flame" size={20} ink={tokens.colorAccentText} />
        <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
      </View>
      <Text size={14} style={styles.secondary}>
        {why}
      </Text>
      <View style={styles.cueActions}>
        <SecondaryButton
          ref={laterRef}
          label={later}
          link
          onPress={onLater}
          testID={`service.${id}.later`}
        />
        <PrimaryButton ref={goRef} label={go} onPress={onGo} testID={`service.${id}.go`} />
      </View>
    </View>
  );
}

function FireSheet({
  room,
  firing,
  online,
  offlineLine,
  offlineTried,
  opener,
  wide,
  onChange,
  onFire,
  onClose,
}: {
  room: ServiceRoom;
  firing: Firing | null;
  online: boolean;
  offlineLine: string;
  offlineTried: boolean;
  opener: RefObject<ViewInstance | null>;
  wide: boolean;
  onChange: (firing: Firing) => void;
  onFire: (firing: Firing) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t, word } = useWords();
  const firstRef = useRef<ViewInstance | null>(null);
  const [focusFirst, setFocusFirst] = useState(0);

  useEffect(() => {
    if (focusFirst > 0) moveScreenReaderFocus(firstRef.current);
  }, [focusFirst]);

  return (
    <Sheet
      open={firing != null}
      onClose={onClose}
      scrimLabel={t('service.run.dontFire')}
      opener={opener}
      docked={wide}
      testID="service.sheet"
    >
      {firing != null && (
        <FireChoice
          room={room}
          firing={firing}
          online={online}
          offlineLine={offlineLine}
          offlineTried={offlineTried}
          firstRef={firstRef}
          onChange={onChange}
          onFire={(fire) =>
            void onFire(fire).then((nothing) => nothing && setFocusFirst((n) => n + 1))
          }
          onClose={onClose}
          t={t}
          word={word}
        />
      )}
    </Sheet>
  );
}

function FireChoice({
  room,
  firing,
  online,
  offlineLine,
  offlineTried,
  firstRef,
  onChange,
  onFire,
  onClose,
  t,
  word,
}: {
  room: ServiceRoom;
  firing: Firing;
  online: boolean;
  offlineLine: string;
  offlineTried: boolean;
  firstRef: RefObject<ViewInstance | null>;
  onChange: (firing: Firing) => void;
  onFire: (firing: Firing) => void;
  onClose: () => void;
  t: TFunction;
  word: (name: string) => string;
}) {
  const phone = useLayout().kind === 'phone';
  const name = courseOf(room, firing.course)?.name ?? '';
  const current = room.course?.name ?? '';
  const relation = courseRelation(room, firing.course);
  const scopes: FireScope[] = [
    { kind: 'all' },
    ...room.sections.map((section) => ({ kind: 'section' as const, id: section.id })),
    { kind: 'choose' },
  ];
  const scopeKey = (scope: FireScope) => (scope.kind === 'section' ? scope.id : scope.kind);
  const groups = [
    ...room.sections.map((section) => ({
      name: section.name,
      tables: room.tables.filter((table) => table.section?.id === section.id),
    })),
    {
      name: t('service.run.inNoSection'),
      tables: room.tables.filter((table) => table.section == null),
    },
  ].filter((group) => group.tables.length > 0);
  const targets = fireTargets(room, firing.course, firing.scope, firing.ticked).length;
  const first = room.tables.find((table) => table.seated > 0 && !isFiredAt(table, firing.course));

  function offer(courseId: string): string {
    const count = stillToFire(room, courseId);
    const relation = courseRelation(room, courseId);

    if (relation === 'current') return t('service.run.offerNow', { count });
    if (relation === 'later') return t('service.run.offerLater');

    return count === 0
      ? t('service.run.offerEarlierNone')
      : t('service.run.offerEarlier', { count });
  }

  function scopeLine(scope: FireScope): string {
    if (scope.kind === 'choose') return t('service.run.scopeChooseLine');
    const count = fireTargets(room, firing.course, scope).length;

    return count === 0 ? t('service.run.scopeNone') : t('service.run.scopeCount', { count });
  }

  function tableLine(table: ServiceRoomTable): string {
    const at = table.fired[firing.course];

    if (at != null) return t('service.run.tableFired', slot(at));
    if (table.seated === 0) return t('service.run.tableNobody');

    return table.section == null
      ? t('service.run.tableSeatedNoSection', { count: table.seated })
      : t('service.run.tableSeated', { count: table.seated });
  }

  const choice =
    relation === 'earlier'
      ? t('service.run.choiceEarlier', { course: word(name), current: word(current) })
      : relation === 'later'
        ? t('service.run.choiceLater', { course: word(name) })
        : t('service.run.choiceCurrent', { course: word(name) });

  return (
    <SheetScrollView
      holdsHeading
      style={styles.sheetScroll}
      contentContainerStyle={[styles.sheet, phone && styles.sheetUnderGrabber]}
      bounces={false}
      testID="service.sheet.scroll"
    >
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('service.run.fire', { course: word(name) })}
      </Text>
      <Text size={14} weight="semibold">
        {t('service.run.course')}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {room.courses.map((one) => (
          <Option
            key={one.id}
            on={firing.course === one.id}
            name={one.name}
            line={offer(one.id)}
            onPress={() => onChange({ ...firing, course: one.id, ticked: [], error: false })}
            testID={`service.course.${one.id}`}
          />
        ))}
      </View>
      <Text size={14} style={styles.secondary}>
        {choice}
      </Text>
      <Text size={14} weight="semibold">
        {t('service.run.tables')}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {scopes.map((scope) => (
          <Option
            key={scopeKey(scope)}
            on={scopeKey(firing.scope) === scopeKey(scope)}
            name={scopeName(t, room, scope)}
            line={scopeLine(scope)}
            onPress={() => onChange({ ...firing, scope, error: false })}
            testID={`service.scope.${scopeKey(scope)}`}
          />
        ))}
      </View>
      {firing.scope.kind === 'section' && (
        <Text size={14} style={styles.secondary}>
          {t('service.run.sectionNote')}
        </Text>
      )}
      {firing.scope.kind === 'choose' && (
        <View style={[styles.tables, firing.error && styles.tablesError]}>
          {firing.error && (
            <Text size={15} weight="semibold" style={styles.error}>
              {t('service.run.nothingTicked')}
            </Text>
          )}
          {groups.map((group) => (
            <View key={group.name} style={styles.group}>
              <Text size={13} weight="semibold" style={styles.secondary}>
                {group.name}
              </Text>
              {group.tables.map((table) => {
                const done = isFiredAt(table, firing.course);
                const nobody = table.seated === 0 && !done;
                const locked = done || nobody;
                const ticked = done || firing.ticked.includes(table.key);
                const tableWord = blockName(t, table);

                return (
                  <Pressable
                    key={table.key}
                    ref={table.key === first?.key ? firstRef : undefined}
                    onPress={() => {
                      if (locked) return;
                      onChange({
                        ...firing,
                        error: false,
                        ticked: firing.ticked.includes(table.key)
                          ? firing.ticked.filter((key) => key !== table.key)
                          : [...firing.ticked, table.key],
                      });
                    }}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${tableWord}. ${tableLine(table)}`}
                    accessibilityState={{ checked: ticked, disabled: locked }}
                    style={[
                      styles.table,
                      locked && styles.tableLocked,
                      nobody && styles.tableNobody,
                    ]}
                    testID={`service.table.${table.key}`}
                  >
                    <View style={[styles.box, ticked && styles.boxOn, done && styles.boxLocked]}>
                      {ticked && <Glyph name="tick" size={14} ink={tokens.colorCard} />}
                    </View>
                    <View style={styles.grow}>
                      <Text size={16} weight="semibold">
                        {tableWord}
                      </Text>
                      <View style={styles.wrap}>
                        {done && <Glyph name="lock" size={13} ink={tokens.colorInkSecondary} />}
                        {nobody && <View style={styles.nobodyRing} />}
                        <Text size={13} style={styles.secondary}>
                          {tableLine(table)}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
      {!online && <Offline line={offlineLine} tried={offlineTried} />}
      <View style={styles.sheetActions}>
        <PrimaryButton
          label={t('service.run.fireAt', { course: word(name), count: targets })}
          off={!online}
          onPress={() => onFire(firing)}
          testID="service.fire.go"
        />
        <SecondaryButton
          label={t('service.run.dontFire')}
          link
          onPress={onClose}
          testID="service.fire.cancel"
        />
      </View>
    </SheetScrollView>
  );
}

function Option({
  on,
  name,
  line,
  onPress,
  testID,
}: {
  on: boolean;
  name: string;
  line: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`${name}. ${line}`}
      accessibilityState={{ checked: on }}
      style={[styles.option, on && styles.optionOn]}
      testID={testID}
    >
      <RadioMark on={on} />
      <View style={styles.grow}>
        <Text size={16} weight="semibold">
          {name}
        </Text>
        <Text size={13} style={styles.secondary}>
          {line}
        </Text>
      </View>
    </Pressable>
  );
}

function ConfirmSheet({
  room,
  confirming,
  opener,
  onClose,
  onConfirm,
}: {
  room: ServiceRoom;
  confirming: Confirming;
  opener: RefObject<ViewInstance | null>;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t, word } = useWords();
  const ending = confirming === 'end';
  const current = word(room.course?.name ?? '');
  const next = word(nextCourse(room)?.name ?? '');

  return (
    <Sheet open={confirming != null} onClose={onClose} opener={opener} testID="service.confirm">
      {confirming != null && (
        <View style={styles.sheet}>
          <Text size={22} weight="bold" accessibilityRole="header">
            {ending ? t('service.run.endTitle') : t('service.run.nextTitle', { course: next })}
          </Text>
          <Text size={15} style={styles.secondary}>
            {ending ? t('service.run.endLine') : t('service.run.nextLine', { current })}
          </Text>
          <View style={styles.sheetActions}>
            {ending ? (
              <DestructiveButton
                label={t('service.run.endGo')}
                onPress={onConfirm}
                testID="service.confirm.go"
              />
            ) : (
              <PrimaryButton
                label={t('service.run.nextMove', { course: next })}
                onPress={onConfirm}
                testID="service.confirm.go"
              />
            )}
            <SecondaryButton
              label={ending ? t('service.run.endKeep') : t('service.run.nextStay', { current })}
              link
              onPress={onClose}
              testID="service.confirm.keep"
            />
          </View>
        </View>
      )}
    </Sheet>
  );
}

const PHASE = StyleSheet.create({
  notStarted: {
    borderWidth: 2,
    borderColor: tokens.colorInkSecondary,
    backgroundColor: 'transparent',
  },
  on: { backgroundColor: tokens.colorAccent },
  ended: { borderRadius: 2, backgroundColor: tokens.colorInkSecondary },
});

const styles = StyleSheet.create({
  grow: { flex: 1 },
  centred: { alignItems: 'center', justifyContent: 'center', gap: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  back: { minHeight: tokens.sizeHit, justifyContent: 'center', alignSelf: 'flex-start' },
  backTo: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceXs },
  body: { paddingTop: tokens.spaceSm, gap: tokens.spaceMd, paddingBottom: tokens.spaceXl },
  header: { gap: tokens.spaceSm },
  bar: { gap: tokens.spaceSm, paddingTop: tokens.spaceXs },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 24 },
  offlineTried: { borderRadius: 8, backgroundColor: tokens.colorInset },
  phase: { width: 12, height: 12, borderRadius: 6 },
  number: { fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  thresholds: { gap: tokens.spaceSm },
  start: { alignSelf: 'flex-start' },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  step: {
    width: tokens.sizeHitPhonePrimary,
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  stepOff: { opacity: 0.45 },
  stepValue: { minWidth: 52, textAlign: 'center' },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  result: { flexDirection: 'row', alignItems: 'flex-start' },
  refusal: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1.5,
    borderColor: tokens.colorBroken,
    backgroundColor: tokens.colorBrokenTint,
  },
  refusalTitle: { color: tokens.colorBrokenText },
  cue: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1.5,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorAccentTint,
  },
  cueActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  sheetScroll: { flexShrink: 1 },
  sheet: { gap: tokens.spaceSm, padding: tokens.spaceXxl },
  sheetUnderGrabber: { paddingTop: 27 - SHEET_GRABBER_STRIP },
  options: { gap: tokens.spaceXs },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: tokens.sizeHitPhonePrimary,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  optionOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  tables: { gap: tokens.spaceMd },
  tablesError: {
    padding: tokens.spaceMd,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: tokens.colorBroken,
  },
  error: { color: tokens.colorBrokenText },
  group: { gap: tokens.spaceXs },
  table: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: tokens.sizeHitPhonePrimary,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  tableLocked: { backgroundColor: tokens.colorInset },
  tableNobody: { borderStyle: 'dashed' },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  boxOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  boxLocked: { borderColor: tokens.colorInkSecondary, backgroundColor: tokens.colorInkSecondary },
  nobodyRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
  },
  sheetActions: { gap: tokens.spaceSm, paddingTop: tokens.spaceSm },
});

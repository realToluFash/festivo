import { type OrganisationEvent, refusalSaid } from '@soirely/api-client';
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
  freshnessKey,
  showsStrip,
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
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { ActionPair } from '../../../components/ActionPair.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Skeleton } from '../../../components/Skeleton.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { canOn } from '../../../session.ts';
import { ServiceRoomView } from './ServiceRoomView.tsx';
import { useServiceRoom } from './useServiceRoom.ts';
import { MovedHere } from './MovedHere.tsx';
import { servingTableName as tableName } from './servingTableName.ts';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './service.css';

interface Firing {
  course: string;
  scope: FireScope;
  ticked: string[];
  error: boolean;
}

type Confirming = 'next' | 'end' | null;

type RefusedAt = 'start' | 'fire' | 'next' | 'end' | 'threshold';

interface Refusal {
  at: RefusedAt;
  course: string;
  line: string;
}

const REFUSAL = '#sf-refusal';

const REFUSAL_TITLE: Record<RefusedAt, string> = {
  start: 'service.run.refusalStart',
  fire: 'service.run.refusalFire',
  next: 'service.run.refusalNext',
  end: 'service.run.refusalEnd',
  threshold: 'service.run.refusalThreshold',
};

type Act = (focus?: string) => void;

const tableId = (key: string) => `sf-t-${key.replace(/[^\w-]/gu, '-')}`;

function clock(at: string): string {
  return new Intl.DateTimeFormat(dateLocale(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

function slot(at: string): { time: string; context?: 'hour1' } {
  const time = clock(at);

  return { time, ...hourContext(time) };
}

function useWords() {
  const { t, i18n } = useTranslation();
  const word = (name: string) => name.toLocaleLowerCase(i18n.language);

  return { t, word };
}

function courseOf(room: ServiceRoom, id: string) {
  return room.courses.find((course) => course.id === id);
}

/** Service (sc-4009): the floor lead starts service and fires each course, as /demo/service-fire has it. */
export function ServiceArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const { seen, freshness, answered, retry } = useServiceRoom(event.id);

  usePageTitle(pageTitle(t, [t('service.run.title'), event.name]));

  return (
    <div className="desk ev desk-page ev-page sf">
      <div className="ev-wide">
        <div className="ev-crumb-row">
          <nav className="ev-crumb" aria-label={t('roster.crumb')}>
            <ol>
              <li className="ev-crumb-part">
                <Link to="/app/events">{t('roster.events')}</Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={`/app/events/${encodeURIComponent(event.id)}`}>
                  {event.name}
                </Link>
              </li>
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{t('service.run.title')}</span>
              </li>
            </ol>
          </nav>
          {desk.bell}
        </div>
        <MovedHere />
        {seen.kind === 'loading' && (
          <Skeleton words={t('service.run.loading')} shape="rows" rowHeight={56} rows={3} />
        )}
        {(seen.kind === 'failed' || seen.kind === 'refused') && (
          <div className="sf-failed">
            <p className="mn-failed" role="alert">
              <Glyph name="alert" size={17} weight={2.2} />
              {t('service.run.failed')}
            </p>
            <button type="button" className="gs-pill is-secondary" onClick={retry}>
              {t('service.run.tryAgain')}
            </button>
          </div>
        )}
        {seen.kind === 'shown' && (
          <Room
            event={event}
            room={seen.room}
            freshness={freshness}
            answered={answered}
            reread={retry}
          />
        )}
      </div>
    </div>
  );
}

function Room({
  event,
  room,
  freshness: roomFreshness,
  answered,
  reread,
}: {
  event: OrganisationEvent;
  room: ServiceRoom;
  freshness: Freshness;
  answered: (room: ServiceRoom) => void;
  reread: () => void;
}) {
  const { t, word } = useWords();
  const [firing, setFiring] = useState<Firing | null>(null);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [result, setResult] = useState<string[]>([]);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [say, setSay] = useState('');
  const [offlineTried, setOfflineTried] = useState(false);
  const [thresholdsOpen, setThresholdsOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const focusTo = useRef('');
  const manage = canOn(event, 'service.manage');
  const happening = event.phase === 'happening_now' || event.phase === 'paused';
  const [floorFreshness, setFloorFreshness] = useState<Freshness | null>(null);
  const freshness = withFloor(roomFreshness, room.phase === 'on' ? floorFreshness : null);
  const online = freshness.state !== 'noConnection';
  const controls = roomControls(room, manage, happening);
  const cues = shownCues(room, { manage, online, now });
  const stepsShown = thresholdsOpen && controls.fire && steppableCourses(room).length > 0;

  useEffect(() => {
    if (cues.held == null) return;
    const wait = new Date(cues.held.until).getTime() - Date.now();
    const timer = setTimeout(() => setNow(new Date()), Math.max(wait, 0) + 500);

    return () => clearTimeout(timer);
  }, [cues.held]);

  useEffect(() => {
    if (focusTo.current === '') return;
    document.querySelector<HTMLElement>(focusTo.current)?.focus();
    focusTo.current = '';
  });

  useEffect(() => {
    if (refusal != null) document.querySelector<HTMLElement>(REFUSAL)?.focus();
  }, [refusal]);

  const land: Act = (focus = '') => {
    focusTo.current = focus;
  };

  const offlineLine = t(
    room.phase === 'notStarted' ? 'service.run.offlineBefore' : 'service.run.offline',
  );

  function tryOffline(): boolean {
    if (online) return false;
    setOfflineTried(true);
    setSay(offlineLine);

    return true;
  }

  function refuse(error: unknown, at: RefusedAt, course = '') {
    setFiring(null);
    setConfirming(null);
    setResult([]);
    setRefusal({ at, course, line: refusalSaid(error, t('service.run.failed')) });
    setSay('');
    land();
    reread();
  }

  async function send(
    call: () => Promise<ServiceRoom>,
    said: (room: ServiceRoom) => string,
    at?: RefusedAt,
    course?: string,
  ) {
    try {
      const next = await call();
      answered(next);
      setRefusal(null);
      setSay(said(next));
    } catch (error) {
      if (at != null) refuse(error, at, course);
      else setSay(refusalSaid(error, t('service.run.failed')));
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
    const names = new Map(room.tables.map((table) => [table.key, tableName(t, table)]));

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

  async function pressFire(fire: Firing) {
    if (tryOffline()) return;
    if (fire.scope.kind === 'choose' && fire.ticked.length === 0) {
      const first = room.tables.find((table) => table.seated > 0 && !isFiredAt(table, fire.course));
      setFiring({ ...fire, error: true });
      setSay(t('service.run.nothingTicked'));
      if (first != null) land(`#${tableId(first.key)}`);
      return;
    }
    const scope =
      fire.scope.kind === 'section'
        ? { section: fire.scope.id }
        : fire.scope.kind === 'choose'
          ? { tables: fire.ticked }
          : {};

    try {
      const answer = await api.fireCourse(event.id, fire.course, scope);
      const lines = fired(fire, answer.result, answer.room);
      answered(answer.room);
      setFiring(null);
      setRefusal(null);
      setResult(lines);
      setSay(lines.join(' '));
      land('[data-sf="fire"]');
    } catch (error) {
      refuse(error, 'fire', courseOf(room, fire.course)?.name);
    }
  }

  const refusalCard = (inline: boolean) =>
    refusal != null && (
      <RefusalCard
        title={t(REFUSAL_TITLE[refusal.at], { course: refusal.course })}
        line={refusal.line}
        inline={inline}
      />
    );

  return (
    <>
      <header className="sf-header">
        <div className="sf-head-row">
          <div>
            <h1 className="gs-title" tabIndex={-1}>
              {t('service.run.title')}
            </h1>
            <p className="sf-meta">{event.name}</p>
          </div>
          <Status freshness={freshness} />
        </div>
        <Bar
          event={event}
          room={room}
          online={online}
          controls={controls}
          offlineLine={offlineLine}
          offlineTried={offlineTried}
          thresholdsOpen={thresholdsOpen}
          refusal={refusal?.at === 'threshold' ? refusalCard(true) : null}
          onThresholds={() => setThresholdsOpen((open) => !open)}
          onStart={() => {
            if (tryOffline()) return;
            land('[data-sf="fire"]');
            void send(
              () => api.startService(event.id),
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
              () => api.suggestCourseAt(event.id, courseId, percent),
              () => t('service.run.thresholdSaid', { course: name, percent }),
              'threshold',
              word(name),
            );
          }}
        />
      </header>
      <div className="sf-scroll">
        {refusal != null && (refusal.at !== 'threshold' || !stepsShown) && refusalCard(false)}
        {result.length > 0 && (
          <div className="sf-result">
            <Glyph name="tick" size={18} />
            <div>
              {result.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </div>
        )}
        {cues.prompt != null && (
          <section className="sf-cue" aria-labelledby="sf-prompt">
            <Glyph name="flame" size={20} />
            <div className="sf-cue-words">
              <h2 id="sf-prompt" className="sf-cue-title">
                {t('service.run.prompt', {
                  item: cues.prompt.item.title,
                  course: word(cues.prompt.course.name),
                })}
              </h2>
              <p className="sf-meta">
                {t('service.run.promptWhy', {
                  item: cues.prompt.item.title,
                  course: word(cues.prompt.course.name),
                })}
              </p>
            </div>
            <ActionPair
              className="sf-cue-actions"
              stacks={false}
              dismiss={
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    const course = cues.prompt?.course.id ?? '';
                    land('[data-sf="fire"]');
                    void send(
                      () => api.notNowCourse(event.id, course),
                      () => t('service.run.saidPromptDismissed'),
                    );
                  }}
                >
                  {t('service.run.notNow')}
                </button>
              }
              confirm={
                <button
                  type="button"
                  className="button button-primary"
                  data-sf="prompt"
                  onClick={() => openFire(cues.prompt?.course.id)}
                >
                  {t('service.run.fireNow', { course: word(cues.prompt.course.name) })}
                </button>
              }
            />
          </section>
        )}
        {cues.suggestion != null && (
          <section className="sf-cue" aria-labelledby="sf-suggest">
            <Glyph name="flame" size={20} />
            <div className="sf-cue-words">
              <h2 id="sf-suggest" className="sf-cue-title">
                {t('service.run.suggestion', {
                  served: cues.suggestion.served,
                  count: cues.suggestion.of,
                  course: cues.suggestion.after.name,
                })}
              </h2>
              <p className="sf-meta">
                {t('service.run.suggestionWhy', {
                  course: cues.suggestion.course.name,
                  percent: courseOf(room, cues.suggestion.course.id)?.suggestAt ?? 0,
                  current: word(cues.suggestion.after.name),
                })}
              </p>
            </div>
            <ActionPair
              className="sf-cue-actions"
              stacks={false}
              dismiss={
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    const course = cues.suggestion?.course.id ?? '';
                    land('[data-sf="fire"]');
                    void send(
                      () => api.notYetCourse(event.id, course),
                      (next) =>
                        t(
                          'service.run.saidHeld',
                          slot(next.suggestion?.heldUntil ?? new Date().toISOString()),
                        ),
                    );
                  }}
                >
                  {t('service.run.notYet')}
                </button>
              }
              confirm={
                <button
                  type="button"
                  className="button button-primary"
                  data-sf="suggest"
                  onClick={() => openFire(cues.suggestion?.course.id)}
                >
                  {t('service.run.fireNow', { course: word(cues.suggestion.course.name) })}
                </button>
              }
            />
          </section>
        )}
        {cues.held != null && cues.suggestion == null && (
          <p className="sf-later">
            <Glyph name="info" size={16} />
            <span>
              {t('service.run.comesBack', {
                course: word(cues.held.course),
                ...slot(cues.held.until),
              })}
            </span>
          </p>
        )}
        <ServiceRoomView eventId={event.id} phase={room.phase} onFreshness={setFloorFreshness} />
      </div>
      {firing != null && (
        <FireDialog
          room={room}
          firing={firing}
          online={online}
          offlineLine={offlineLine}
          offlineTried={offlineTried}
          onChange={setFiring}
          onFire={(fire) => void pressFire(fire)}
          onClose={() => {
            land('[data-sf="fire"]');
            setFiring(null);
          }}
        />
      )}
      {confirming != null && (
        <ConfirmDialog
          room={room}
          ending={confirming === 'end'}
          onClose={() => {
            land(confirming === 'end' ? '[data-sf="end"]' : '[data-sf="next"]');
            setConfirming(null);
          }}
          onConfirm={() => {
            if (tryOffline()) return;
            const ending = confirming === 'end';
            setConfirming(null);
            land(ending ? '.sf-header h1' : '[data-sf="fire"]');
            void send(
              () => (ending ? api.endService(event.id) : api.nextServiceCourse(event.id)),
              (next) =>
                ending
                  ? t('service.run.saidEnded')
                  : t('service.run.movedOn', { course: word(next.course?.name ?? '') }),
              ending ? 'end' : 'next',
            );
          }}
        />
      )}
      <div className="visually-hidden" aria-live="polite">
        {say}
      </div>
    </>
  );
}

/** A refusal stands where the press was made: under the bar, or in the thresholds for a stepper. Focus moving to it does the reading. */
function RefusalCard({ title, line, inline }: { title: string; line: string; inline: boolean }) {
  return (
    <div
      id="sf-refusal"
      className={inline ? 'sf-refusal sf-refusal-inline' : 'sf-refusal'}
      role="group"
      aria-labelledby="sf-refusal-title"
      aria-describedby="sf-refusal-line"
      tabIndex={-1}
    >
      <Glyph name="warn" size={18} />
      <div>
        <p id="sf-refusal-title" className="sf-refusal-title">
          {title}
        </p>
        <p id="sf-refusal-line">{line}</p>
      </div>
    </div>
  );
}

/** One strip for the page: while service is on, the floor below it reading No connection turns it too, as of the floor's last read. Off, a floor with no course guesses on and goes silent, so the room alone says (sc-34107). */
function withFloor(room: Freshness, floor: Freshness | null): Freshness {
  if (room.state === 'noConnection' || floor?.state !== 'noConnection' || floor.asOf == null)
    return room;

  return floor;
}

function Status({ freshness }: { freshness: Freshness }) {
  const { t } = useTranslation();
  if (!showsStrip(freshness)) return null;
  const off = freshness.state === 'noConnection';
  const count = freshness.state === 'noConnection' ? freshness.waiting : 0;
  const words = t(freshnessKey(freshness), {
    time: freshness.state === 'notStarted' ? '' : clock(freshness.asOf.toISOString()),
    count,
  });

  return (
    <div
      className="sf-status"
      role="status"
      data-offline={off || undefined}
      data-not-started={freshness.state === 'notStarted' || undefined}
    >
      {off ? (
        <Glyph name="wifiOff" size={16} />
      ) : freshness.state === 'notStarted' ? (
        <Glyph name="info" size={16} />
      ) : (
        <span className="sf-status-dot" aria-hidden="true" />
      )}
      <span>{words}</span>
    </div>
  );
}

function Bar({
  event,
  room,
  online,
  controls,
  offlineLine,
  offlineTried,
  thresholdsOpen,
  refusal,
  onThresholds,
  onStart,
  onFire,
  onConfirm,
  onStep,
}: {
  event: OrganisationEvent;
  room: ServiceRoom;
  online: boolean;
  controls: ReturnType<typeof roomControls>;
  offlineLine: string;
  offlineTried: boolean;
  thresholdsOpen: boolean;
  refusal: ReactNode;
  onThresholds: () => void;
  onStart: () => void;
  onFire: () => void;
  onConfirm: (which: 'next' | 'end') => void;
  onStep: (courseId: string, percent: number) => void;
}) {
  const { t, word } = useWords();
  const off = !online;
  const offProps = off ? { 'aria-disabled': true, 'data-off': true } : {};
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
    <div className="sf-bar">
      <div className="sf-bar-row">
        <p className="sf-line" data-phase={room.phase}>
          <span className="sf-phase" data-phase={room.phase} aria-hidden="true" />
          <span>{line}</span>
        </p>
        <div className="sf-controls">
          {controls.start && (
            <button
              type="button"
              className="button button-primary sf-control"
              data-sf="start"
              {...offProps}
              onClick={onStart}
            >
              {t('service.run.start')}
            </button>
          )}
          {controls.noMenu && (
            <p className="sf-no-menu">
              <Glyph name="info" size={16} />
              <span>{t('service.run.noMenu')}</span>
            </p>
          )}
          {controls.fire && course != null && (
            <button
              type="button"
              className="button button-primary sf-control"
              data-sf="fire"
              {...offProps}
              onClick={onFire}
            >
              <Glyph name="flame" size={18} />
              <span>{t('service.run.fire', { course: word(course.name) })}</span>
            </button>
          )}
          {controls.next && (
            <button
              type="button"
              className="button sf-control"
              data-sf="next"
              {...offProps}
              onClick={() => onConfirm('next')}
            >
              {t('service.run.next')}
            </button>
          )}
          {controls.end && (
            <button
              type="button"
              className="button sf-control"
              data-sf="end"
              {...offProps}
              onClick={() => onConfirm('end')}
            >
              {t('service.run.end')}
            </button>
          )}
        </div>
      </div>
      {room.phase === 'ended' && canOn(event, 'service.manage') && (
        <p className="sf-meta">{t('service.run.endedLine')}</p>
      )}
      {off && (controls.start || controls.fire) && (
        <p className="sf-offline" data-tried={offlineTried || undefined}>
          <Glyph name="wifiOff" size={16} />
          <span>{offlineLine}</span>
        </p>
      )}
      {controls.fire && steps.length > 0 && (
        <div className="sf-thresholds">
          <button
            type="button"
            className="link-button sf-disclose"
            aria-expanded={thresholdsOpen}
            aria-controls="sf-steps"
            onClick={onThresholds}
          >
            {t('service.run.thresholds')} {thresholdsOpen ? '▴' : '▾'}
          </button>
          {thresholdsOpen && refusal}
          {thresholdsOpen && (
            <ul id="sf-steps" className="sf-steps">
              {steps.map((one) => {
                const v = one.suggestAt;
                const label = t('service.run.thresholdGroup', { course: word(one.name) });
                const value = t('service.run.thresholdValue', { percent: v });

                return (
                  <li key={one.id} className="sf-step-row">
                    <span className="sf-step-name">{one.name}</span>
                    <span className="sf-meta sf-step-hint">{t('service.run.thresholdHint')}</span>
                    <div className="sf-stepper" role="group" aria-label={label}>
                      <button
                        type="button"
                        className="button sf-step"
                        aria-label={t('service.run.thresholdLower', { course: word(one.name) })}
                        aria-disabled={v <= SUGGEST_AT_MIN || off || undefined}
                        data-off={off || undefined}
                        onClick={() =>
                          v > SUGGEST_AT_MIN && onStep(one.id, steppedSuggestAt(v, -1))
                        }
                      >
                        −
                      </button>
                      <output className="sf-step-value" aria-label={`${label} ${value}`}>
                        {value}
                      </output>
                      <button
                        type="button"
                        className="button sf-step"
                        aria-label={t('service.run.thresholdRaise', { course: word(one.name) })}
                        aria-disabled={v >= SUGGEST_AT_MAX || off || undefined}
                        data-off={off || undefined}
                        onClick={() => v < SUGGEST_AT_MAX && onStep(one.id, steppedSuggestAt(v, 1))}
                      >
                        +
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function scopeName(t: TFunction, room: ServiceRoom, scope: FireScope): string {
  if (scope.kind === 'all') return t('service.run.scopeAll');
  if (scope.kind === 'choose') return t('service.run.scopeChoose');

  return room.sections.find((section) => section.id === scope.id)?.name ?? '';
}

function FireDialog({
  room,
  firing,
  online,
  offlineLine,
  offlineTried,
  onChange,
  onFire,
  onClose,
}: {
  room: ServiceRoom;
  firing: Firing;
  online: boolean;
  offlineLine: string;
  offlineTried: boolean;
  onChange: (firing: Firing) => void;
  onFire: (firing: Firing) => void;
  onClose: () => void;
}) {
  const { t, word } = useWords();
  const box = useRef<HTMLDivElement>(null);

  useDialogKeys(box, onClose, false);
  useEffect(() => box.current?.focus(), []);

  const off = !online;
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

  function offer(courseId: string): string {
    const relation = courseRelation(room, courseId);
    const count = stillToFire(room, courseId);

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
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog sf-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sf-fire-title"
        tabIndex={-1}
      >
        <h2 id="sf-fire-title" className="sf-dialog-title">
          {t('service.run.fire', { course: word(name) })}
        </h2>
        <fieldset className="sf-fieldset">
          <legend className="sf-legend">{t('service.run.course')}</legend>
          <div className="sf-options sf-courses">
            {room.courses.map((one) => (
              <label
                key={one.id}
                htmlFor={`sf-course-${one.id}`}
                className="sf-option"
                data-on={firing.course === one.id || undefined}
              >
                <input
                  id={`sf-course-${one.id}`}
                  type="radio"
                  name="sf-course"
                  checked={firing.course === one.id}
                  onChange={() => onChange({ ...firing, course: one.id, ticked: [], error: false })}
                />
                <span className="sf-option-name">{one.name}</span>
                <span className="sf-meta sf-option-line">{offer(one.id)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="sf-meta sf-choice-line">{choice}</p>
        <fieldset className="sf-fieldset">
          <legend className="sf-legend">{t('service.run.tables')}</legend>
          <div className="sf-options">
            {scopes.map((scope) => (
              <label
                key={scopeKey(scope)}
                htmlFor={`sf-scope-${scopeKey(scope)}`}
                className="sf-option"
                data-on={scopeKey(firing.scope) === scopeKey(scope) || undefined}
              >
                <input
                  id={`sf-scope-${scopeKey(scope)}`}
                  type="radio"
                  name="sf-scope"
                  checked={scopeKey(firing.scope) === scopeKey(scope)}
                  onChange={() => onChange({ ...firing, scope, error: false })}
                />
                <span className="sf-option-name">{scopeName(t, room, scope)}</span>
                <span className="sf-meta sf-option-line">{scopeLine(scope)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {firing.scope.kind === 'section' && (
          <p className="sf-meta">{t('service.run.sectionNote')}</p>
        )}
        {firing.scope.kind === 'choose' && (
          <fieldset
            className="sf-fieldset sf-tables"
            data-error={firing.error || undefined}
            aria-describedby={firing.error ? 'sf-nothing' : undefined}
          >
            <legend className="visually-hidden">{t('service.run.scopeChoose')}</legend>
            {firing.error && (
              <p id="sf-nothing" className="sf-error">
                {t('service.run.nothingTicked')}
              </p>
            )}
            {groups.map((group) => (
              <div key={group.name} className="sf-group">
                <h3 className="sf-group-name">{group.name}</h3>
                <ul className="sf-table-list">
                  {group.tables.map((table) => {
                    const done = isFiredAt(table, firing.course);
                    const nobody = table.seated === 0 && !done;
                    const locked = done || nobody;
                    const ticked = firing.ticked.includes(table.key);

                    return (
                      <li key={table.key}>
                        <label
                          htmlFor={tableId(table.key)}
                          className="sf-table"
                          data-locked={done || undefined}
                          data-nobody={nobody || undefined}
                        >
                          <input
                            id={tableId(table.key)}
                            type="checkbox"
                            checked={done || ticked}
                            aria-disabled={locked || undefined}
                            aria-invalid={(firing.error && !locked) || undefined}
                            onChange={() => {
                              if (locked) return;
                              onChange({
                                ...firing,
                                error: false,
                                ticked: ticked
                                  ? firing.ticked.filter((key) => key !== table.key)
                                  : [...firing.ticked, table.key],
                              });
                            }}
                          />
                          <span className="sf-table-name">{tableName(t, table)}</span>
                          <span className="sf-table-line">
                            {done && <Glyph name="lock" size={14} />}
                            {nobody && <span className="sf-nobody-ring" aria-hidden="true" />}
                            <span>{tableLine(table)}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </fieldset>
        )}
        {off && (
          <p className="sf-offline" data-tried={offlineTried || undefined}>
            <Glyph name="wifiOff" size={16} />
            <span>{offlineLine}</span>
          </p>
        )}
        <ActionPair
          className="dialog-actions"
          dismiss={
            <button type="button" className="link-button" onClick={onClose}>
              {t('service.run.dontFire')}
            </button>
          }
          confirm={
            <button
              type="button"
              className="button button-primary sf-fire"
              aria-disabled={off || undefined}
              data-off={off || undefined}
              onClick={() => onFire(firing)}
            >
              {t('service.run.fireAt', { course: word(name), count: targets })}
            </button>
          }
        />
      </div>
    </>
  );
}

function ConfirmDialog({
  room,
  ending,
  onClose,
  onConfirm,
}: {
  room: ServiceRoom;
  ending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t, word } = useWords();
  const box = useRef<HTMLDivElement>(null);

  useDialogKeys(box, onClose, false);
  useEffect(() => box.current?.focus(), []);

  const current = word(room.course?.name ?? '');
  const next = word(nextCourse(room)?.name ?? '');

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog sf-dialog-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sf-confirm-title"
        aria-describedby="sf-confirm-line"
        tabIndex={-1}
      >
        <div className="dialog-heading">
          <h2 id="sf-confirm-title">
            {ending ? t('service.run.endTitle') : t('service.run.nextTitle', { course: next })}
          </h2>
          <p id="sf-confirm-line">
            {ending ? t('service.run.endLine') : t('service.run.nextLine', { current })}
          </p>
        </div>
        <ActionPair
          className="dialog-actions"
          dismiss={
            <button type="button" className="link-button" onClick={onClose}>
              {ending ? t('service.run.endKeep') : t('service.run.nextStay', { current })}
            </button>
          }
          confirm={
            <button
              type="button"
              className={ending ? 'button' : 'button button-primary'}
              onClick={onConfirm}
            >
              {ending ? t('service.run.endGo') : t('service.run.nextMove', { course: next })}
            </button>
          }
        />
      </div>
    </>
  );
}

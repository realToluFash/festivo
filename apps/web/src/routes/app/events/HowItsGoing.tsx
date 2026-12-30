import {
  type GoingItem,
  type GoingSection,
  type GoingTray,
  type GoingWaiter,
  type HowItsGoingRead,
  type RoomAlertRead,
  alertButton,
  alertTeamPlace,
  giveCandidates,
  goingSectionOf,
} from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph, type GlyphName } from '../../../components/Glyph.tsx';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { FlagLine } from './FlagLine.tsx';
import { servingTableName } from './servingTableName.ts';
import { alertWords, givenLine, itemName, useHowItsGoing } from './howItsGoingRead.ts';
import { type RunOutTarget, runOutOpener } from './runOutChoice.ts';
import { AskCountLine } from './RunOutPanel.tsx';
import './going.css';

/** The section Queue shows (sc-36033): with service.manage, each section row with a queue picks it, and the queue sits beside the card. */
export interface GoingQueue {
  selected: string | null;
  sections: readonly string[];
  onSelect: (section: string) => void;
  /** `withList` while the Sections card is not drawn, when the queue lists the sections itself. */
  renderPanel: (withList: boolean) => ReactNode;
}

/** An offline refusal leaves once the strip reads Connected again; a 409's line stays. */
interface Refused {
  line: string;
  offline: boolean;
}

const ALERT_GLYPH: Record<RoomAlertRead['kind'], GlyphName> = {
  request: 'bubble',
  behind: 'behind',
  allergy: 'sentBack',
  nobody: 'userX',
  heldUp: 'hourglass',
  leftBehind: 'flag',
  stationNobody: 'userX',
  paused: 'pause',
  runOut: 'slash',
};

export function HowItsGoing({
  eventId,
  online,
  started = true,
  giveFirst = null,
  onGiveOpened,
  onGoToTable,
  onTeam,
  queue,
  onChoose,
  changed = 0,
  onUnanswered,
}: {
  eventId: string;
  online: boolean;
  /** Before service starts only the queue is drawn, in the place it keeps once service is on. */
  started?: boolean;
  queue?: GoingQueue | undefined;
  /** A paused tray's alert pressed on Plan or List, whose Give to… opens once the read is in. */
  giveFirst?: string | null;
  onGiveOpened?: () => void;
  onGoToTable: (alert: RoomAlertRead & { table: string }) => void;
  /** Team on an alert's section or station (sc-36034). */
  onTeam?: ((place: string) => void) | undefined;
  /** Opens the choice panel for an item run out (sc-59384), from its alert's Choose or its kitchen line. */
  onChoose: (target: RunOutTarget, opener: string) => void;
  /** Counts the writes made on the choice panel, each one read again here. */
  changed?: number;
  /** A pause or give that went unanswered asks the floor to read again, so its strip turns. */
  onUnanswered?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const { seen, readAgain } = useHowItsGoing(eventId);

  useEffect(() => {
    if (changed > 0) void readAgain();
  }, [changed, readAgain]);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [say, setSay] = useState('');
  const [give, setGive] = useState<Extract<RoomAlertRead, { kind: 'paused' }> | null>(null);
  const focusTo = useRef('');
  const [givingFirst, setGivingFirst] = useState(giveFirst);
  if (givingFirst !== giveFirst) {
    setGivingFirst(giveFirst);
    if (giveFirst != null) setRefused(null);
  }
  if (online && refused?.offline === true) setRefused(null);

  useEffect(() => {
    if (focusTo.current === '') return;
    document.querySelector<HTMLElement>(focusTo.current)?.focus();
    focusTo.current = '';
  });

  const pressed =
    giveFirst == null || seen.kind !== 'shown'
      ? null
      : seen.read.alerts.find((one) => one.id === giveFirst);
  const giving = give ?? (pressed?.kind === 'paused' ? pressed : null);
  const closeGive = () => {
    setGive(null);
    onGiveOpened?.();
  };

  if (started && seen.kind === 'loading') return <div className="hg-grid" aria-busy="true" />;
  const read = started && seen.kind === 'shown' ? seen.read : null;
  const going = read?.course == null || read.counts == null ? null : read;
  const course = going?.course;
  const nameOf = (key: string) => {
    const table = going?.tables.find((one) => one.key === key);

    return table == null ? '' : servingTableName(t, table);
  };

  function refuseOffline(): boolean {
    if (online) return false;
    setRefused({ line: t('service.going.offline'), offline: true });
    setSay(t('service.going.offline'));

    return true;
  }

  function refuse(error: unknown): void {
    const line = givenLine(t, error);
    setRefused({ line: line ?? t('service.going.failed'), offline: false });
    if (line == null) onUnanswered?.();
  }

  async function pause(waiter: GoingWaiter, tray: GoingTray): Promise<void> {
    if (refuseOffline()) return;
    setRefused(null);
    try {
      await api.leadPauseTray(
        eventId,
        tray.id,
        tray.waiter?.id ?? '',
        { plates: tray.expected },
        crypto.randomUUID(),
      );
      setSay(t('service.going.saidPaused', { name: waiter.name, table: nameOf(tray.table) }));
    } catch (error) {
      refuse(error);
    }
    await readAgain();
  }

  return (
    <>
      {refused != null && (
        <div className="hg-refused" role="status">
          <Glyph name={online ? 'info' : 'wifiOff'} size={18} />
          <span>{refused.line}</span>
        </div>
      )}
      {started && seen.kind === 'failed' && (
        <p className="mn-failed" role="alert">
          <Glyph name="alert" size={17} weight={2.2} />
          {t('service.going.loadFailed')}
        </p>
      )}
      <div
        className={going == null ? undefined : 'hg-grid'}
        data-queue={queue != null || undefined}
        data-first={going?.earlier.length === 0 || undefined}
      >
        {going != null && <Course read={going} />}
        {going != null && (
          <section className="hg-card hg-sections" aria-labelledby="hg-sections-heading">
            <h2 id="hg-sections-heading" className="hg-card-title">
              {t('service.going.sections')}
            </h2>
            <p className="hg-meta">{t('service.going.sectionsMeta')}</p>
            <ul className="hg-rows">
              {going.sections.map((section) => (
                <SectionRow
                  key={section.id}
                  section={section}
                  nameOf={nameOf}
                  onPause={(waiter, tray) => void pause(waiter, tray)}
                  selected={
                    queue != null && queue.sections.includes(section.id)
                      ? section.id === queue.selected
                      : null
                  }
                  onSelect={() => queue?.onSelect(section.id)}
                />
              ))}
            </ul>
          </section>
        )}
        {queue != null && (
          <div className={going == null ? undefined : 'hg-queue'}>
            {queue.renderPanel(going == null)}
          </div>
        )}
        {going != null && course != null && (
          <Kitchen items={going.kitchen} course={course.id} onChoose={onChoose} />
        )}
        {going != null && (
          <section className="hg-card hg-alerts" aria-labelledby="hg-alerts-heading">
            <h2 id="hg-alerts-heading" className="hg-card-title">
              {t('service.room.alerts.title')}
            </h2>
            {going.alerts.length === 0 ? (
              <p className="hg-meta">{t('service.room.alerts.none')}</p>
            ) : (
              <ul className="hg-rows">
                {going.alerts.map((alert) => (
                  <AlertRow
                    key={alert.id}
                    alert={alert}
                    nameOf={nameOf}
                    onGive={(paused) => {
                      if (refuseOffline()) return;
                      setRefused(null);
                      setGive(paused);
                    }}
                    onGo={onGoToTable}
                    onTeam={onTeam}
                    onChoose={onChoose}
                  />
                ))}
              </ul>
            )}
          </section>
        )}
        {going != null && going.earlier.length > 0 && (
          <section className="hg-card hg-earlier" aria-labelledby="hg-earlier-heading">
            <h2 id="hg-earlier-heading" className="hg-card-title">
              {t('service.going.earlier')}
            </h2>
            <ul className="hg-rows">
              {going.earlier.map((one) => (
                <li key={one.course.id} className="hg-earlier-row">
                  {t('service.going.earlierLine', {
                    course: one.course.name,
                    served: one.served,
                    due: one.due,
                    count: one.minutes,
                  })}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {going != null && giving != null && (
        <GiveDialog
          eventId={eventId}
          read={going}
          paused={giving}
          nameOf={nameOf}
          online={online}
          refused={refused?.line ?? ''}
          onOffline={() => void refuseOffline()}
          onSending={() => setRefused(null)}
          onFailed={refuse}
          onClose={() => {
            closeGive();
            focusTo.current = `[data-give="${giving.id}"]`;
          }}
          onTeam={
            onTeam == null
              ? undefined
              : (section) => {
                  closeGive();
                  onTeam(section);
                }
          }
          onGiven={(said) => {
            closeGive();
            setSay(said);
            void readAgain();
          }}
        />
      )}
      <div className="visually-hidden" aria-live="polite">
        {say}
      </div>
    </>
  );
}

function Course({ read }: { read: HowItsGoingRead }) {
  const { t } = useTranslation();
  const counts = read.counts;
  if (counts == null || read.course == null) return null;
  const parts = [
    ...(counts.choice > 0
      ? [{ key: 'choice', word: t('service.going.runOut.choiceCount'), n: counts.choice }]
      : []),
    { key: 'tray', word: t('service.going.onTray'), n: counts.onTray },
    { key: 'kitchen', word: t('service.going.kitchen'), n: counts.kitchen },
    { key: 'serve', word: t('service.going.toServe'), n: counts.toServe },
    { key: 'served', word: t('service.going.served'), n: counts.served },
  ];

  return (
    <section className="hg-card hg-course" aria-labelledby="hg-course-line">
      <h2 id="hg-course-line" className="hg-course-line">
        {t('service.going.courseLine', {
          served: counts.served,
          count: counts.due,
          course: read.course.name,
        })}
      </h2>
      <div className="hg-bar" aria-hidden="true">
        {[...parts]
          .reverse()
          .filter((part) => part.n > 0)
          .map((part) => (
            <span
              key={part.key}
              className="hg-bar-part"
              data-kind={part.key}
              ref={(node) => node?.style.setProperty('flex-grow', String(part.n))}
            />
          ))}
      </div>
      <div className="hg-counts">
        <ul className="hg-count-list">
          {parts.map((part) => (
            <li key={part.key} className="hg-count" data-kind={part.key}>
              {part.key === 'choice' ? (
                <Glyph name="slash" size={16} />
              ) : (
                <span className="hg-swatch" data-kind={part.key} aria-hidden="true" />
              )}
              <span className="hg-count-word">{part.word}</span>
              <span className="hg-count-n">{part.n}</span>
            </li>
          ))}
        </ul>
        <div className="hg-not-here">
          <span className="hg-count-word">{t('service.going.notHere')}</span>
          <span className="hg-count-n">{counts.notHere}</span>
        </div>
      </div>
    </section>
  );
}

function SectionRow({
  section,
  nameOf,
  onPause,
  selected,
  onSelect,
}: {
  section: GoingSection;
  nameOf: (key: string) => string;
  onPause: (waiter: GoingWaiter, tray: GoingTray) => void;
  /** Whether Queue shows this section; null when it has no queue to pick. */
  selected: boolean | null;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const nobody = section.people === 0;
  const title = t('service.room.sectionLine', {
    section: section.name,
    people: nobody
      ? t('service.going.nobodyOnIt')
      : t('service.going.people', { count: section.people }),
  });

  return (
    <li className="hg-section" data-selected={selected === true || undefined}>
      <span className="hg-tile" data-nobody={nobody || undefined} aria-hidden="true">
        {section.name.slice(-1)}
      </span>
      <div className="hg-section-body">
        <div className="hg-section-head">
          <div className="hg-section-words">
            <div className="hg-title">
              {selected == null ? (
                <strong>{title}</strong>
              ) : (
                <button
                  className="hg-select"
                  type="button"
                  aria-pressed={selected}
                  aria-label={t('service.queue.showSection', { section: section.name })}
                  onClick={onSelect}
                >
                  {title}
                </button>
              )}
              {selected === true && (
                <span className="hg-chip hg-selected">
                  <Glyph name="tick" size={12} />
                  {t('service.queue.selected')}
                </span>
              )}
              {nobody && (
                <span className="hg-chip">
                  <Glyph name="userX" size={12} />
                  {t('service.going.nobodyOnIt')}
                </span>
              )}
              {section.behind && (
                <span className="hg-chip">
                  <Glyph name="behind" size={12} />
                  {t('service.room.behind')}
                </span>
              )}
            </div>
            <span className="hg-meta">
              {t('service.going.servedOf', { served: section.served, due: section.due })}
            </span>
          </div>
          {section.leftEach != null && (
            <span className="hg-left">
              {t('service.going.leftEach', { count: section.leftEach })}
            </span>
          )}
        </div>
        {section.waiters.length > 0 && (
          <ul className="hg-waiters">
            {section.waiters.flatMap((waiter) =>
              waiter.trays.length === 0 ? (
                <li key={waiter.id} className="hg-waiter">
                  <span className="hg-initials" aria-hidden="true">
                    {initials(waiter.name)}
                  </span>
                  <span className="hg-waiter-line">
                    {t('service.going.noTray', { name: waiter.name })}
                  </span>
                </li>
              ) : (
                waiter.trays.map((tray) => (
                  <li key={`${waiter.id}:${tray.id}`} className="hg-waiter">
                    <span className="hg-initials" aria-hidden="true">
                      {initials(waiter.name)}
                    </span>
                    <span className="hg-waiter-line">
                      {t('service.going.waiterTray', {
                        name: waiter.name,
                        table: nameOf(tray.table),
                        plates: t('service.going.plates', { count: tray.plates }),
                        stage: tray.stage == null ? '' : t(`service.stage.${tray.stage}`),
                      })}
                      {tray.paused && (
                        <span className="hg-chip hg-paused">
                          <Glyph name="pause" size={12} />
                          {t('service.going.paused')}
                        </span>
                      )}
                    </span>
                    {!tray.paused && (
                      <button
                        className="hg-text-button"
                        type="button"
                        aria-label={t('service.going.pauseLabel', {
                          name: waiter.name,
                          table: nameOf(tray.table),
                        })}
                        onClick={() => onPause(waiter, tray)}
                      >
                        {t('service.going.pause')}
                      </button>
                    )}
                  </li>
                ))
              ),
            )}
          </ul>
        )}
      </div>
    </li>
  );
}

function Kitchen({
  items,
  course,
  onChoose,
}: {
  items: readonly GoingItem[];
  course: string;
  onChoose: (target: RunOutTarget, opener: string) => void;
}) {
  const { t } = useTranslation();
  const atStations = items.filter((item) => item.station != null);
  const noStation = items.filter((item) => item.station == null);
  const row = (item: GoingItem) =>
    item.state === 'runOut' ? (
      <RunOutKitchenRow
        key={`${item.course?.id ?? course}:${item.key}`}
        item={item}
        course={course}
        onChoose={onChoose}
      />
    ) : null;

  return (
    <section className="hg-card hg-kitchen" aria-labelledby="hg-kitchen-heading">
      <h2 id="hg-kitchen-heading" className="hg-card-title" tabIndex={-1}>
        {t('service.going.theKitchen')}
      </h2>
      <ul className="hg-rows">
        {atStations.map((item) => row(item) ?? <KitchenRow key={item.key} item={item} />)}
      </ul>
      {noStation.length > 0 && (
        <>
          <h3 className="hg-sub">{t('service.going.noStation')}</h3>
          <ul className="hg-rows">
            {noStation.map(
              (item) =>
                row(item) ?? (
                  <li key={item.key} className="hg-kitchen-row">
                    <strong>{itemName(t, item.name)}</strong>
                  </li>
                ),
            )}
          </ul>
        </>
      )}
    </section>
  );
}

function KitchenRow({ item }: { item: GoingItem }) {
  const { t } = useTranslation();
  const station = item.station?.name ?? '';
  const nobody = item.people.length === 0;

  return (
    <li className="hg-kitchen-row">
      <span className="hg-initials" data-nobody={nobody || undefined} aria-hidden="true">
        {nobody ? '!' : initials(item.people[0] ?? '')}
      </span>
      <div className="hg-kitchen-words">
        <div className="hg-title">
          <strong>
            {t('service.going.itemLine', {
              item: itemName(t, item.name),
              station,
              people: nobody
                ? t('service.going.nobodyOnStation', { station })
                : item.people.join(', '),
            })}
          </strong>
          {item.state === 'ready' ? (
            <span className="hg-chip hg-ready">
              <Glyph name="diamond" size={10} />
              {t('service.going.ready')}
            </span>
          ) : (
            <span className="hg-chip">
              <Glyph name="clock" size={12} />
              {t('service.going.preparing')}
            </span>
          )}
          {item.heldUp != null && (
            <span className="hg-chip hg-held-up">
              <Glyph name="hourglass" size={12} />
              {t('service.going.heldUp', { count: item.heldUp })}
            </span>
          )}
        </div>
        {item.readyIn != null && (
          <span className="hg-meta">{t('service.going.readyIn', { count: item.readyIn })}</span>
        )}
        {item.waiting > 0 && (
          <span className="hg-waiting">{t('service.going.waiting', { count: item.waiting })}</span>
        )}
      </div>
    </li>
  );
}

function RunOutKitchenRow({
  item,
  course,
  onChoose,
}: {
  item: GoingItem;
  course: string;
  onChoose: (target: RunOutTarget, opener: string) => void;
}) {
  const { t } = useTranslation();
  const target = {
    course: item.course?.id ?? course,
    item: item.key,
    name: item.name,
    waiting: item.waiting,
  };
  const line = {
    item: itemName(t, item.name),
    station: item.station?.name ?? t('service.going.noStation'),
  };

  return (
    <li className="hg-kitchen-row rout-kitchen-row">
      <button
        className="rout-kitchen-line"
        type="button"
        data-run-out-line={runOutOpener(target)}
        onClick={() => onChoose(target, `[data-run-out-line="${runOutOpener(target)}"]`)}
      >
        <span className="hg-alert-icon" aria-hidden="true">
          <Glyph name="slash" size={18} />
        </span>
        <span className="hg-kitchen-words">
          <span className="hg-title rout-kitchen-title">
            <strong>
              {item.course == null
                ? t('service.going.runOut.kitchenLine', line)
                : t('service.going.runOut.earlierLine', { ...line, course: item.course.name })}
            </strong>
          </span>
          {item.waiting > 0 && (
            <span className="hg-waiting">
              {t('service.going.runOut.waiting', { count: item.waiting })}
            </span>
          )}
        </span>
        <Glyph name="chevron" size={18} />
      </button>
    </li>
  );
}

function AlertRow({
  alert,
  nameOf,
  onGive,
  onGo,
  onTeam,
  onChoose,
}: {
  alert: RoomAlertRead;
  nameOf: (key: string) => string;
  onGive: (alert: Extract<RoomAlertRead, { kind: 'paused' }>) => void;
  onGo: (alert: RoomAlertRead & { table: string }) => void;
  onTeam?: ((place: string) => void) | undefined;
  onChoose: (target: RunOutTarget, opener: string) => void;
}) {
  const { t } = useTranslation();
  const button = alertButton(alert, onTeam != null);
  const teamPlace = alertTeamPlace(alert, '');
  const words = alertWords(t, alert, nameOf);

  return (
    <li className="hg-alert">
      <span className="hg-alert-icon" data-kind={alert.kind} aria-hidden="true">
        <Glyph name={ALERT_GLYPH[alert.kind]} size={18} />
      </span>
      <div className="hg-alert-words">
        <strong>{words.title}</strong>
        <span className="hg-meta">{words.line}</span>
        {alert.kind === 'runOut' && <AskCountLine asking={alert.asking} />}
        {(alert.kind === 'allergy' || alert.kind === 'leftBehind') && (
          <FlagLine guest={alert.guest} />
        )}
      </div>
      {alert.kind === 'runOut' ? (
        <ChooseButton className="hg-alert-button" alert={alert} onChoose={onChoose} />
      ) : alert.kind === 'paused' ? (
        <button
          className="button button-primary hg-alert-button"
          type="button"
          data-give={alert.id}
          onClick={() => onGive(alert)}
        >
          {t('service.room.alerts.giveTo')}
        </button>
      ) : button === 'team' && teamPlace != null && onTeam != null ? (
        <button className="button hg-alert-button" type="button" onClick={() => onTeam(teamPlace)}>
          {t('service.team.title')}
        </button>
      ) : (
        button === 'goToTable' &&
        'table' in alert && (
          <button className="button hg-alert-button" type="button" onClick={() => onGo(alert)}>
            {t('service.room.alerts.go')}
          </button>
        )
      )}
    </li>
  );
}

/** An alert's Choose, which opens the choice panel for its item run out (sc-59384). */
export function ChooseButton({
  alert,
  className,
  onChoose,
}: {
  alert: Extract<RoomAlertRead, { kind: 'runOut' }>;
  className: string;
  onChoose: (target: RunOutTarget, opener: string) => void;
}) {
  const { t } = useTranslation();
  const target = {
    course: alert.course.id,
    item: alert.item.key,
    name: alert.item.name,
    waiting: alert.waiting,
  };

  return (
    <button
      className={`button button-primary ${className}`}
      type="button"
      data-run-out-choose={runOutOpener(target)}
      onClick={() => onChoose(target, `[data-run-out-choose="${runOutOpener(target)}"]`)}
    >
      {t('service.going.runOut.choose')}
    </button>
  );
}

function GiveDialog({
  eventId,
  read,
  paused,
  nameOf,
  online,
  refused,
  onOffline,
  onSending,
  onFailed,
  onClose,
  onTeam,
  onGiven,
}: {
  eventId: string;
  read: HowItsGoingRead;
  paused: Extract<RoomAlertRead, { kind: 'paused' }>;
  nameOf: (key: string) => string;
  online: boolean;
  /** Shown in the dialog and under the page's header alike, as the demo has it. */
  refused: string;
  onOffline: () => void;
  onSending: () => void;
  onFailed: (error: unknown) => void;
  onClose: () => void;
  onTeam?: ((section: string) => void) | undefined;
  onGiven: (said: string) => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const section = goingSectionOf(read, paused.table);
  const candidates = giveCandidates(read, {
    table: paused.table,
    waiter: paused.waiter?.id ?? null,
  });
  const table = nameOf(paused.table);

  useDialogKeys(box, onClose, busy);
  useEffect(() => box.current?.focus(), []);

  async function giveTo(user: string, name: string): Promise<void> {
    if (!online) {
      onOffline();
      return;
    }
    onSending();
    setBusy(true);
    try {
      await api.giveServiceTray(eventId, paused.tray, user, paused.waiter?.id ?? '');
      onGiven(t('service.going.saidGiven', { table, name }));
    } catch (error) {
      onFailed(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" />
      <div
        ref={box}
        className="dialog hg-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hg-give-title"
        tabIndex={-1}
      >
        <h2 id="hg-give-title" className="hg-dialog-title">
          {t('service.going.giveTitle', { table })}
        </h2>
        <p className="hg-meta">
          {t('service.going.giveLine', {
            waiter: paused.waiter?.name ?? t('service.unnamed'),
            section: section?.name ?? t('service.room.noSection'),
            lead: paused.pausedBy?.name ?? t('service.unnamed'),
          })}
        </p>
        {refused !== '' && (
          <div className="hg-refused" role="status">
            <Glyph name={online ? 'info' : 'wifiOff'} size={18} />
            <span>{refused}</span>
          </div>
        )}
        {candidates.length === 0 ? (
          <div className="hg-nobody-else">
            <p>
              {t('service.going.nobodyElse', {
                section: section?.name ?? t('service.room.noSection'),
              })}
            </p>
            {section != null && onTeam != null && (
              <button
                className="button hg-alert-button"
                type="button"
                onClick={() => onTeam(section.id)}
              >
                {t('service.team.title')}
              </button>
            )}
          </div>
        ) : (
          <ul className="hg-rows hg-candidates">
            {candidates.map((one) => (
              <li key={one.user}>
                <button
                  className="hg-candidate"
                  type="button"
                  disabled={busy}
                  onClick={() => void giveTo(one.user, one.name)}
                >
                  <span className="hg-initials" aria-hidden="true">
                    {initials(one.name)}
                  </span>
                  <span className="hg-candidate-words">
                    <strong>{one.name}</strong>
                    <span className="hg-meta">
                      {one.inHand == null
                        ? t('service.going.noTrayInHand')
                        : t('service.going.inHand', { table: nameOf(one.inHand) })}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="hg-text-button hg-cancel" type="button" onClick={onClose}>
          {t('service.going.cancel')}
        </button>
      </div>
    </>
  );
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2);
}

import {
  type QueueBoardSection,
  type QueueMove,
  type QueuePlaceRead,
  type QueueTag,
  type SectionQueueRead,
  QUEUE_MOVES,
  builtQueue,
  initialsOf,
  listFormat,
  onItLine,
  pickedAgain,
  queueFocusAfter,
  queueMoveDrawn,
  queueTags,
  queueUpNext,
} from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { ActionPair } from '../../../components/ActionPair.tsx';
import { Glyph, type GlyphName } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useHandOver } from '../../../layers.ts';
import { offButton } from '../../../offButton.ts';
import { sectionName } from '../../../sectionName.ts';
import {
  buildWords,
  keyName,
  onItWords,
  placeLine,
  placeName,
  useQueueBoard,
} from './queueRead.ts';
import './queue.css';

const MOVE_GLYPH: Record<QueueMove, GlyphName> = {
  forward: 'bringForward',
  up: 'chevup',
  down: 'chevdown',
};

const TAG_GLYPH: Record<QueueTag['kind'], GlyphName> = {
  next: 'arrow',
  tray: 'tray',
  served: 'tick',
  owed: 'clock',
};

type Notice =
  | { kind: 'offline' }
  | { kind: 'conflict'; by: string | null; section: string }
  | { kind: 'failed'; did: 'move' | 'save'; section: string };

interface Building {
  section: string;
  picked: string[];
  version: number;
}

const BUILD = '#qu-build';
const FIRST_PICK = '.qu-pick';

/** A section's Queue on Service (sc-36033): the order its trays reach its tables, set by a lead with service.manage. How it's going's Sections card picks the section; while that card is not drawn, as before service starts, the queue lists the sections itself. One mount goes from one to the other, so an open queue and one being built stay as they are. */
export function SectionQueues({
  eventId,
  online,
  selected,
  onSelect,
  onShown,
  withList,
}: {
  eventId: string;
  online: boolean;
  selected: string | null;
  onSelect: (section: string) => void;
  /** Told the section the queue is on, picked or not, for the Sections card to mark. */
  onShown?: (section: string | null) => void;
  withList: boolean;
}) {
  const { t } = useTranslation();
  const { seen, readAgain, answered } = useQueueBoard(eventId);
  const [shownSection, setShownSection] = useState<string | null>(null);
  const [build, setBuild] = useState<Building | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [say, setSay] = useState('');
  const controls = useRef(new Map<string, HTMLButtonElement>());
  const handOver = useHandOver();
  const sections = seen.kind === 'shown' ? seen.read.sections : [];
  const section =
    sections.find((one) => one.id === selected) ??
    sections.find((one) => one.places.length > 0) ??
    sections[0];
  const onSection = section?.id ?? null;

  useEffect(() => {
    onShown?.(onSection);
  }, [onShown, onSection]);

  if (online && notice?.kind === 'offline') setNotice(null);
  if (seen.kind === 'failed')
    return (
      <div className="qu-failed" role="alert">
        <p className="qu-notice">
          <Glyph name="alert" size={18} />
          <span>{t('service.queue.loadFailed')}</span>
        </p>
        <button className="button" type="button" onClick={() => void readAgain()}>
          {t('service.queue.tryAgain')}
        </button>
      </div>
    );
  if (section == null) return null;
  if (section.id !== shownSection) {
    setShownSection(section.id);
    if (notice != null && notice.kind !== 'offline') setNotice(null);
  }
  const building = build?.section === section.id ? build : null;
  const shownNotice =
    notice?.kind === 'offline'
      ? t('service.queue.offline')
      : notice != null && notice.section === section.id
        ? notice.kind === 'failed'
          ? failedLine(notice.did)
          : notice.by == null
            ? t('service.queue.conflictSomeone')
            : t('service.queue.conflict', { name: notice.by })
        : null;
  function failedLine(did: 'move' | 'save'): string {
    return t(did === 'move' ? 'service.queue.moveFailed' : 'service.queue.saveFailed');
  }

  const query = (selector: string) => () => document.querySelector<HTMLElement>(selector);

  function keep(key: string, element: HTMLButtonElement | null): void {
    if (element == null) controls.current.delete(key);
    else controls.current.set(key, element);
  }

  function refusedOffline(): boolean {
    if (online) return false;
    setNotice({ kind: 'offline' });
    setSay(t('service.queue.offline'));

    return true;
  }

  function choose(id: string): void {
    onSelect(id);
    if (notice?.kind !== 'offline') setNotice(null);
  }

  function failed(id: string, did: 'move' | 'save'): void {
    setNotice({ kind: 'failed', did, section: id });
    setSay(failedLine(did));
  }

  async function move(on: QueueBoardSection, place: QueuePlaceRead, pressed: QueueMove) {
    if (refusedOffline()) return;
    setNotice(null);
    let queue: SectionQueueRead;
    try {
      queue = await api.moveQueueTable(eventId, on.id, place.key, pressed);
    } catch {
      failed(on.id, 'move');
      return;
    }
    const at = queue.places.indexOf(place.key);
    const count = queue.places.length;
    const focus = queueFocusAfter(pressed, at, count);
    if (focus != null) handOver(() => controls.current.get(`${place.key}|${focus}`) ?? null);
    answered(queue);
    setSay(t('service.queue.moved', { table: placeName(t, place), at: at + 1, count }));
    void readAgain();
  }

  function startBuild(on: QueueBoardSection): void {
    if (refusedOffline()) return;
    setNotice(null);
    setBuild({ section: on.id, picked: [], version: on.version });
    handOver(query(FIRST_PICK));
  }

  function cancelBuild(): void {
    setBuild(null);
    handOver(query(BUILD));
  }

  async function save(on: QueueBoardSection, built: Building) {
    if (built.picked.length === 0) return;
    if (refusedOffline()) return;
    const keys = on.places.map((one) => one.key);
    const picked = built.picked.filter((key) => keys.includes(key));
    let answer: Awaited<ReturnType<typeof api.saveQueue>>;
    try {
      answer = await api.saveQueue(eventId, on.id, builtQueue(keys, picked), built.version);
    } catch {
      failed(on.id, 'save');
      return;
    }
    setBuild(null);
    handOver(query(BUILD));
    answered(answer.queue);
    if (answer.kind === 'changed') {
      setNotice({ kind: 'conflict', by: answer.by, section: on.id });
      setSay(
        answer.by == null
          ? t('service.queue.conflictSomeone')
          : t('service.queue.conflict', { name: answer.by }),
      );
    } else {
      setNotice(null);
      const next = answer.queue.places.find((key) =>
        on.places.some((one) => one.key === key && one.offered),
      );
      const name = sectionName(t, on);
      setSay(
        next == null
          ? t('service.queue.saved', { section: name })
          : t('service.queue.savedNext', { section: name, table: keyName(t, on, next) }),
      );
    }
    void readAgain();
  }

  const count = section.places.length;
  const name = sectionName(t, section);

  return (
    <div className="qu-body" data-list={withList || undefined}>
      {withList && (
        <nav className="qu-sections" aria-labelledby="qu-sections-heading">
          <h2 id="qu-sections-heading" className="qu-label">
            {t('service.going.sections')}
          </h2>
          <div className="qu-section-list">
            {sections.map((each) => (
              <button
                key={each.id}
                className="qu-section"
                type="button"
                aria-current={each.id === section.id || undefined}
                onClick={() => choose(each.id)}
              >
                <span className="qu-section-name">{sectionName(t, each)}</span>
                <span className="qu-meta">
                  <SectionLine section={each} />
                </span>
              </button>
            ))}
          </div>
        </nav>
      )}
      <div className="qu-panel">
        <div>
          <h2 className="qu-panel-title">{name}</h2>
          <p className="qu-meta">
            <SectionLine section={section} />
          </p>
        </div>
        <OnIt section={section} name={name} />
        {count === 0 ? (
          <p className="qu-empty">{t('service.queue.empty', { section: name })}</p>
        ) : (
          <section className="qu-card" aria-labelledby="qu-heading">
            <div className="qu-card-head">
              <h2 id="qu-heading" className="qu-label">
                {t('service.queue.heading')}
              </h2>
              {building == null && count > 1 && (
                <button
                  id="qu-build"
                  className="button qu-build"
                  type="button"
                  onClick={() => startBuild(section)}
                >
                  {t('service.queue.build')}
                </button>
              )}
            </div>
            <p className="qu-meta">{t('service.queue.about')}</p>
            {shownNotice != null && (
              <div className="qu-notice" role="alert">
                <Glyph name={notice?.kind === 'offline' ? 'wifiOff' : 'info'} size={18} />
                <span>{shownNotice}</span>
              </div>
            )}
            {building == null ? (
              <ol className="qu-rows">
                {section.places.map((place, index) => (
                  <Row
                    key={place.key}
                    section={section}
                    place={place}
                    index={index}
                    onControl={keep}
                    onMove={(pressed) => void move(section, place, pressed)}
                  />
                ))}
              </ol>
            ) : (
              <Build
                section={section}
                picked={building.picked}
                onPick={(key) =>
                  setBuild({ ...building, picked: pickedAgain(building.picked, key) })
                }
                onSave={() => void save(section, building)}
                onCancel={cancelBuild}
              />
            )}
          </section>
        )}
      </div>
      <div className="visually-hidden" aria-live="polite">
        {say}
      </div>
    </div>
  );
}

function SectionLine({ section }: { section: QueueBoardSection }) {
  const { t } = useTranslation();
  const count = section.places.length;

  return t('service.queue.sectionLine', {
    people:
      section.people.length === 0
        ? t('service.queue.nobodyOnIt')
        : listFormat(dateLocale(), { type: 'unit', style: 'short' }).format(
            section.people.map((one) => one.name),
          ),
    tables: count === 0 ? t('service.queue.noTables') : t('service.queue.tables', { count }),
  });
}

function OnIt({ section, name }: { section: QueueBoardSection; name: string }) {
  const { t } = useTranslation();

  return (
    <section className="qu-card" aria-labelledby="qu-on-it">
      <h2 id="qu-on-it" className="qu-label">
        {t('service.queue.onIt')}
      </h2>
      {section.people.length === 0 ? (
        <div className="qu-person">
          <span className="qu-initials" aria-hidden="true">
            –
          </span>
          <span className="qu-person-words">
            <strong>{t('service.queue.nobodyOn', { section: name })}</strong>
            <span className="qu-meta">{t('service.queue.nobodyLine')}</span>
          </span>
        </div>
      ) : (
        section.people.map((person) => {
          const line = onItWords(t, section, onItLine(section, person));

          return (
            <div key={person.id} className="qu-person">
              <span className="qu-initials" aria-hidden="true">
                {initialsOf(person.name)}
              </span>
              <span className="qu-person-words">
                <strong>{person.name}</strong>
                {line !== '' && <span className="qu-meta">{line}</span>}
              </span>
            </div>
          );
        })
      )}
    </section>
  );
}

function Row({
  section,
  place,
  index,
  onControl,
  onMove,
}: {
  section: QueueBoardSection;
  place: QueuePlaceRead;
  index: number;
  onControl: (key: string, element: HTMLButtonElement | null) => void;
  onMove: (move: QueueMove) => void;
}) {
  const { t } = useTranslation();
  const count = section.places.length;
  const table = placeName(t, place);
  const line = placeLine(t, place);
  const flagged = place.flags.length;

  return (
    <li className="qu-row">
      <span
        className="qu-n"
        data-next={queueUpNext(section) === place.key || undefined}
        aria-hidden="true"
      >
        {t('service.queue.disc', { n: index + 1 })}
      </span>
      <div className="qu-what">
        <div className="qu-title">
          <span className="visually-hidden">
            {t('service.queue.of', { at: index + 1, count })}{' '}
          </span>
          <strong>{table}</strong>
          {queueTags(section, place).map((tag) => (
            <span key={tag.kind} className="qu-tag" data-kind={tag.kind}>
              <Glyph name={TAG_GLYPH[tag.kind]} size={13} />
              {tag.kind === 'tray'
                ? t('service.queue.tag.tray', { name: tag.waiter })
                : t(`service.queue.tag.${tag.kind}`)}
            </span>
          ))}
        </div>
        {line !== '' && <div className="qu-meta">{line}</div>}
        {flagged > 0 && (
          <div className="qu-flag">
            <Glyph name="flag" size={12} />
            <span aria-hidden="true">{t('service.floor.flagged', { count: flagged })}</span>
            <span className="visually-hidden">
              {t('service.floor.flaggedSaid', { count: flagged })}
            </span>
          </div>
        )}
      </div>
      {count > 1 && (
        <div className="qu-controls">
          {QUEUE_MOVES.map((move) => {
            if (!queueMoveDrawn(move, index, count))
              return <span key={move} className="qu-gap" aria-hidden="true" />;
            const key = `${place.key}|${move}`;

            return (
              <button
                key={move}
                ref={(element) => onControl(key, element)}
                className="qu-control"
                type="button"
                data-move={move}
                aria-label={t(`service.queue.${move}Label`, { table })}
                title={t(`service.queue.${move}`)}
                onClick={() => onMove(move)}
              >
                <Glyph name={MOVE_GLYPH[move]} size={20} />
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
}

function Build({
  section,
  picked,
  onPick,
  onSave,
  onCancel,
}: {
  section: QueueBoardSection;
  picked: readonly string[];
  onPick: (key: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const words = buildWords(t, section, picked);

  return (
    <>
      <p className="qu-build-line">{words.line}</p>
      <ol className="qu-rows">
        {section.places.map((place) => {
          const at = picked.indexOf(place.key);
          const table = placeName(t, place);
          const line = placeLine(t, place);

          return (
            <li key={place.key}>
              <button
                className="qu-pick"
                type="button"
                aria-pressed={at >= 0}
                aria-label={
                  at >= 0
                    ? t('service.queue.picked', { table, n: at + 1 })
                    : t('service.queue.notPicked', { table })
                }
                onClick={() => onPick(place.key)}
              >
                <span className="qu-pick-n" data-on={at >= 0 || undefined} aria-hidden="true">
                  {at >= 0 ? t('service.queue.disc', { n: at + 1 }) : ''}
                </span>
                <span className="qu-what" aria-hidden="true">
                  <strong>{table}</strong>
                  {line !== '' && <span className="qu-meta">{line}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <ActionPair
        className="qu-build-foot"
        dismiss={
          <button className="button" type="button" onClick={onCancel}>
            {t('service.queue.cancel')}
          </button>
        }
        confirm={
          <button
            className="button button-primary"
            type="button"
            {...offButton(!words.canSave)}
            onClick={onSave}
          >
            {words.save}
          </button>
        }
      />
    </>
  );
}

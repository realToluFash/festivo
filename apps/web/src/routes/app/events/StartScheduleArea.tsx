import {
  ApiError,
  type EarlierItem,
  type EarlierSchedule,
  type OrganisationEvent,
  type ScheduleSource,
  type ScheduleSources,
  asEarlierSchedule,
} from '@soirely/api-client';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Chevron, RowWords } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useAboveFoot } from './aboveFoot.ts';
import { Loading } from './BudgetArea.tsx';
import { groupName } from './budgetTemplates.ts';
import { scheduleViewPath } from './nightArea.ts';
import {
  type Reader,
  dayAndTime,
  dayName,
  lastsCell,
  startOf,
  startsCell,
} from './scheduleArea.ts';
import {
  type Choice,
  EVERY_ITEM,
  type Sent,
  type StartArrival,
  chosenOf,
  holdsWhatWasSent,
  isTicked,
  isUsed,
  lengthLine,
  overrunOf,
  previewDays,
  sentOf,
  sourceSays,
  tickedOf,
  toggled,
} from './scheduleStart.ts';
import { Failed, Page } from './TemplatesArea.tsx';
import './guests.css';
import './schedule.css';
import './startSchedule.css';

type Load<T> = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; read: T };
type Notice = 'notAdded' | 'unconfirmed' | 'changed' | 'gone';

const NOTICE = 'sfe-notice';

/** Start from an earlier schedule (sc-206154): the earlier events, and the chosen one's items on this event's clock. Only an empty schedule starts from one. */
export function StartScheduleArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const title = useRef<HTMLHeadingElement>(null);
  const [list, setList] = useState<Load<ScheduleSources>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<ScheduleSource | null>(null);
  const [preview, setPreview] = useState<Load<EarlierSchedule>>({ kind: 'loading' });
  const [choice, setChoice] = useState<Choice>(EVERY_ITEM);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [said, setSaid] = useState('');
  const focusAfter = useRef<string | null>(null);
  const reading = useRef(0);
  const here = useRef(true);
  const unanswered = useRef<Sent | null>(null);
  const schedulePath = scheduleViewPath(event.id);
  const main = t('schedule.main');

  useEffect(() => {
    here.current = true;

    return () => {
      here.current = false;
    };
  }, []);

  useEffect(() => {
    if (focusAfter.current == null) return;
    document.getElementById(focusAfter.current)?.focus();
    focusAfter.current = null;
  });

  useEffect(() => {
    let current = true;
    api.schedule(event.id).then(
      (schedule) => {
        if (current && schedule.items.length > 0)
          void navigate(scheduleViewPath(event.id), { replace: true });
      },
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [event.id, navigate]);

  useEffect(() => {
    let current = true;
    api.scheduleSources(event.id).then(
      (read) => {
        if (!current) return;
        if (attempt > 0) focusAfter.current ??= 'sfe-list';
        setList({ kind: 'loaded', read });
      },
      () => current && setList({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt]);

  function leave(arrival?: StartArrival) {
    void navigate(schedulePath, {
      replace: arrival != null,
      state: arrival == null ? null : { startedFrom: arrival },
    });
  }

  function lose(source: ScheduleSource) {
    setGone((was) => new Set([...was, source.id]));
    setPicked(null);
    setNotice('gone');
    focusAfter.current = NOTICE;
  }

  async function read(source: ScheduleSource): Promise<void> {
    reading.current += 1;
    const turn = reading.current;
    const latest = () => here.current && reading.current === turn;
    setPreview({ kind: 'loading' });
    try {
      const found = await api.earlierSchedule(event.id, source.id);
      if (!latest()) return;
      focusAfter.current = 'sfe-preview';
      setPreview({ kind: 'loaded', read: found });
    } catch (error) {
      if (!latest()) return;
      if (error instanceof ApiError && error.status === 404) lose(source);
      else setPreview({ kind: 'failed' });
    }
  }

  function pick(source: ScheduleSource) {
    if (adding) return;
    setPicked(source);
    setNotice(null);
    setSaid('');
    setChoice(EVERY_ITEM);
    void read(source);
  }

  /** A warning that a press brings, on any line, is said once; one already showing is not said again. */
  function choose(items: readonly EarlierItem[], now: Choice) {
    const wordsFor = (one: EarlierItem, given: Choice) => {
      const over = overrunOf(one, items, given, main);

      return over == null
        ? null
        : t('scheduleStart.overrunsSaid', {
            title: one.title,
            line: t('scheduleStart.overruns', {
              lasts: lastsCell(over.minutes, t),
              next: over.next,
            }),
          });
    };
    setSaid(
      items
        .filter((one) => wordsFor(one, now) !== wordsFor(one, choice))
        .map((one) => wordsFor(one, now))
        .filter((one) => one != null)
        .join(' '),
    );
    setChoice(now);
  }

  function tell(why: Notice) {
    setAdding(false);
    setNotice(why);
    focusAfter.current = NOTICE;
  }

  /** An Add whose answer was lost may have been saved: the schedule then holds just what it sent. */
  async function savedUnanswered(): Promise<Sent | null> {
    const sent = unanswered.current;

    return sent != null && holdsWhatWasSent(await api.schedule(event.id), sent) ? sent : null;
  }

  async function leaveFilled(): Promise<void> {
    try {
      const saved = await savedUnanswered();
      if (!here.current) return;
      leave(
        saved == null ? { kind: 'filled' } : { kind: 'added', count: saved.count, day: saved.day },
      );
    } catch {
      if (here.current) tell('unconfirmed');
    }
  }

  async function add(source: ScheduleSource, shown: EarlierSchedule): Promise<void> {
    if (adding || tickedOf(shown.items, choice).length === 0) return;
    const sent = sentOf(shown.items, choice);
    setAdding(true);
    setNotice(null);
    try {
      await api.startScheduleFrom(event.id, source.id, shown.seal, chosenOf(shown.items, choice));
      if (here.current) leave({ kind: 'added', count: sent.count, day: sent.day });
    } catch (error) {
      const refused = error instanceof ApiError ? error : null;
      if (refused?.is('schedule_has_items') === true) {
        await leaveFilled();
        return;
      }
      if (!here.current) return;
      if (refused?.status === 404) {
        setAdding(false);
        lose(source);
        return;
      }
      if (refused?.is('schedule_source_changed') === true) {
        const fresh = asEarlierSchedule(refused.problem.preview);
        if (fresh != null) setPreview({ kind: 'loaded', read: fresh });
        tell(fresh == null ? 'notAdded' : 'changed');
        return;
      }
      const saidNo = refused != null && refused.status >= 400 && refused.status < 500;
      if (!saidNo) unanswered.current = sent;
      tell(unanswered.current == null ? 'notAdded' : 'unconfirmed');
    }
  }

  const groups =
    list.kind !== 'loaded'
      ? []
      : list.read.groups
          .map((group) => ({ ...group, sources: group.sources.filter((one) => !gone.has(one.id)) }))
          .filter((group) => group.sources.length > 0);

  return (
    <Page
      event={event}
      name={t('scheduleStart.title')}
      parent={{ name: t('schedule.title'), to: schedulePath }}
      titleRef={title}
    >
      <div className="sfe">
        {notice === 'gone' && <NoticeBox kind="broken">{t('scheduleStart.gone')}</NoticeBox>}
        {list.kind === 'loading' && <Loading words={t('scheduleStart.listLoading')} card={false} />}
        {list.kind === 'failed' && (
          <div className="desk-failed" role="alert">
            <Failed
              words={t('scheduleStart.listFailed')}
              onTry={() => {
                setList({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
            />
          </div>
        )}
        {list.kind === 'loaded' && groups.length === 0 && (
          <section className="sfe-none" aria-labelledby="sfe-none">
            <h2 id="sfe-none">{t('scheduleStart.none')}</h2>
            <p className="desk-line">{t('scheduleStart.noneLine')}</p>
            <button type="button" className="gs-pill is-primary" onClick={() => leave()}>
              {t('scheduleStart.back')}
            </button>
          </section>
        )}
        {list.kind === 'loaded' && groups.length > 0 && (
          <div className="ev-columns">
            <div className="ev-left">
              <p id="sfe-list" className="tpl-intro" tabIndex={-1}>
                {t('scheduleStart.intro')}
              </p>
              {!list.read.typed && <p className="tpl-intro">{t('scheduleStart.noType')}</p>}
              {groups.map((group) => (
                <Group
                  key={group.kind}
                  name={groupName(t, group, event.type)}
                  sources={group.sources}
                  picked={picked?.id ?? null}
                  onPick={pick}
                />
              ))}
            </div>
            <div className="ev-right">
              {picked == null ? (
                <p className="sfe-choose">{t('scheduleStart.choose')}</p>
              ) : preview.kind === 'loading' ? (
                <Loading words={t('scheduleStart.previewLoading')} card={false} />
              ) : preview.kind === 'failed' ? (
                <div className="desk-failed" role="alert">
                  <h2 className="tpl-preview-title">{picked.name}</h2>
                  <Failed
                    words={t('scheduleStart.previewFailed')}
                    onTry={() => void read(picked)}
                  />
                </div>
              ) : (
                <Preview
                  shown={preview.read}
                  choice={choice}
                  adding={adding}
                  notice={notice}
                  onChoose={(now) => choose(preview.read.items, now)}
                  onAdd={() => void add(picked, preview.read)}
                  onBack={() => leave()}
                />
              )}
            </div>
          </div>
        )}
        <p className="visually-hidden" role="status">
          {said}
        </p>
      </div>
    </Page>
  );
}

function NoticeBox({ kind, children }: { kind: 'broken' | 'changed'; children: ReactNode }) {
  return (
    <div id={NOTICE} className={`sfe-notice is-${kind}`} role="alert" tabIndex={-1}>
      <Glyph name={kind === 'broken' ? 'alert' : 'warn'} size={18} weight={2.2} />
      <p>{children}</p>
    </div>
  );
}

function Group({
  name,
  sources,
  picked,
  onPick,
}: {
  name: string | null;
  sources: readonly ScheduleSource[];
  picked: string | null;
  onPick: (source: ScheduleSource) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const locale = dateLocale();

  return (
    <section
      className="tpl-group"
      {...(name == null ? { 'aria-label': t('scheduleStart.title') } : { 'aria-labelledby': id })}
    >
      {name != null && (
        <h2 id={id} className="tpl-caps">
          {name}
        </h2>
      )}
      <ul className="desk-rows bt-rows">
        {sources.map((source) => {
          const on = source.id === picked;

          return (
            <li key={source.id}>
              <button
                type="button"
                className={on ? 'desk-row sfe-source is-on' : 'desk-row sfe-source'}
                aria-current={on ? 'true' : undefined}
                onClick={() => onPick(source)}
              >
                <span className="bt-lead tpl-lead">
                  <Glyph name={on ? 'tick' : 'calendar'} size={20} />
                </span>
                <RowWords title={source.name} lines={[sourceSays(t, source, locale)]} />
                <Chevron />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Preview({
  shown,
  choice,
  adding,
  notice,
  onChoose,
  onAdd,
  onBack,
}: {
  shown: EarlierSchedule;
  choice: Choice;
  adding: boolean;
  notice: Notice | null;
  onChoose: (next: Choice) => void;
  onAdd: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const reader: Reader = { locale: dateLocale(), zone: '' };
  const { source, items } = shown;
  const foot = useRef<HTMLDivElement>(null);
  const onFocus = useAboveFoot(foot);
  const left = items.filter((one) => one.leftOut != null);
  const nothing = left.length === items.length;
  const count = tickedOf(items, choice).length;

  return (
    <section className="sfe-preview" aria-labelledby="sfe-preview" onFocus={onFocus}>
      <h2 id="sfe-preview" className="tpl-preview-title" tabIndex={-1}>
        {source.name}
      </h2>
      {notice === 'changed' && <NoticeBox kind="changed">{t('scheduleStart.changed')}</NoticeBox>}
      {nothing ? (
        <div className="sfe-none">
          <h3>{t('scheduleStart.allLeftOut')}</h3>
          <p className="desk-line">{t('scheduleStart.allLeftOutLine')}</p>
        </div>
      ) : (
        <p className="tpl-preview-line">{t('scheduleStart.stays', { event: source.name })}</p>
      )}
      {!nothing && !shown.finished && (
        <p className="tpl-preview-line">{t('scheduleStart.notFinished')}</p>
      )}
      {previewDays(items, t('schedule.main')).map(({ day, tables }) => (
        <section key={day} className="sfe-day" aria-labelledby={`sfe-day-${day}`}>
          <h3 id={`sfe-day-${day}`}>{dayName(day, reader)}</h3>
          {tables.map((table, at) => (
            <section
              key={table.place}
              className="sfe-place"
              aria-labelledby={`sfe-place-${day}-${at}`}
            >
              <h4 id={`sfe-place-${day}-${at}`}>{table.place}</h4>
              <ul className="sfe-lines">
                {table.items.map((one) => (
                  <PreviewLine
                    key={one.id}
                    one={one}
                    items={items}
                    choice={choice}
                    held={adding}
                    reader={reader}
                    onChoose={onChoose}
                  />
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
      {left.length > 0 && (
        <section className="sfe-day" aria-labelledby="sfe-left">
          <h3 id="sfe-left">{t('scheduleStart.leftOut')}</h3>
          <ul className="sfe-lines">
            {left.map((one) => (
              <li key={one.id} className="sfe-left">
                <span className="sfe-title">
                  {`${dayAndTime(startOf(one), reader, t)} · ${one.title}`}
                </span>
                <span className="sfe-left-why">
                  <Glyph name="alert" size={15} weight={2.2} />
                  <span>
                    <b>{t('scheduleStart.leftOutLine')}</b> {one.leftOut}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div ref={foot} className="sfe-foot">
        {(notice === 'notAdded' || notice === 'unconfirmed') && (
          <NoticeBox kind="broken">{t(`scheduleStart.${notice}`)}</NoticeBox>
        )}
        {nothing ? (
          <button type="button" className="gs-pill is-secondary" onClick={onBack}>
            {t('scheduleStart.back')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="tpl-primary sfe-add"
              aria-disabled={count === 0 || adding || undefined}
              aria-describedby={count === 0 ? 'sfe-tick-one' : undefined}
              onClick={onAdd}
            >
              {adding
                ? t('scheduleStart.adding')
                : count === 0
                  ? t('scheduleStart.addNone')
                  : t('scheduleStart.add', { count })}
            </button>
            {count === 0 && (
              <p id="sfe-tick-one" className="sfe-tick-one">
                {t('scheduleStart.tickOne')}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function PreviewLine({
  one,
  items,
  choice,
  held,
  reader,
  onChoose,
}: {
  one: EarlierItem;
  items: readonly EarlierItem[];
  choice: Choice;
  held: boolean;
  reader: Reader;
  onChoose: (next: Choice) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const ticked = isTicked(one, choice);
  const used = isUsed(one, choice);
  const over = overrunOf(one, items, choice, t('schedule.main'));
  const { lengthMinutes: planned, ranMinutes: ran, title } = one;
  const back = lastsCell(planned, t);

  return (
    <li className={ticked ? 'sfe-line' : 'sfe-line is-off'}>
      <label className="sfe-pick">
        <input
          type="checkbox"
          className="gs-box"
          checked={ticked}
          disabled={held}
          aria-describedby={id}
          onChange={() => onChoose({ ...choice, unticked: toggled(choice.unticked, one.id) })}
        />
        <span className="sfe-time">{startsCell(one, reader, t)}</span>
        <span className="sfe-title">{title}</span>
      </label>
      <div className="sfe-more">
        <div id={id} className="sfe-facts">
          {!ticked && <span className="sfe-off">{t('scheduleStart.notAdding')}</span>}
          <span>{lengthLine(t, one, used)}</span>
          {one.ownerRole != null && <span>{one.ownerRole}</span>}
          {one.fixedTime && (
            <span className="ro-pill">
              <Glyph name="lock" size={13} weight={2.4} />
              {t('schedule.fixed')}
            </span>
          )}
        </div>
        {over != null && (
          <p className="sfe-over">
            <Glyph name="warn" size={16} weight={2.2} />
            {t('scheduleStart.overruns', { lasts: lastsCell(over.minutes, t), next: over.next })}
          </p>
        )}
        {ticked && ran != null && ran !== planned && (
          <button
            type="button"
            className="desk-text sfe-use"
            aria-label={
              !used
                ? t('scheduleStart.useRanFor', { lasts: lastsCell(ran, t), title })
                : planned == null
                  ? t('scheduleStart.goBackNoneFor', { title })
                  : t('scheduleStart.goBackFor', { lasts: back, title })
            }
            aria-disabled={held || undefined}
            onClick={() => {
              if (!held) onChoose({ ...choice, used: toggled(choice.used, one.id) });
            }}
          >
            {!used
              ? t('scheduleStart.useRan', { lasts: lastsCell(ran, t) })
              : planned == null
                ? t('scheduleStart.goBackNone')
                : t('scheduleStart.goBack', { lasts: back })}
          </button>
        )}
      </div>
    </li>
  );
}

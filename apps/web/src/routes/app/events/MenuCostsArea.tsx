import {
  ApiError,
  type EventMenu,
  type OrganisationEvent,
  realtimeTopic,
} from '@soirely/api-client';
import { type MoneyLanguage, amountExample, moneyLanguage } from '@soirely/domain';
import type { TFunction } from 'i18next';
import {
  type FormEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { ConfirmDialog } from '../../../components/ConfirmDialog.tsx';
import { Switch } from '../../../components/GeneralParts.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Refreshing } from '../../../components/OfflineBand.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { useOffline } from '../../../offline.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { outsideOn, useSession } from '../../../session.ts';
import {
  type CostRow,
  type Left,
  type Refusal,
  type Typed,
  afterChange,
  allRows,
  changedKeys,
  costCourses,
  fieldId,
  nameOf,
  planSave,
  readCost,
  refusedRows,
  savedText,
  showsRow,
  typedAfterSave,
  unpricedCount,
} from './menuCosts.ts';
import { menuRefusedLine } from './menuRefusal.ts';
import { MovedHere } from './MovedHere.tsx';
import { useHubTopics } from './useHubTopics.ts';
import { useLeaveGuard } from './useLeaveGuard.tsx';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './guests.css';
import '../menu/menuLibrary.css';
import '../menu/variants.css';
import './menu.css';
import './menuCosts.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; menu: EventMenu };

const BACK_ID = 'mcost-back';

/** Costs (sc-164045): every plain dish and every variant on the menu with its Cost, saved together with one Save costs. */
export function MenuCostsArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const { watch, refreshing } = useOffline({
    loaded: load.kind === 'loaded',
    reload: () => setAttempt((n) => n + 1),
    title,
  });

  usePageTitle(pageTitle(t, [t('menuCosts.title'), event.name]));

  useEffect(() => {
    let current = true;

    watch(api.menu(event.id)).then(
      (menu) => {
        if (current) setLoad({ kind: 'loaded', menu });
      },
      () => {
        if (!current) return;
        setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' }));
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, watch]);

  const topics = useMemo(() => [realtimeTopic('EventMenu', event.id)], [event.id]);
  useHubTopics(
    topics,
    () => api.menuSubscription(event.id),
    () => setAttempt((n) => n + 1),
    () => setAttempt((n) => n + 1),
  );

  return (
    <div className="desk ev desk-page ev-page gs mn mc mcost">
      <div className="ev-wide mn-page">
        <Crumbs event={event} />
        {load.kind === 'loaded' ? (
          <Costs
            event={event}
            menu={load.menu}
            title={title}
            refreshing={refreshing}
            onMenu={(menu) => setLoad({ kind: 'loaded', menu })}
          />
        ) : (
          <>
            <header className="gs-top">
              <div className="mn-head">
                <h1 className="gs-title" ref={title} tabIndex={-1}>
                  {t('menuCosts.title')}
                </h1>
              </div>
            </header>
            {load.kind === 'loading' ? (
              <div className="lib-loading" aria-busy="true">
                <p className="lib-loading-words" role="status">
                  {t('menuCosts.loading')}
                </p>
                {[0, 1, 2].map((one) => (
                  <div key={one} className="lib-bone mc-bone" aria-hidden="true" />
                ))}
              </div>
            ) : (
              <div className="desk-card mc-refusal" role="alert">
                <h2>{t('menuCosts.cannotReach')}</h2>
                <p className="mn-quiet">{t('menuCosts.cannotReachBody')}</p>
                <button
                  type="button"
                  className="gs-pill is-secondary"
                  onClick={() => {
                    setLoad({ kind: 'loading' });
                    setAttempt((n) => n + 1);
                  }}
                >
                  {t('menuCosts.tryAgain')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Crumbs({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const outside = outsideOn(useSession(), event.id) != null;
  const at = `/app/events/${encodeURIComponent(event.id)}`;

  return (
    <>
      <div className="ev-crumb-row">
        {!outside && (
          <nav className="ev-crumb" aria-label={t('menuCosts.crumb')}>
            <ol>
              <li className="ev-crumb-part">
                <Link to="/app/events">{t('menuCosts.events')}</Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={at}>
                  {event.name}
                </Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={`${at}/menu`}>
                  {t('menuCosts.menu')}
                </Link>
              </li>
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{t('menuCosts.title')}</span>
              </li>
            </ol>
          </nav>
        )}
        {desk.bell}
      </div>
      <MovedHere />
    </>
  );
}

function leftWords(t: TFunction, left: readonly Left[]): string | null {
  if (left.length === 0) return null;

  return left
    .map((one) =>
      one.kind === 'reshaped'
        ? t('menuCosts.changedShape', { dish: one.dish })
        : one.kind === 'removed'
          ? t('menuCosts.removedOne', { name: one.name })
          : t('menuCosts.removedMany', { count: one.count }),
    )
    .join(' ');
}

function dayOf(event: OrganisationEvent): string {
  return new Intl.DateTimeFormat(dateLocale(), {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: event.timeZone,
  }).format(new Date(event.startsAt));
}

type SaveFailure = 'kept' | { message: string };
type Status = string | { removalNotice: string | null; failure: SaveFailure | null };

function withSaveFailure(status: Status, failure: SaveFailure): Status {
  return { removalNotice: typeof status === 'string' ? null : status.removalNotice, failure };
}

interface Page {
  typed: Typed;
  refused: Record<string, Refusal | 'wrong'>;
  status: Status;
  /** The event's currency changed after the page opened: the line above the list, until a save in it. */
  stale: string | null;
  currency: string;
}

function Costs({
  event,
  menu,
  title,
  refreshing,
  onMenu,
}: {
  event: OrganisationEvent;
  menu: EventMenu;
  title: RefObject<HTMLHeadingElement | null>;
  refreshing: boolean;
  onMenu: (menu: EventMenu) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = moneyLanguage(i18n.language);
  const [page, setPage] = useState<Page>({
    typed: {},
    refused: {},
    status: '',
    stale: null,
    currency: event.currency,
  });
  const [unpricedOnly, setUnpricedOnly] = useState(false);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const focusAfter = useRef<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const courses = useMemo(() => costCourses(menu), [menu]);
  const rows = useMemo(() => allRows(courses), [courses]);
  const before = useRef(rows);
  const changed = changedKeys(rows, page.typed, language, page.currency);
  const dirty = changed.length > 0;
  let status = page.status;
  if (typeof status !== 'string') {
    const { removalNotice, failure } = status;
    const message =
      failure === 'kept'
        ? removalNotice == null || dirty
          ? t('menuCosts.kept')
          : null
        : failure?.message;
    status = [removalNotice, message].filter(Boolean).join(' ');
  }
  const guard = useLeaveGuard({ dirty, busy, body: t('menuCosts.leaveBody') });
  const hasBar = rows.length > 0;

  useEffect(() => {
    const was = before.current;
    before.current = rows;
    if (was === rows) return;
    setPage((now) => {
      const arrived = afterChange(was, rows, now.typed, language, now.currency);
      const said = leftWords(t, arrived.left);

      return said == null && Object.keys(arrived.typed).length === Object.keys(now.typed).length
        ? now
        : {
            ...now,
            typed: arrived.typed,
            status:
              said == null
                ? now.status
                : {
                    removalNotice: said,
                    failure: typeof now.status === 'string' ? null : now.status.failure,
                  },
          };
    });
  }, [rows, language, t]);

  useLayoutEffect(() => {
    const held = bar.current;
    const room = form.current;
    if (held == null || room == null) return undefined;
    const measure = () => measureSaveBar(room, held);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(held);

    return () => watch.disconnect();
  }, [hasBar]);

  useEffect(() => {
    const at = focusAfter.current;
    if (at == null) return;
    focusAfter.current = null;
    const target = document.getElementById(at);
    if (target == null) return;
    measureSaveBar(form.current, bar.current);
    target.focus({ preventScroll: true });
    (target.closest('.mcost-field') ?? target).scrollIntoView?.({ block: 'nearest' });
  });

  function type(row: CostRow, value: string) {
    setPage((now) => {
      const refused = { ...now.refused };
      if (row.key in refused && readCost(value, language, now.currency) !== 'wrong')
        delete refused[row.key];

      return { ...now, typed: { ...now.typed, [row.key]: value }, refused };
    });
  }

  function save(submitted: FormEvent) {
    submitted.preventDefault();
    if (busy) return;
    const plan = planSave(rows, page.typed, language, page.currency);
    if (plan.kind === 'none') {
      setPage((now) => ({ ...now, status: t('menuCosts.noChange') }));

      return;
    }
    if (plan.kind === 'wrong') {
      focusAfter.current = fieldId(plan.keys[0] ?? '');
      setPage((now) => ({
        ...now,
        status: t('menuCosts.needNumber', { count: plan.keys.length }),
        refused: Object.fromEntries(plan.keys.map((key) => [key, 'wrong' as const])),
      }));

      return;
    }
    const sent = page.typed;
    setPage((now) => ({ ...now, status }));
    setBusy(true);
    api.changeMenuCosts(event.id, plan.costs).then(
      ({ menu: saved }) => {
        setBusy(false);
        before.current = allRows(costCourses(saved));
        setSeen(new Set());
        setPage((now) => ({
          ...now,
          typed: typedAfterSave(now.typed, sent, plan.keys),
          refused: Object.fromEntries(
            Object.entries(now.refused).filter(([key]) => !plan.keys.includes(key)),
          ),
          stale: null,
          status: t('menuCosts.saved', { count: plan.keys.length }),
        }));
        onMenu(saved);
      },
      (error: unknown) => {
        setBusy(false);
        if (!(error instanceof ApiError) || error.status !== 422) {
          const refused = menuRefusedLine(t, event, error);
          const message = refused ?? t('menuCosts.offline');
          setPage((now) => ({ ...now, status: withSaveFailure(now.status, { message }) }));

          return;
        }
        const code = error.problem.currency;
        if (code != null && code !== page.currency) {
          focusAfter.current = fieldId(plan.keys[0] ?? '');
          setPage((now) => ({
            ...now,
            currency: code,
            stale: code,
            refused: {},
            status: withSaveFailure(now.status, 'kept'),
          }));

          return;
        }
        const refused = refusedRows(plan.keys, error.problem.violations ?? []);
        const first = plan.keys.find((key) => key in refused);
        focusAfter.current = first == null ? null : fieldId(first);
        setPage((now) => ({
          ...now,
          refused,
          status: withSaveFailure(now.status, 'kept'),
        }));
      },
    );
  }

  const held = new Set([...seen, ...changed, ...Object.keys(page.refused)]);
  const shown = courses
    .map((course) => ({
      ...course,
      rows: course.rows.filter((row) => showsRow(row, unpricedOnly, held)),
    }))
    .filter((course) => course.rows.length > 0);
  const inView = shown.flatMap((course) => course.rows.map((row) => row.key));
  const unseen = unpricedOnly && inView.some((key) => !seen.has(key));

  if (unseen) setSeen(new Set([...seen, ...inView]));
  const unpriced = unpricedCount(rows);
  const example = amountExample(language, page.currency);
  const menuAt = `/app/events/${encodeURIComponent(event.id)}/menu`;

  return (
    <form
      ref={form}
      className="mcost-form"
      noValidate
      onSubmit={save}
      onFocus={(event) => keepClearOfBar(event.target)}
    >
      <Link id={BACK_ID} className="mcost-back" to={menuAt}>
        <Glyph name="back" size={16} weight={2.4} />
        {t('menuCosts.backToMenu')}
      </Link>
      <header className="gs-top mc-top">
        <div className="mn-head">
          <h1 className="gs-title" ref={title} tabIndex={-1}>
            {t('menuCosts.title')}
          </h1>
          <p className="mcost-line">
            {t('menuCosts.eventLine', {
              event: event.name,
              day: dayOf(event),
              code: page.currency,
            })}
            {refreshing && <Refreshing />}
          </p>
        </div>
      </header>
      <p className="mn-lock">
        <Glyph name="lock" size={16} weight={2.2} />
        {t('menuCosts.lock')}
      </p>
      {page.stale != null && (
        <p className="mcost-stale" role="alert">
          <span className="mc-ring is-warn is-empty" aria-hidden="true">
            !
          </span>
          {t('menuCosts.currencyNow', { code: page.stale })}
        </p>
      )}
      {rows.length === 0 ? (
        <div className="desk-card lib-empty mcost-empty">
          <p>{t('menuCosts.empty')}</p>
          <Link className="gs-pill is-secondary" to={menuAt}>
            {t('menuCosts.backToMenu')}
          </Link>
        </div>
      ) : (
        <>
          <div className="mcost-tools">
            <p className="mcost-count">
              {unpriced === 0
                ? t('menuCosts.allPriced')
                : t('menuCosts.notPriced', { count: unpriced, all: rows.length })}
            </p>
            <div className="mcost-switch">
              <span aria-hidden="true">{t('menuCosts.showUnpriced')}</span>
              <Switch
                on={unpricedOnly}
                label={t('menuCosts.showUnpriced')}
                words={{ on: t('menuCosts.on'), off: t('menuCosts.off') }}
                onChange={(on) => {
                  setSeen(new Set());
                  setUnpricedOnly(on);
                }}
              />
            </div>
          </div>
          {shown.length === 0 ? (
            <p className="desk-card mcost-none">{t('menuCosts.allPriced')}</p>
          ) : (
            <ol className="mcost-courses">
              {shown.map((course) => (
                <li
                  key={course.id}
                  className="mcost-course"
                  aria-labelledby={`mcost-c-${course.id}`}
                >
                  <h2 id={`mcost-c-${course.id}`} className="mcost-band">
                    {course.name}
                  </h2>
                  <ul className="mcost-rows">
                    {course.rows.map((row) => {
                      const refused = page.refused[row.key];

                      return (
                        <CostLine
                          key={row.key}
                          row={row}
                          language={language}
                          currency={
                            page.stale ??
                            (row.key in page.typed
                              ? page.currency
                              : (row.saved?.currency ?? page.currency))
                          }
                          value={page.typed[row.key] ?? savedText(row, language)}
                          error={
                            refused == null
                              ? null
                              : refused === 'other'
                                ? t('menuCosts.notSaved')
                                : t('menuCosts.wrong', { example })
                          }
                          onType={(value) => type(row, value)}
                        />
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {hasBar && (
        <div ref={bar} className="mcost-bar">
          <p className="mcost-said" role="status" aria-live="polite">
            {status}
          </p>
          <button
            type="submit"
            className="gs-pill is-primary mcost-save"
            aria-disabled={busy || undefined}
          >
            {t('menuCosts.saveCosts')}
          </button>
        </div>
      )}
      {guard.asking != null && (
        <ConfirmDialog
          id="mcost-leave"
          title={t('eventEdit.leaveTitle')}
          keep={t('eventEdit.keepEditing')}
          go={t('eventEdit.leave')}
          pending={false}
          opensPage
          onGo={guard.asking.go}
          onKeep={() => {
            guard.asking?.keep();
            window.setTimeout(() => document.getElementById(BACK_ID)?.focus());
          }}
        >
          <p>{t('menuCosts.leaveBody')}</p>
        </ConfirmDialog>
      )}
    </form>
  );
}

function CostLine({
  row,
  language,
  currency,
  value,
  error,
  onType,
}: {
  row: CostRow;
  language: MoneyLanguage;
  currency: string;
  value: string;
  error: string | null;
  onType: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = fieldId(row.key);
  const blank = value.trim() === '';

  return (
    <li className="mcost-row">
      <div className="mcost-words">
        <p className="mcost-name">
          {row.dish}
          {row.variant != null && (
            <>
              {' · '}
              <span className="mcost-variant">{row.variant}</span>
            </>
          )}
        </p>
        {(row.children || blank) && (
          <p className="mcost-tags">
            {row.children && <span className="mcost-chip">{t('menuCosts.childrenOnly')}</span>}
            {blank && (
              <span id={`${id}-none`} className="mcost-none-yet">
                <span className="mc-ring is-empty mcost-ring" aria-hidden="true" />
                {t('menuCosts.noCostYet')}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="mcost-field">
        <span id={`${id}-cap`} className="mcost-caption">
          {row.variant == null ? t('menuCosts.costPerCover') : t('menuCosts.cost')}
        </span>
        <div className="vr-cost mcost-cost">
          <span id={`${id}-code`} className="vr-currency">
            {currency}
          </span>
          <div className={error == null ? 'desk-box mcost-box' : 'desk-box mcost-box is-wrong'}>
            <input
              id={id}
              type="text"
              inputMode="decimal"
              lang={language}
              value={value}
              placeholder={t('menuCosts.noCostYet')}
              autoComplete="off"
              aria-label={nameOf(row)}
              aria-invalid={error != null}
              aria-describedby={[
                error != null && `${id}-error`,
                `${id}-cap`,
                `${id}-code`,
                blank && `${id}-none`,
              ]
                .filter(Boolean)
                .join(' ')}
              onChange={(changed) => onType(changed.target.value)}
            />
          </div>
        </div>
        {error != null && (
          <p id={`${id}-error`} className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

function measureSaveBar(form: HTMLFormElement | null, bar: HTMLDivElement | null) {
  if (form == null || bar == null) return;
  form.style.setProperty('--mcostBar', `${bar.offsetHeight}px`);
}

function keepClearOfBar(target: Element) {
  target.closest('.mcost-field')?.scrollIntoView?.({ block: 'nearest' });
}

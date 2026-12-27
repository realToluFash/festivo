import {
  ApiError,
  type BudgetSource,
  type BudgetSources,
  type Calibration,
  type CalibrationCurrency,
  type OrganisationEvent,
  type SourcePreview,
} from '@soirely/api-client';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Chevron, Dialog, Head, RowWords, TextAction } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { useAnsweredAgain } from '../../../tabKept.ts';
import { Loading } from './BudgetArea.tsx';
import { BudgetWithheld } from './BudgetWithheld.tsx';
import {
  TEMPLATE_NAME_MAX,
  type NameProblem,
  fromEvents,
  groupName,
  learnedRow,
  lineSays,
  nameProblem,
  previewLine,
  rateText,
  sourceLine,
  vendorPaid,
} from './budgetTemplates.ts';
import { Amount, Block, BudgetRow, Rows } from './QuoteParts.tsx';
import { budgetPath, calibrationPath, templateListPath } from './quotesArea.ts';
import './templates.css';
import './templateList.css';

type Load<T> = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; read: T };

const keyOf = (source: Pick<BudgetSource, 'kind' | 'id'>): string => `${source.kind}:${source.id}`;

interface Parent {
  name: string;
  to: string;
}

function Crumb({
  event,
  name,
  parent,
}: {
  event: OrganisationEvent;
  name: string;
  parent: Parent;
}) {
  const { t } = useTranslation();
  const desk = useDeskTop();

  return (
    <div className="ev-crumb-row">
      <nav className="ev-crumb" aria-label={t('budget.crumb')}>
        <ol>
          <li className="ev-crumb-part">
            <Link to="/app/events">{t('budget.events')}</Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={`/app/events/${encodeURIComponent(event.id)}`}>
              {event.name}
            </Link>
          </li>
          <li className="ev-crumb-part">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <Link className="ev-crumb-name" to={parent.to}>
              {parent.name}
            </Link>
          </li>
          <li className="ev-crumb-part" aria-current="page">
            <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
            <span className="ev-crumb-name">{name}</span>
          </li>
        </ol>
      </nav>
      {desk.bell}
    </div>
  );
}

export function Page({
  event,
  name,
  parent,
  titleRef,
  children,
}: {
  event: OrganisationEvent;
  name: string;
  /** The page the crumb goes back to; Budget when left out. */
  parent?: Parent;
  titleRef: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { layers, covered, setHost } = useDeskLayers();
  const above = parent ?? { name: t('budget.title'), to: budgetPath(event.id) };
  usePageTitle(pageTitle(t, [name, above.name, event.name]));

  return (
    <LayersContext value={layers}>
      <div className="desk ev desk-page ev-page bt">
        <div className="ev-wide bt-page" inert={covered}>
          <Crumb event={event} name={name} parent={above} />
          <div className="bt-title-row">
            <h1 ref={titleRef} className="bt-title" tabIndex={-1}>
              {name}
            </h1>
          </div>
          {children}
        </div>
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

export function Failed({ words, onTry }: { words: string; onTry: () => void }) {
  const { t } = useTranslation();

  return (
    <>
      <p className="desk-line is-ink">{words}</p>
      <TextAction label={t('budgetTemplates.tryAgain')} onClick={onTry} />
    </>
  );
}

/** Start from an earlier budget (sc-96): the sources, the same type first, and the picked one's costs as they would come across. Offered only while the budget has no costs. */
export function StartFromArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const answeredAgain = useAnsweredAgain();
  const title = useRef<HTMLHeadingElement>(null);
  const [load, setLoad] = useState<Load<BudgetSources>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const manages = event.permissions.includes('budget.manage');
  const [costed, setCosted] = useState(false);
  const [deleted, setDeleted] = useState(false);

  useEffect(() => {
    let current = true;
    api.budget(event.id).then(
      (budget) => current && setCosted(budget.lines.length > 0),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain]);

  useEffect(() => {
    let current = true;
    api.budgetSources(event.id).then(
      (read) => current && setLoad({ kind: 'loaded', read }),
      () => current && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain]);

  if (!manages) return <BudgetWithheld event={event} />;
  if (costed) return <Navigate to={budgetPath(event.id)} replace />;

  const sources = load.kind === 'loaded' ? load.read.groups.flatMap((one) => one.sources) : [];
  const shown = sources.find((one) => keyOf(one) === picked) ?? sources[0] ?? null;

  return (
    <Page event={event} name={t('budgetTemplates.startFrom')} titleRef={title}>
      {deleted && (
        <p className="tl-info" role="alert">
          <Glyph name="info" size={16} weight={2.3} />
          {t('budgetTemplates.list.startDeleted')}
        </p>
      )}
      {load.kind === 'loading' && (
        <Loading words={t('budgetTemplates.sourcesLoading')} card={false} />
      )}
      {load.kind === 'failed' && (
        <Failed
          words={t('budgetTemplates.sourcesFailed')}
          onTry={() => {
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {load.kind === 'loaded' && (
        <div className="ev-columns">
          <div className="ev-left">
            <p className="tpl-intro">{t('budgetTemplates.startLine')}</p>
            {!load.read.typed && <p className="tpl-intro">{t('budgetTemplates.noType')}</p>}
            {load.read.groups.map((group) => (
              <SourceGroup
                key={group.kind}
                name={groupName(t, group, event.type)}
                sources={group.sources}
                picked={shown == null ? null : keyOf(shown)}
                onPick={setPicked}
              />
            ))}
            <TextAction
              label={t('budgetTemplates.startEmpty')}
              onClick={() => void navigate(budgetPath(event.id))}
            />
          </div>
          <div className="ev-right">
            {shown != null && (
              <PreviewPane
                key={keyOf(shown)}
                event={event}
                source={shown}
                onStarted={() => void navigate(budgetPath(event.id))}
                onDeleted={() => {
                  setDeleted(true);
                  setPicked(null);
                  setAttempt((n) => n + 1);
                }}
              />
            )}
          </div>
        </div>
      )}
    </Page>
  );
}

function SourceGroup({
  name,
  sources,
  picked,
  onPick,
}: {
  name: string | null;
  sources: readonly BudgetSource[];
  picked: string | null;
  onPick: (key: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const locale = dateLocale();

  return (
    <section
      className="tpl-group"
      {...(name == null
        ? { 'aria-label': t('budgetTemplates.startFrom') }
        : { 'aria-labelledby': id })}
    >
      {name != null && (
        <h2 id={id} className="tpl-caps">
          {name}
        </h2>
      )}
      <ul className="desk-rows bt-rows">
        {sources.map((source) => {
          const on = keyOf(source) === picked;

          return (
            <li key={keyOf(source)}>
              <button
                type="button"
                className={on ? 'desk-row bt-row is-on' : 'desk-row bt-row'}
                aria-current={on ? 'true' : undefined}
                onClick={() => onPick(keyOf(source))}
              >
                <span className="bt-lead tpl-lead">
                  {source.kind === 'template' ? (
                    <TemplateMark />
                  ) : (
                    <Glyph name="calendar" size={20} />
                  )}
                </span>
                <RowWords title={source.name} lines={[sourceLine(t, source, locale)]} />
                <Chevron />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A template deleted after the list loaded (sc-2016) brings nothing across: the page says so and lists the sources again. */
function PreviewPane({
  event,
  source,
  onStarted,
  onDeleted,
}: {
  event: OrganisationEvent;
  source: BudgetSource;
  onStarted: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [load, setLoad] = useState<Load<SourcePreview>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const gone = useEffectEvent(onDeleted);

  useEffect(() => {
    let current = true;
    api.budgetSource(event.id, source.kind, source.id).then(
      (read) => current && setLoad({ kind: 'loaded', read }),
      (error: unknown) => {
        if (!current) return;
        if (templateGone(source.kind, error)) gone();
        else setLoad({ kind: 'failed' });
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, source.kind, source.id, attempt]);

  async function start(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      await api.startBudgetFrom(event.id, source.kind, source.id);
    } catch (error) {
      setBusy(false);
      if (templateGone(source.kind, error)) {
        onDeleted();

        return;
      }
      setRefused(
        error instanceof ApiError && error.is('budget_has_costs')
          ? t('budgetTemplates.hasCosts')
          : t('budgetTemplates.startFailed'),
      );

      return;
    }
    onStarted();
  }

  const line = load.kind === 'loaded' ? previewLine(t, load.read, event.currency) : null;

  return (
    <section className="tpl-pane" aria-label={source.name}>
      <h2 className="tpl-preview-title">{source.name}</h2>
      {load.kind === 'loading' && <Loading card={false} />}
      {load.kind === 'failed' && (
        <Failed
          words={t('budgetTemplates.previewFailed')}
          onTry={() => {
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {load.kind === 'loaded' && (
        <>
          {line != null && <p className="tpl-preview-line">{line}</p>}
          <Rows>
            {load.read.lines.map((one, index) => (
              <li key={`${one.label}-${index}`}>
                <BudgetRow
                  title={one.label}
                  lines={[lineSays(t, one, load.read.source, event.currency, locale)]}
                  end={
                    one.rate == null ? null : one.fallback === 'other_currency' ||
                      Number(one.rate) === 0 ? (
                      <span className="bt-mark-word">
                        <span className="bt-dashed" aria-hidden="true" />
                        {t('budget.notPriced')}
                      </span>
                    ) : (
                      <Amount value={rateText(t, one.basis, one.rate, event.currency, locale)} />
                    )
                  }
                />
              </li>
            ))}
          </Rows>
          {refused != null && (
            <p className="desk-error" role="alert">
              <Glyph name="alert" size={15} weight={2.2} />
              {refused}
            </p>
          )}
          <button
            type="button"
            className="tpl-primary"
            aria-disabled={busy || undefined}
            onClick={() => void start()}
          >
            {busy ? t('budgetTemplates.starting') : t('budgetTemplates.startFromThis')}
          </button>
        </>
      )}
    </section>
  );
}

function templateGone(kind: BudgetSource['kind'], error: unknown): boolean {
  return kind === 'template' && error instanceof ApiError && error.status === 404;
}

/** Calibration (sc-96): the organisation's concluded events the reader can read, one set of figures per currency. Without `vendors` the page is not found, as Against plan's. */
export function CalibrationArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const answeredAgain = useAnsweredAgain();
  const title = useRef<HTMLHeadingElement>(null);
  const [load, setLoad] = useState<Load<Calibration> | { kind: 'withheld' }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retried = useRef(false);

  useEffect(() => {
    let current = true;
    api.calibration(event.id).then(
      (read) => current && setLoad({ kind: 'loaded', read }),
      (error: unknown) =>
        current &&
        setLoad((was) =>
          error instanceof ApiError && (error.is('plan_required') || error.status === 403)
            ? { kind: 'withheld' }
            : was.kind === 'loaded'
              ? was
              : { kind: 'failed' },
        ),
    );

    return () => {
      current = false;
    };
  }, [event.id, attempt, answeredAgain]);

  useEffect(() => {
    if (retried.current && load.kind !== 'loading') title.current?.focus();
  }, [load.kind]);

  if (load.kind === 'withheld') return <BudgetWithheld event={event} />;

  return (
    <Page event={event} name={t('budgetTemplates.calibration')} titleRef={title}>
      {load.kind === 'loading' && (
        <Loading words={t('budgetTemplates.calibrationLoading')} card={false} />
      )}
      {load.kind === 'failed' && (
        <Failed
          words={t('budgetTemplates.calibrationFailed')}
          onTry={() => {
            retried.current = true;
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {load.kind === 'loaded' &&
        (load.read.currencies.length === 0 ? (
          <p className="tpl-empty">{t('budgetTemplates.nothingToLearn')}</p>
        ) : (
          load.read.currencies.map((one) => <CurrencyPart key={one.currency} part={one} />)
        ))}
    </Page>
  );
}

function CurrencyPart({ part }: { part: CalibrationCurrency }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const locale = dateLocale();
  const categories = (
    <Rows>
      {part.categories.map((learned) => {
        const row = learnedRow(t, learned, part.currency, locale);

        return (
          <li key={learned.category}>
            <BudgetRow
              title={t(`vendors.categories.${learned.category}`)}
              lines={[row.line]}
              end={<Amount value={row.value} />}
            />
          </li>
        );
      })}
    </Rows>
  );

  return (
    <section className="tpl-currency" aria-labelledby={id}>
      <h2 id={id} className="tpl-caps">
        {t('budgetTemplates.inCurrencyHead', { currency: part.currency })}
      </h2>
      {part.vendors.length === 0 ? (
        categories
      ) : (
        <div className="ev-columns">
          <div className="ev-left">
            <div className="desk-block">
              <Head title={t('budgetTemplates.byCategory')} level={3} />
              {categories}
            </div>
          </div>
          <div className="ev-right">
            <div className="desk-block">
              <Head title={t('budgetTemplates.byVendor')} level={3} />
              <Rows>
                {part.vendors.map((vendor) => (
                  <li key={vendor.id}>
                    <BudgetRow
                      title={vendor.name}
                      lines={[
                        `${t('budgetTemplates.paidAcross')} · ${fromEvents(t, vendor.events)}`,
                      ]}
                      end={<Amount value={vendorPaid(vendor, locale, i18n.language)} />}
                    />
                  </li>
                ))}
              </Rows>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Other events, on a budget with costs: Save as template and Templates for budget.manage, Calibration where the plan has `vendors`. */
export function OtherEventsBlock({
  eventId,
  saves,
  calibrates,
  onSave,
}: {
  eventId: string;
  saves: boolean;
  calibrates: boolean;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  if (!saves && !calibrates) return null;

  return (
    <Block title={t('budgetTemplates.otherEvents')}>
      <Rows>
        {saves && (
          <li>
            <BudgetRow
              title={t('budgetTemplates.saveTemplate')}
              lines={[t('budgetTemplates.saveCaption')]}
              onOpen={onSave}
            />
          </li>
        )}
        {saves && (
          <li>
            <BudgetRow
              title={t('budgetTemplates.list.title')}
              lines={[t('budgetTemplates.list.caption')]}
              to={templateListPath(eventId)}
            />
          </li>
        )}
        {calibrates && (
          <li>
            <BudgetRow
              title={t('budgetTemplates.calibration')}
              lines={[t('budgetTemplates.calibrationCaption')]}
              to={calibrationPath(eventId)}
            />
          </li>
        )}
      </Rows>
    </Block>
  );
}

/** Save as template: the name refused at the field before sending, or by the server when taken; saved, it closes and says nothing. */
export function SaveTemplateDialog({
  eventId,
  costs,
  currency,
  onDismiss,
  onSaved,
}: {
  eventId: string;
  costs: number;
  currency: string;
  onDismiss: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<NameProblem | 'taken' | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(): Promise<void> {
    if (busy) return;
    const refused = nameProblem(name);
    setFailed(false);
    if (refused != null) {
      setProblem(refused);
      field.current?.focus();

      return;
    }
    setBusy(true);
    try {
      await api.saveBudgetTemplate(eventId, name.trim());
    } catch (error) {
      setBusy(false);
      const words = error instanceof ApiError ? error.fieldErrors().name : undefined;
      if (words == null) {
        setFailed(true);

        return;
      }
      setTaken(words);
      setProblem('taken');
      field.current?.focus();

      return;
    }
    onSaved();
  }

  function typed(next: string): void {
    setName(next);
    if (problem == null) return;
    if (problem === 'taken' || nameProblem(next) == null) setProblem(null);
  }

  const said =
    problem === 'taken'
      ? (taken ?? t('budgetTemplates.save.taken'))
      : problem === 'long'
        ? t('budgetTemplates.save.long', { max: TEMPLATE_NAME_MAX })
        : problem === 'blank'
          ? t('budgetTemplates.save.blank')
          : null;

  return (
    <Dialog
      title={t('budgetTemplates.save.title')}
      verb={busy ? t('budgetTemplates.save.saving') : t('budgetTemplates.save.save')}
      locked={busy}
      first={field}
      onDismiss={onDismiss}
      onConfirm={() => void save()}
    >
      <form
        className="tpl-save"
        noValidate
        onSubmit={(sent) => {
          sent.preventDefault();
          void save();
        }}
      >
        {failed && (
          <div className="bt-alert" role="alert">
            <Glyph name="alert" size={16} weight={2.3} />
            <p>{t('budgetTemplates.save.failed')}</p>
          </div>
        )}
        <div className="desk-field">
          <label htmlFor={id} className="desk-label">
            {t('budgetTemplates.save.name')}
          </label>
          <div className={said == null ? 'desk-box' : 'desk-box is-wrong'}>
            <input
              ref={field}
              id={id}
              type="text"
              value={name}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={said != null}
              aria-describedby={said == null ? `${id}-line` : `${id}-error ${id}-line`}
              onChange={(change) => typed(change.target.value)}
            />
          </div>
          {said != null && (
            <p
              id={`${id}-error`}
              className="desk-error"
              role={problem === 'taken' ? 'alert' : undefined}
            >
              <Glyph name="alert" size={15} weight={2.2} />
              {said}
            </p>
          )}
        </div>
        <p id={`${id}-line`} className="tpl-save-line">
          {t('budgetTemplates.save.line', { count: costs, currency })}
        </p>
      </form>
    </Dialog>
  );
}

/** A template, drawn here as the demo draws it: the product's icon set has none. */
export function TemplateMark() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x={3} y={3} width={18} height={18} rx={2} />
      <path d="M3 9h18" />
      <path d="M9 21V9" />
    </svg>
  );
}

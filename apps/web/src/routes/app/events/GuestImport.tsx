import { ApiError, type OrganisationEvent } from '@soirely/api-client';
import {
  type Analysis,
  type Bulks,
  type Decisions,
  IMPORT_FILTERS,
  IMPORT_MEANINGS,
  IMPORT_ROWS_MOST,
  type ImportColumn,
  type ImportContext,
  type ImportFilter,
  type ImportFix,
  type ImportMeaning,
  type ImportPlan,
  type ImportProblem,
  type ImportVerb,
  type LikeOffer,
  type LimitRefusal,
  type ReadSheet,
  type RowFate,
  type PastedGuestRow,
  type Refusals,
  type SheetRefusal,
  analyse,
  analysePastedImport,
  applyLike,
  chooseMeaning,
  columnCounts,
  columnsMissing,
  columnsOf,
  decide,
  decidedFix,
  eventAllows,
  firstColumnMissing,
  fixId,
  fixesOf,
  forgetProblem,
  goneGuests,
  importCounts,
  importVerbOf,
  likeCounts,
  likeOffer,
  likeProblems,
  limitRefusalOf,
  numberFormat,
  planOf,
  addRefusals,
  readPastedGuestRows,
  refusedRows,
  sheetRefusal,
  shownHeld,
  shownPhase,
  shownProblems,
  undecide,
  undecideRefused,
  undoPress,
  withRefusals,
} from '@soirely/domain';
import {
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { LimitRefusalDialog } from '../../../components/LimitRefusal.tsx';
import { Ask, RowWords } from '../../../components/SettingsParts.tsx';
import { Skeleton } from '../../../components/Skeleton.tsx';
import { useReadOnlyRefusal } from '../../../components/useReadOnlyRefusal.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { type NamedSheet, readImportFile } from '../../../guestImportFile.ts';
import { type ImportKey, importKeyEnds, importKeyFor } from '../../../guestImportKey.ts';
import { type KeptImport, discardKept, keepImport, keptImport } from '../../../guestImportKept.ts';
import { currentLocale, dateLocale } from '../../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../../layers.ts';
import { offButton } from '../../../offButton.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { useLoadedAt, useServerNow } from '../../../serverNow.ts';
import { canOn } from '../../../session.ts';
import { writingToGuests } from './messagesArea.ts';
import { ImportRunsLayers, ImportsSoFar } from './ImportsSoFar.tsx';
import { GuestImportPasteBox } from './GuestImportPasteBox.tsx';
import { MovedHere } from './MovedHere.tsx';
import { useImportRuns } from './useImportRuns.ts';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import './guests.css';
import './guestImport.css';

type Step = 'file' | 'columns' | 'fix' | 'create' | 'created';

const STEPS = ['file', 'columns', 'fix', 'create'] as const;
const PASTE_STEPS = ['file', 'fix', 'create'] as const;

type FileView =
  | { kind: 'drop' }
  | { kind: 'reading'; name: string }
  | { kind: 'sheets'; name: string; sheets: readonly NamedSheet[] }
  | { kind: 'refused'; why: SheetRefusal; name: string; size: number; rows: number };

type ContextLoad =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; context: ImportContext };

interface Source {
  file: string;
  sheet: ReadSheet;
}

interface Created {
  ids: readonly string[];
  updated: number;
  skipped: number;
  dropped: number;
  kept: number;
}

type HeadingRef = RefObject<HTMLHeadingElement | null>;

const byHeading = (headings: readonly string[]) =>
  columnsOf({ headings, rows: [] }).filter((column) => column.how === 'heading').length;

/** Import guests from a spreadsheet (sc-3781): the four steps on this device, and nothing created until the last button. */
export function GuestImport({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const navigate = useNavigate();
  const { layers, covered, setHost } = useDeskLayers();
  const now = useServerNow();
  const loadedAt = useLoadedAt(event);
  const invites =
    canOn(event, 'messages.manage') && eventAllows(shownPhase(event, loadedAt, now), 'invite');
  const [kept, setKept] = useState<KeptImport | null>(() => keptImport(event.id));
  const [step, setStep] = useState<Step>(kept == null ? 'file' : 'fix');
  const [file, setFile] = useState<FileView>({ kind: 'drop' });
  const [pasteOpen, setPasteOpen] = useState(false);
  const [text, setText] = useState('');
  const [pasteError, setPasteError] = useState<number | null>(null);
  const [pasted, setPasted] = useState<readonly PastedGuestRow[] | null>(kept?.pasted ?? null);
  const readText = useRef<string | null>(null);
  const [source, setSource] = useState<Source | null>(() =>
    kept == null || kept.pasted != null
      ? null
      : {
          file: kept.file,
          sheet: { headings: kept.columns.map((one) => one.heading), rows: kept.rows },
        },
  );
  const [columns, setColumns] = useState<readonly ImportColumn[]>(kept?.columns ?? []);
  const [matched, setMatched] = useState(() =>
    byHeading(kept?.columns.map((column) => column.heading) ?? []),
  );
  const [decisions, setDecisions] = useState<Decisions>(kept?.decisions ?? {});
  const [filter, setFilter] = useState<ImportFilter>('all');
  const [held, setHeld] = useState<string | null>(null);
  const [bulks, setBulks] = useState<Bulks>({});
  const [load, setLoad] = useState<ContextLoad>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [refused, setRefused] = useState<Refusals>(new Map());
  const [gone, setGone] = useState<ReadonlyMap<number, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState('');
  const [limited, setLimited] = useState<LimitRefusal | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const pending = useRef<ImportKey | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const refusedRow = useRef<number | null>(null);
  const reopened = kept != null && step !== 'created';
  const readOnly = useReadOnlyRefusal(pasted == null ? 'import' : 'importPaste', () =>
    heading.current?.focus(),
  );
  const runs = useImportRuns(event.id, step === 'file');
  const fixWords = useFixWords(pasted != null);

  usePageTitle(pageTitle(t, [t('guestImport.title'), event.name]));

  useEffect(() => {
    let current = true;
    api.guests(event.id).then(
      (list) => {
        if (!current) return;
        setLoad({
          kind: 'ready',
          context: {
            groups: list.groups.map((group) => ({ id: group.id, name: group.name })),
            guests: list.guests.map((guest) => ({
              id: guest.id,
              fullName: guest.fullName,
              email: guest.email,
              mobile: guest.mobile,
            })),
            homeCountry: event.venue?.address?.countryCode ?? null,
          },
        });
      },
      () => current && setLoad({ kind: 'failed' }),
    );

    return () => {
      current = false;
    };
  }, [event.id, event.venue?.address?.countryCode, attempt]);

  useEffect(() => () => reading.current?.abort(), []);

  useEffect(() => {
    if (refusedRow.current == null && !(step === 'file' && pasteOpen)) heading.current?.focus();
  }, [step, file.kind, load.kind, pasteOpen]);

  useEffect(() => {
    const row = refusedRow.current;
    if (row == null || load.kind === 'loading') return;
    refusedRow.current = null;
    const name = root.current?.querySelector<HTMLElement>(`[data-problem^="${row}:"] h3`);
    (name ?? heading.current)?.focus();
  }, [load]);

  const pasteDecisions = pasted == null ? null : decisions;
  const analysis = useMemo<Analysis | null>(() => {
    if (load.kind !== 'ready') return null;
    if (pasted != null && pasteDecisions != null && event.organisationCountry != null)
      return analysePastedImport(
        pasted,
        pasteDecisions,
        { ...load.context, homeCountry: event.organisationCountry, gone },
        refused,
      );
    if (source == null) return null;

    return withRefusals(
      analyse(source.sheet.rows, columns, { ...load.context, gone }),
      refused,
      source.sheet.rows,
      columns,
    );
  }, [source, columns, load, refused, gone, pasted, event.organisationCountry, pasteDecisions]);
  const plan = useMemo(
    () => (analysis == null ? null : planOf(analysis, decisions, pasted != null)),
    [analysis, decisions, pasted],
  );
  const toFix = analysis == null ? null : new Set(analysis.problems.map((one) => one.row)).size;
  const guestsAt = `/app/events/${encodeURIComponent(event.id)}/guests`;

  function switchPaste(open: boolean): void {
    reading.current?.abort();
    setFile({ kind: 'drop' });
    setPasteOpen(open);
    setText('');
    setPasteError(null);
    setPasted(null);
    readText.current = null;
  }

  function readList(): void {
    if (event.organisationCountry == null) return;
    if (readText.current !== text) {
      const rows = readPastedGuestRows(text, event.organisationCountry);
      if (rows.length === 0 || rows.length > IMPORT_ROWS_MOST) {
        setPasteError(rows.length);
        return;
      }
      readText.current = text;
      setSource(null);
      setPasted(rows);
      setColumns([]);
      setDecisions({});
      setBulks({});
      setRefused(new Map());
      setGone(new Map());
      setFailed(false);
    }
    setPasteError(null);
    setFilter('all');
    setHeld(null);
    setStep('fix');
  }

  function choose(chosen: File): void {
    reading.current?.abort();
    const stop = new AbortController();
    reading.current = stop;
    setFile({ kind: 'reading', name: chosen.name });
    readImportFile(chosen, stop.signal).then(
      (read) => {
        if (stop.signal.aborted) return;
        if (read.kind === 'refused') {
          setFile({
            kind: 'refused',
            why: read.why,
            name: chosen.name,
            size: chosen.size,
            rows: 0,
          });
          return;
        }
        if (read.sheets.length > 1) {
          setFile({ kind: 'sheets', name: chosen.name, sheets: read.sheets });
          return;
        }
        takeSheet(chosen.name, read.sheets[0]?.sheet ?? { headings: [], rows: [] }, chosen.size);
      },
      () => undefined,
    );
  }

  function takeSheet(name: string, sheet: ReadSheet, size = 0): void {
    const why = sheetRefusal(sheet);
    if (why != null) {
      setFile({ kind: 'refused', why, name, size, rows: sheet.rows.length });
      return;
    }
    const read = columnsOf(sheet);
    setPasted(null);
    setSource({ file: name, sheet });
    setColumns(read);
    setMatched(byHeading(sheet.headings));
    setDecisions({});
    setBulks({});
    setHeld(null);
    setRefused(new Map());
    setGone(new Map());
    setFilter('all');
    setFailed(false);
    setFile({ kind: 'drop' });
    setStep('columns');
  }

  function stopReading(): void {
    reading.current?.abort();
    setFile({ kind: 'drop' });
    setSaid(t('guestImport.stopped'));
  }

  function openRows(to: ImportFilter, rows: readonly ImportProblem[]): void {
    setStep('fix');
    setFilter(to);
    setHeld(null);
    const first = rows[0];
    if (first == null) return;
    window.setTimeout(() => {
      root.current
        ?.querySelector<HTMLElement>(
          pasted == null ? `[data-problem="${first.id}"] h3` : `[data-row="${first.row}"] h3`,
        )
        ?.focus();
    }, 0);
  }

  function stillToDecide(next: Decisions): number {
    if (analysis == null) return 0;
    const open = shownProblems(analysis.problems, next, 'open');

    return pasted == null ? open.length : new Set(open.map((problem) => problem.row)).size;
  }

  function decideOne(id: string, key: string): void {
    if (analysis == null) return;
    const next = decide(decisions, id, key);
    setDecisions(next);
    setHeld(likeProblems(analysis.problems, next, id).length > 0 ? id : null);
  }

  function undoOne(problem: ImportProblem): void {
    setDecisions((was) => undecide(was, problem.id));
    setBulks((was) => forgetProblem(was, problem.id));
    setSaid(t('guestImport.undone', { row: problem.row }));
  }

  function applyToLike(problem: ImportProblem): void {
    const key = decisions[problem.id];
    const fix = analysis == null ? null : decidedFix(problem, analysis.problems, decisions);
    if (analysis == null || key == null || fix == null) return;
    const ids = likeProblems(analysis.problems, decisions, problem.id);
    const next = applyLike(decisions, ids, key);
    setDecisions(next);
    setBulks((was) => ({ ...was, [problem.id]: { key, ids } }));
    setSaid(
      t('guestImport.liked', {
        fix: fixWords(fix, 'fix'),
        count: ids.length,
        open: stillToDecide(next),
      }),
    );
  }

  function undoLike(problem: ImportProblem): void {
    const undone = undoPress(decisions, bulks, problem.id);
    setDecisions(undone.decisions);
    setBulks(undone.bulks);
    setSaid(
      t('guestImport.undoneAll', {
        count: undone.back.length,
        open: stillToDecide(undone.decisions),
      }),
    );
  }

  function addNothing(): void {
    discardKept(event.id);
    setKept(null);
    void navigate(guestsAt);
  }

  function discardKeptRows(): void {
    discardKept(event.id);
    setKept(null);
    setDiscarding(false);
    setSource(null);
    switchPaste(false);
    setColumns([]);
    setDecisions({});
    setBulks({});
    setHeld(null);
    setRefused(new Map());
    setGone(new Map());
    setFile({ kind: 'drop' });
    setStep('file');
  }

  async function create(keep: boolean): Promise<void> {
    if (busy || analysis == null || plan == null || (source == null && pasted == null)) return;
    const origin =
      pasted == null
        ? { file: source?.file ?? '', read: source?.sheet.rows.length ?? 0 }
        : { source: 'pasted' as const, read: pasted.length };
    if (!keep && plan.open > 0) {
      openRows('open', shownProblems(analysis.problems, decisions, 'open'));
      return;
    }
    const pressed = importVerbOf(plan);
    const counts = importCounts(plan, keep);
    const sent = JSON.stringify([plan.rows, counts, origin]);
    pending.current = importKeyFor(pending.current, sent);
    const { key } = pending.current;
    setBusy(true);
    setFailed(false);
    let failure: unknown;
    try {
      const done =
        plan.rows.length === 0
          ? { created: [], updated: 0 }
          : await api.importGuests(event.id, plan.rows, counts, origin, key);
      const keptRows = keep ? plan.openRows : [];
      if (keptRows.length > 0) {
        const open = new Set(keptRows);
        const next = keepImport(
          event.id,
          {
            file: source?.file ?? '',
            ...(pasted == null ? {} : { pasted: pasted.filter((row) => open.has(row.row)) }),
            created: (kept?.created ?? 0) + done.created.length,
            columns,
            rows: (source?.sheet.rows ?? []).filter((row) => open.has(row.row)),
            decisions: Object.fromEntries(
              Object.entries(decisions).filter(([id]) => open.has(Number(id.split(':')[0]))),
            ),
          },
          kept,
        );
        setKept(next);
      } else {
        discardKept(event.id);
        setKept(null);
      }
      setCreated({
        ids: done.created,
        updated: plan.updated,
        skipped: plan.skipped,
        dropped: plan.dropped,
        kept: keptRows.length,
      });
      setStep('created');
    } catch (error) {
      failure = error;
      if (readOnly.refuse(error)) return;
      const limit = limitRefusalOf(
        error,
        pasted == null ? 'guestImport' : 'guestImportPaste',
        t,
        dateLocale(),
      );
      if (limit != null) {
        setLimited(limit);
        return;
      }
      const rows =
        error instanceof ApiError && error.status === 422
          ? refusedRows(error.problem.violations ?? [])
          : new Map<number, Set<string>>();
      if (rows.size > 0) {
        if (analysis != null) {
          const guests = goneGuests(analysis, decisions, rows);
          if (guests.size > 0) setGone((was) => new Map([...was, ...guests]));
          setDecisions((was) => undecideRefused(analysis, was, rows));
        }
        setRefused((was) => addRefusals(was, rows, pressed === 'update' ? 'update' : 'create'));
        setAttempt((was) => was + 1);
        setSaid(
          t(pressed === 'update' ? 'guestImport.reopenedUpdate' : 'guestImport.reopened', {
            count: rows.size,
            rows: [...rows.keys()].join(', '),
          }),
        );
        refusedRow.current = Math.min(...rows.keys());
        setStep('fix');
        setFilter('open');
        setHeld(null);
        return;
      }
      setFailed(true);
    } finally {
      if (importKeyEnds(failure)) pending.current = null;
      setBusy(false);
    }
  }

  return (
    <LayersContext value={layers}>
      <div ref={root} className="desk ev gs gi">
        <div className="ev-wide gi-page" inert={covered}>
          <div className="ev-crumb-row">
            <nav className="ev-crumb" aria-label={t('eventPage.crumb')}>
              <ol>
                <li className="ev-crumb-part">
                  <Link to="/app/events">{t('events.title')}</Link>
                </li>
                <li className="ev-crumb-part">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <Link
                    className="ev-crumb-name"
                    to={`/app/events/${encodeURIComponent(event.id)}`}
                  >
                    {event.name}
                  </Link>
                </li>
                <li className="ev-crumb-part">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <Link
                    className="ev-crumb-name"
                    to={`/app/events/${encodeURIComponent(event.id)}/guests`}
                  >
                    {t('eventPage.guests')}
                  </Link>
                </li>
                <li className="ev-crumb-part" aria-current="page">
                  <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                  <span className="ev-crumb-name">{t('guestImport.crumb')}</span>
                </li>
              </ol>
            </nav>
            {desk.bell}
          </div>
          <MovedHere />
          <StepBar
            step={step}
            plan={step === 'file' ? null : plan}
            origin={
              pasted != null ? 'list' : source != null || file.kind === 'sheets' ? 'file' : 'either'
            }
          />
          <p className="visually-hidden" role="status">
            {said}
          </p>
          {load.kind === 'loading' && step !== 'file' && (
            <Skeleton words={t('guestImport.loading')} shape="rows" rowHeight={56} rows={4} />
          )}
          {load.kind === 'failed' && (
            <div className="gi-refused" role="alert">
              <Glyph name="alert" size={20} weight={2.2} />
              <div>
                <p className="desk-line is-ink">{t('guestImport.loadFailed')}</p>
                <button
                  type="button"
                  className="gs-pill is-secondary gi-pill"
                  onClick={() => {
                    setLoad({ kind: 'loading' });
                    setAttempt((was) => was + 1);
                  }}
                >
                  {t('guestImport.tryAgain')}
                </button>
              </div>
            </div>
          )}
          {step === 'file' && (
            <FileStep
              file={file}
              heading={heading}
              paste={
                pasteOpen ? (
                  <>
                    {pasteError != null && pasteError > 0 && (
                      <div className="gi-refused" role="alert">
                        <Glyph name="alert" size={20} weight={2.2} />
                        <div>
                          <h2 className="gi-refused-title">
                            {t('guestImport.paste.tooManyTitle')}
                          </h2>
                          <p className="desk-line is-ink">
                            {t('guestImport.paste.tooMany', { count: pasteError })}
                          </p>
                          <p className="desk-line">{t('guestImport.nothing')}</p>
                        </div>
                      </div>
                    )}
                    <ImportsSoFar runs={runs} now={now} timeZone={event.timeZone} />
                    <GuestImportPasteBox
                      text={text}
                      focusBox
                      nothing={pasteError === 0}
                      words={{
                        label: t('guestImport.paste.label'),
                        hint: t('guestImport.paste.hint'),
                        nothing: t('guestImport.paste.nothing'),
                        read: t('guestImport.paste.read'),
                        useFile: t('guestImport.paste.useFile'),
                      }}
                      onText={(value) => {
                        setText(value);
                        setPasteError(null);
                      }}
                      onRead={readList}
                      onFile={() => switchPaste(false)}
                    />
                  </>
                ) : null
              }
              onPaste={event.organisationCountry == null ? undefined : () => switchPaste(true)}
              onChoose={choose}
              onStop={stopReading}
              onOther={() => setFile({ kind: 'drop' })}
              onSheet={(named) => file.kind === 'sheets' && takeSheet(file.name, named.sheet)}
            >
              <ImportsSoFar runs={runs} now={now} timeZone={event.timeZone} />
            </FileStep>
          )}
          {step === 'columns' && source != null && (
            <ColumnsStep
              columns={columns}
              matched={matched}
              source={source}
              toFix={toFix}
              heading={heading}
              onChoose={(at, meaning) => setColumns((was) => chooseMeaning(was, at, meaning))}
              onBack={() => {
                setStep('file');
                setFile({ kind: 'drop' });
              }}
              onNext={() => setStep(toFix === 0 ? 'create' : 'fix')}
            />
          )}
          {step === 'fix' &&
            analysis != null &&
            plan != null &&
            (source != null || pasted != null) && (
              <FixStep
                analysis={analysis}
                rows={pasted?.length ?? source?.sheet.rows.length ?? 0}
                pasted={pasted}
                fates={plan.fates}
                open={plan.open}
                fine={plan.fates.size - new Set(analysis.problems.map((one) => one.row)).size}
                kept={reopened ? kept : null}
                decisions={decisions}
                bulks={bulks}
                held={held}
                filter={filter}
                heading={heading}
                onFilter={(to) => {
                  setFilter(to);
                  setHeld(null);
                }}
                onChooseAnother={() => setDiscarding(true)}
                onDecide={decideOne}
                onUndo={undoOne}
                onApply={applyToLike}
                onUndoAll={undoLike}
                onBack={() => {
                  setHeld(null);
                  setStep(pasted == null ? 'columns' : 'file');
                }}
                onNext={() => {
                  setHeld(null);
                  setStep('create');
                }}
              />
            )}
          {step === 'create' && analysis != null && plan != null && (
            <CreateStep
              analysis={analysis}
              plan={plan}
              decisions={decisions}
              heading={heading}
              failed={failed}
              busy={busy}
              pasted={pasted != null}
              onChange={openRows}
              onCreate={(keep) => void create(keep)}
              onNothing={addNothing}
            />
          )}
          {step === 'created' && created != null && (
            <CreatedStep
              created={created}
              invites={invites}
              heading={heading}
              guestsAt={guestsAt}
              onInvite={() => {
                const to = writingToGuests(event.id, created.ids);
                void navigate(to.to, { state: to.state });
              }}
            />
          )}
        </div>
        {discarding && kept != null && (
          <Ask
            title={t(
              pasted == null ? 'guestImport.discardTitle' : 'guestImport.paste.discardTitle',
              { count: pasted?.length ?? kept.rows.length, file: kept.file },
            )}
            line={t('guestImport.discardLine', { count: kept.created })}
            keep={t('guestImport.discardKeep')}
            go={t(pasted == null ? 'guestImport.discardGo' : 'guestImport.paste.discardGo')}
            onKeep={() => setDiscarding(false)}
            onGo={discardKeptRows}
          />
        )}
        {limited != null && (
          <LimitRefusalDialog
            refusal={limited}
            guestsAt={guestsAt}
            eventId={event.id}
            onBack={() => {
              setLimited(null);
              heading.current?.focus();
            }}
          />
        )}
        <ImportRunsLayers runs={runs} />
        {readOnly.dialog}
        <div ref={setHost} className="desk-layers" />
      </div>
    </LayersContext>
  );
}

function StepBar({
  step,
  plan,
  origin,
}: {
  step: Step;
  plan: ImportPlan | null;
  origin: 'either' | 'file' | 'list';
}) {
  const { t } = useTranslation();
  const steps: readonly Step[] = origin === 'list' ? PASTE_STEPS : STEPS;
  const at = step === 'created' ? steps.length : steps.indexOf(step);
  const verb = plan == null ? null : importVerbOf(plan);

  return (
    <div className="gi-bar">
      <ol className="gi-steps" aria-label={t('guestImport.stepsLabel')}>
        {steps.map((one, index) => {
          const done = index < at;
          const now = index === at;

          return (
            <li
              key={one}
              className={['gi-step', done && 'is-done', now && 'is-now'].filter(Boolean).join(' ')}
              aria-current={now ? 'step' : undefined}
            >
              <span className="gi-step-mark" aria-hidden="true">
                {done ? <Glyph name="tick" size={14} weight={3} /> : index + 1}
              </span>
              <span>{t(`guestImport.steps.${one === 'file' ? origin : one}`)}</span>
              {done && <span className="visually-hidden">, {t('guestImport.stepDone')}</span>}
            </li>
          );
        })}
      </ol>
      {plan != null && verb !== 'nothing' && (
        <p className="gi-will" aria-live="polite">
          <span className="gi-will-word">
            {verb === 'update' ? t('guestImport.willBeUpdated') : t('guestImport.willBeCreated')}
          </span>
          <span className="gi-will-count">
            {numberFormat(currentLocale()).format(verb === 'update' ? plan.updated : plan.created)}
          </span>
        </p>
      )}
    </div>
  );
}

function StepHead({
  heading,
  title,
  line,
  children,
}: {
  heading: HeadingRef;
  title: string;
  line?: string;
  children?: ReactNode;
}) {
  return (
    <header className="gi-head">
      <h1 ref={heading} className="gs-title" tabIndex={-1}>
        {title}
      </h1>
      {line != null && <p className="desk-line">{line}</p>}
      {children}
    </header>
  );
}

function FileStep({
  file,
  heading,
  paste,
  onPaste,
  onChoose,
  onStop,
  onOther,
  onSheet,
  children,
}: {
  file: FileView;
  heading: HeadingRef;
  paste: ReactNode;
  onPaste: (() => void) | undefined;
  onChoose: (file: File) => void;
  onStop: () => void;
  onOther: () => void;
  onSheet: (sheet: NamedSheet) => void;
  /** Imports so far, between the how-to and the drop area (sc-3783). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState(0);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const name = useId();

  if (file.kind === 'sheets') {
    return (
      <section className="gi-step-body">
        <StepHead
          heading={heading}
          title={t('guestImport.sheetsTitle')}
          line={t('guestImport.sheetsLine', { file: file.name, count: file.sheets.length })}
        />
        <fieldset className="desk-choices gi-sheets">
          <legend className="visually-hidden">{t('guestImport.sheetsTitle')}</legend>
          <ul className="desk-rows">
            {file.sheets.map((one, index) => (
              <li key={`${one.name}-${index}`}>
                <label className={index === sheet ? 'desk-row is-picked' : 'desk-row'}>
                  <RowWords
                    title={one.name}
                    lines={[
                      one.sheet.rows.length === 0
                        ? t('guestImport.empty')
                        : t('guestImport.sheetRows', {
                            count: one.sheet.rows.length,
                            headings: one.sheet.headings.filter((cell) => cell !== '').join(', '),
                          }),
                    ]}
                  />
                  <input
                    type="radio"
                    className="desk-radio"
                    name={name}
                    checked={index === sheet}
                    onChange={() => setSheet(index)}
                  />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <div className="gi-foot">
          <button type="button" className="gs-pill is-secondary gi-pill" onClick={onOther}>
            {t('guestImport.otherFile')}
          </button>
          <button
            type="button"
            className="gs-pill is-primary gi-pill"
            onClick={() => {
              const chosen = file.sheets[sheet];
              if (chosen != null) onSheet(chosen);
            }}
          >
            {t('guestImport.useSheet')}
          </button>
        </div>
      </section>
    );
  }

  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (chosen != null) onChoose(chosen);
  };
  const dropped = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setOver(false);
    const chosen = event.dataTransfer.files[0];
    if (chosen != null) onChoose(chosen);
  };

  return (
    <section className="gi-step-body">
      <StepHead heading={heading} title={t('guestImport.title')} line={t('guestImport.hint')} />
      {paste ?? (
        <>
          <p className="desk-note">{t('guestImport.howTo')}</p>
          {file.kind === 'refused' && (
            <div className="gi-refused" role="alert">
              <Glyph name="alert" size={20} weight={2.2} />
              <div>
                <h2 className="gi-refused-title">{t(`guestImport.refusedTitle.${file.why}`)}</h2>
                <p className="desk-line is-ink">
                  {t(`guestImport.refused.${file.why}`, {
                    file: file.name,
                    size: numberFormat(currentLocale(), { maximumFractionDigits: 1 }).format(
                      file.size / (1024 * 1024),
                    ),
                    count: file.rows,
                  })}
                </p>
                <p className="desk-line">{t('guestImport.nothing')}</p>
              </div>
            </div>
          )}
          {children}
          {file.kind === 'reading' ? (
            <div className="gi-drop is-reading" role="status">
              <span className="pending-spinner desk-turning" aria-hidden="true" />
              <span className="gi-drop-words">{t('guestImport.reading', { file: file.name })}</span>
              <button type="button" className="gs-pill is-secondary gi-pill" onClick={onStop}>
                {t('guestImport.stop')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={over ? 'gi-drop is-over' : 'gi-drop'}
              onClick={() => input.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={dropped}
            >
              <Glyph name="page" size={28} weight={2} />
              <span className="gi-drop-words">{t('guestImport.drop')}</span>
              <span className="gs-pill is-secondary gi-pill" aria-hidden="true">
                {t('guestImport.choose')}
              </span>
            </button>
          )}
          <input
            ref={input}
            type="file"
            hidden
            accept=".xlsx,.xls,.ods,.csv,.tsv"
            data-testid="import-file"
            onChange={picked}
          />
          {file.kind !== 'reading' && onPaste != null && (
            <button type="button" className="desk-text gi-paste-open" onClick={onPaste}>
              <Glyph name="pen" size={16} weight={2.4} />
              {t('guestImport.paste.open')}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function ColumnsStep({
  columns,
  matched,
  source,
  toFix,
  heading,
  onChoose,
  onBack,
  onNext,
}: {
  columns: readonly ImportColumn[];
  matched: number;
  source: Source;
  toFix: number | null;
  heading: HeadingRef;
  onChoose: (at: number, meaning: ImportMeaning) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const missing = columnsMissing(columns);
  const counts = columnCounts(columns);
  const sizes = {
    file: source.file,
    rows: t('guestImport.columnsRows', { count: source.sheet.rows.length }),
    columns: t('guestImport.columnsColumns', { count: columns.length }),
  };

  return (
    <section className="gi-step-body">
      <StepHead
        heading={heading}
        title={t('guestImport.columnsTitle')}
        line={
          matched === 0
            ? t('guestImport.columnsNoMatch', { ...sizes, count: columns.length })
            : t('guestImport.columnsLine', {
                ...sizes,
                count: matched,
                next: t('guestImport.columnsNext', { count: counts.toDecide }),
              })
        }
      />
      <div
        ref={box}
        className="gi-preview"
        role="region"
        aria-label={t('guestImport.columnsTitle')}
      >
        <table className="gi-table">
          <thead>
            <tr>
              <th scope="col">{t('guestImport.heading')}</th>
              <th scope="col">{t('guestImport.firsts')}</th>
              <th scope="col">{t('guestImport.meaning')}</th>
            </tr>
          </thead>
          <tbody>
            {columns.map((column, at) => {
              const mark =
                column.meaning == null ? 'needs' : column.how === 'heading' ? 'heading' : 'chose';
              const named = column.heading === '' ? t('guestImport.noHeading') : column.heading;

              return (
                <tr key={at} className={mark === 'needs' ? 'is-needs' : undefined}>
                  <th scope="row">{named}</th>
                  <td>
                    <ul className="gi-firsts">
                      {column.firsts.map((value, index) => (
                        <li key={index} className={value === '' ? 'is-empty' : undefined}>
                          {value === '' ? t('guestImport.emptyValue') : value}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td>
                    <div className="gi-means">
                      <div className="desk-box gi-select">
                        <select
                          id={`${id}-${at}`}
                          data-column={at}
                          aria-label={t('guestImport.meaningOf', { heading: named })}
                          value={column.meaning ?? ''}
                          onChange={(change) => onChoose(at, change.target.value as ImportMeaning)}
                        >
                          {column.meaning == null && (
                            <option value="">{t('guestImport.chooseMeaning')}</option>
                          )}
                          {IMPORT_MEANINGS.map((one) => (
                            <option key={one} value={one}>
                              {t(`guestImport.meanings.${one}`)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <span className={`gi-mark is-${mark}`}>
                        <Glyph
                          name={mark === 'needs' ? 'alert' : mark === 'heading' ? 'tick' : 'pen'}
                          size={14}
                          weight={2.6}
                        />
                        {t(`guestImport.marks.${mark}`)}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="desk-note">{t('guestImport.ignoredNote')}</p>
      <p className="desk-note">{t('guestImport.columnCounts', counts)}</p>
      <div className="gi-foot">
        <button type="button" className="gs-pill is-secondary gi-pill" onClick={onBack}>
          {t('guestImport.back')}
        </button>
        <button
          type="button"
          className="gs-pill is-primary gi-pill"
          onClick={() => {
            if (missing == null) onNext();
            else
              box.current
                ?.querySelector<HTMLSelectElement>(`[data-column="${firstColumnMissing(columns)}"]`)
                ?.focus();
          }}
        >
          {missing != null
            ? missing.kind === 'undecided'
              ? t('guestImport.missing.undecided', { count: missing.count })
              : t(`guestImport.missing.${missing.kind}`)
            : toFix == null || toFix === 0
              ? t('guestImport.nextNoFix')
              : t('guestImport.nextFix', { count: toFix })}
        </button>
      </div>
    </section>
  );
}

function FixStep({
  analysis,
  rows,
  pasted,
  fates,
  open,
  fine,
  kept,
  decisions,
  bulks,
  held,
  filter,
  heading,
  onFilter,
  onDecide,
  onUndo,
  onApply,
  onUndoAll,
  onBack,
  onNext,
  onChooseAnother,
}: {
  analysis: Analysis;
  rows: number;
  pasted: readonly PastedGuestRow[] | null;
  fates: ReadonlyMap<number, RowFate>;
  open: number;
  fine: number;
  kept: KeptImport | null;
  decisions: Decisions;
  bulks: Bulks;
  held: string | null;
  filter: ImportFilter;
  heading: HeadingRef;
  onFilter: (filter: ImportFilter) => void;
  onDecide: (id: string, key: string) => void;
  onUndo: (problem: ImportProblem) => void;
  onApply: (problem: ImportProblem) => void;
  onUndoAll: (problem: ImportProblem) => void;
  onBack: () => void;
  onNext: () => void;
  onChooseAnother: () => void;
}) {
  const { t } = useTranslation();
  const pasteWords = useFixWords(true);
  const pasteSentence = useSentence(true);
  const figures = numberFormat(currentLocale());
  const problems = analysis.problems;
  const shown = shownHeld(problems, decisions, filter, held);
  const likes = likeCounts(problems, decisions);
  const byRow = new Map<number, ImportProblem[]>();
  if (pasted != null) {
    for (const problem of problems)
      byRow.set(problem.row, [...(byRow.get(problem.row) ?? []), problem]);
  }
  const rowFilter = (row: number): ImportFilter => {
    if (fates.get(row) === 'open') return 'open';
    return byRow.has(row) ? 'decided' : 'all';
  };
  const shownPasted = pasted?.filter(
    (row) =>
      filter === 'all' ||
      rowFilter(row.row) === filter ||
      (filter === 'open' && held?.startsWith(`${row.row}:`) === true),
  );
  const count = (one: ImportFilter) =>
    pasted == null
      ? shownProblems(problems, decisions, one).length
      : one === 'all'
        ? pasted.length
        : pasted.filter((row) => rowFilter(row.row) === one).length;
  const needing = new Set(problems.map((one) => one.row)).size;
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' });

  return (
    <section className="gi-step-body">
      <StepHead
        heading={heading}
        title={
          open === 0
            ? t('guestImport.fixAllDecided', { count: pasted == null ? needing : rows })
            : t('guestImport.fixTitle', { count: open, rows: kept == null ? rows : needing })
        }
        line={
          kept == null
            ? t(pasted == null ? 'guestImport.fixLine' : 'guestImport.paste.fixLine', {
                count: fine,
              })
            : t(pasted == null ? 'guestImport.keptLine' : 'guestImport.paste.keptLine', {
                file: kept.file,
                from: day(kept.keptAt),
                until: day(kept.until),
              })
        }
      >
        {kept != null && (
          <button type="button" className="desk-text" onClick={onChooseAnother}>
            {t(pasted == null ? 'guestImport.chooseAnother' : 'guestImport.paste.chooseAnother')}
          </button>
        )}
      </StepHead>
      <div className="gi-filters" role="group" aria-label={t('guestImport.filtersLabel')}>
        {IMPORT_FILTERS.map((one) => (
          <button
            key={one}
            type="button"
            className="gi-filter"
            aria-pressed={one === filter}
            onClick={() => onFilter(one)}
          >
            {one === filter && <Glyph name="tick" size={14} weight={2.8} />}
            {t(`guestImport.filters.${one}`)}
            <span className="gi-filter-count">{figures.format(count(one))}</span>
          </button>
        ))}
      </div>
      {(shownPasted?.length ?? shown.length) === 0 ? (
        <p className="gi-nothing">{t('guestImport.nothingHere')}</p>
      ) : (
        <ul className="gi-rows">
          {shownPasted?.map((row) => (
            <PasteProblemRow
              key={row.row}
              row={row}
              problems={byRow.get(row.row) ?? []}
              fate={fates.get(row.row)}
              decisions={decisions}
              t={t}
              words={pasteWords}
              sentence={pasteSentence}
              figures={figures}
              offer={(problem) => likeOffer(problem, decisions, bulks, likes)}
              onDecide={onDecide}
              onUndo={onUndo}
              onApply={onApply}
              onUndoAll={onUndoAll}
            />
          )) ??
            shown.map((problem) => (
              <ProblemRow
                key={problem.id}
                problem={problem}
                done={decidedFix(problem, problems, decisions)}
                own={decisions[problem.id] != null}
                like={likeOffer(problem, decisions, bulks, likes)}
                onDecide={onDecide}
                onUndo={onUndo}
                onLike={(like) => (like.kind === 'apply' ? onApply(problem) : onUndoAll(problem))}
              />
            ))}
        </ul>
      )}
      <div className="gi-foot">
        {kept == null && (
          <button type="button" className="gs-pill is-secondary gi-pill" onClick={onBack}>
            {t('guestImport.back')}
          </button>
        )}
        <button type="button" className="gs-pill is-primary gi-pill" onClick={onNext}>
          {t('guestImport.nextCreate')}
        </button>
      </div>
    </section>
  );
}

function PasteProblemRow({
  row,
  problems,
  fate,
  decisions,
  t,
  words,
  sentence,
  figures,
  offer,
  onDecide,
  onUndo,
  onApply,
  onUndoAll,
}: {
  row: PastedGuestRow;
  problems: readonly ImportProblem[];
  fate: RowFate | undefined;
  decisions: Decisions;
  t: ReturnType<typeof useTranslation>['t'];
  words: ReturnType<typeof useFixWords>;
  sentence: ReturnType<typeof useSentence>;
  figures: Intl.NumberFormat;
  offer: (problem: ImportProblem) => LikeOffer;
  onDecide: (id: string, key: string) => void;
  onUndo: (problem: ImportProblem) => void;
  onApply: (problem: ImportProblem) => void;
  onUndoAll: (problem: ImportProblem) => void;
}) {
  const dropped = problems.find((problem) => problem.kind === 'rowDrop');
  const fine = problems.length === 0;
  const rowName = t('guestImport.row', { row: row.row });
  const fields = [
    ['name', row.name],
    ['phone', row.numbers[0] ?? null],
    ['email', row.email],
    ['companions', figures.format(row.companions)],
  ] as const;

  return (
    <li
      className={fate === 'open' || fine ? 'gi-row gi-pasted' : 'gi-row gi-pasted is-decided'}
      data-row={row.row}
      data-problem={`${row.row}:paste`}
    >
      <div className="gi-row-head">
        <span className="gi-row-no">{rowName}</span>
        <h3 className={row.name == null ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
          {row.name ?? t('guestImport.noName')}
        </h3>
      </div>
      {fine && (
        <dl className="gi-fields">
          {fields.map(([field, value]) => (
            <div className="gi-field" key={field}>
              <dt>{t(`guestImport.meanings.${field}`)}</dt>
              <dd className={value == null ? 'is-empty' : undefined}>
                {value ?? t('guestImport.paste.empty')}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {dropped == null &&
        problems.map((problem) => {
          const done = decidedFix(problem, problems, decisions);
          const like = offer(problem);
          const kind = ['noName', 'noCode', 'phoneLength', 'phoneChoices', 'twice'].includes(
            problem.kind,
          )
            ? `guestImport.paste.kinds.${problem.kind}`
            : `guestImport.kinds.${problem.kind}`;

          return (
            <div className={done == null ? 'gi-issue' : 'gi-issue is-decided'} key={problem.id}>
              <span className="gi-kind">{t(kind)}</span>
              <p className="desk-line is-ink">{sentence(problem)}</p>
              {done == null ? (
                <div className="gi-fixes">
                  {problem.fixes.map((fix) => (
                    <button
                      type="button"
                      key={fixId(fix)}
                      className="gs-pill is-secondary gi-pill"
                      onClick={() => onDecide(problem.id, fixId(fix))}
                    >
                      {words(fix, 'fix')}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="gi-done">
                  <Glyph name="tick" size={16} weight={2.6} />
                  <span>{words(done, 'done')}</span>
                  {decisions[problem.id] != null && (
                    <button type="button" className="desk-text" onClick={() => onUndo(problem)}>
                      <Glyph name="undo" size={15} weight={2.4} />
                      {t('guestImport.undo')}
                    </button>
                  )}
                  {like != null && (
                    <LikeButton
                      like={like}
                      fix={words(done, 'fix')}
                      onLike={(action) =>
                        action.kind === 'apply' ? onApply(problem) : onUndoAll(problem)
                      }
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      <p className="gi-in-file">
        <span className="gi-in-file-word">{t('guestImport.paste.asPasted')}</span>
        <span className="gi-in-file-value">{row.lines.join('\n')}</span>
      </p>
      {dropped == null ? (
        <div className="gi-fixes">
          <button
            type="button"
            className="desk-text is-red"
            aria-label={t('guestImport.paste.dropRow', { row: rowName })}
            onClick={() => onDecide(`${row.row}:rowDrop`, 'drop')}
          >
            {t('guestImport.fix.drop')}
          </button>
        </div>
      ) : (
        <div className="gi-done">
          <Glyph name="slash" size={16} weight={2.6} />
          <span>{t('guestImport.done.drop')}</span>
          <button type="button" className="desk-text" onClick={() => onUndo(dropped)}>
            <Glyph name="undo" size={15} weight={2.4} />
            {t('guestImport.undo')}
          </button>
        </div>
      )}
    </li>
  );
}

function useFixWords(pasted = false) {
  const { t } = useTranslation();
  const allergens = (value: string) =>
    value
      .split(',')
      .map((code) => t(`guestNeeds.allergen.${code}`).toLocaleLowerCase(currentLocale()))
      .join(', ');

  return (fix: ImportFix, words: 'fix' | 'done'): string => {
    const value =
      fix.key === 'allergy'
        ? allergens(String(fix.value ?? ''))
        : words === 'done'
          ? (fix.done ?? fix.value)
          : fix.value;
    if (fix.key === 'companions')
      return t(`guestImport.${words}.companions`, { count: Number(fix.value) });

    if (pasted && words === 'done' && (fix.key === 'update' || fix.key === 'addNew'))
      return t(`guestImport.paste.done.${fix.key}`);

    return t(`guestImport.${words}.${fix.key}`, { value });
  };
}

function useInFile() {
  const { t } = useTranslation();

  return (problem: ImportProblem): string => {
    const { detail } = problem;
    if (problem.kind === 'twice')
      return t('guestImport.inFileTwice', {
        value: problem.inFile,
        first: detail.first,
        row: problem.row,
      });
    if (problem.kind === 'onList' || problem.kind === 'gone')
      return [
        problem.inFile,
        detail.group == null ? '' : t('guestImport.inFileGroup', { name: detail.group }),
        detail.typed ?? '',
      ]
        .filter((one) => one !== '')
        .join(' · ');

    return problem.inFile;
  };
}

const ENGLISH_COUNTRIES_WITH_ARTICLE = new Set([
  'GB',
  'US',
  'AE',
  'NL',
  'PH',
  'BS',
  'GM',
  'DO',
  'CF',
  'KM',
  'MV',
  'MH',
  'SB',
]);

const SPANISH_COUNTRY_ARTICLES = new Map([
  ['AC', 'la'],
  ['AE', 'los'],
  ['AX', 'las'],
  ['BQ', 'el'],
  ['BS', 'las'],
  ['CC', 'las'],
  ['CD', 'la'],
  ['CF', 'la'],
  ['CK', 'las'],
  ['CX', 'la'],
  ['DO', 'la'],
  ['FK', 'las'],
  ['FO', 'las'],
  ['GB', 'el'],
  ['IM', 'la'],
  ['IN', 'la'],
  ['IO', 'el'],
  ['KM', 'las'],
  ['KY', 'las'],
  ['LB', 'el'],
  ['MH', 'las'],
  ['MP', 'las'],
  ['MV', 'las'],
  ['NF', 'la'],
  ['NL', 'los'],
  ['PH', 'las'],
  ['SB', 'las'],
  ['SC', 'las'],
  ['TC', 'las'],
  ['US', 'los'],
  ['VA', 'la'],
  ['VG', 'las'],
  ['VI', 'las'],
]);

const SPANISH_FULL_COUNTRY_ARTICLES = new Map([
  ['RAE de Hong Kong (China)', 'la'],
  ['RAE de Macao (China)', 'la'],
  ['Territorios Palestinos', 'los'],
]);

function useSentence(pasted = false) {
  const { t } = useTranslation();
  const countryInSentence = (code: string | null | undefined, kind: 'noCode' | 'phoneLength') => {
    if (code == null) return null;
    try {
      const locale = currentLocale();
      const spanishLength = locale === 'es' && kind === 'phoneLength';
      const short = pasted && !(locale === 'fr' && kind === 'noCode');
      const name = new Intl.DisplayNames([locale], {
        type: 'region',
        style: short ? 'short' : 'long',
      }).of(code);
      if (name == null) return null;
      if (spanishLength) {
        const article =
          SPANISH_FULL_COUNTRY_ARTICLES.get(name) ?? SPANISH_COUNTRY_ARTICLES.get(code);
        return article == null ? name : `${article} ${name}`;
      }
      if (locale !== 'en') return name;
      if (ENGLISH_COUNTRIES_WITH_ARTICLE.has(code)) return `the ${name}`;

      const longName = pasted ? new Intl.DisplayNames(['en'], { type: 'region' }).of(code) : name;
      return longName?.endsWith('Islands') ? `the ${name}` : name;
    } catch {
      return null;
    }
  };

  return (problem: ImportProblem): string => {
    const { detail } = problem;
    switch (problem.kind) {
      case 'longName':
        return t('guestImport.sentence.longName', { count: detail.count });
      case 'email':
        return detail.suggestion == null
          ? t('guestImport.sentence.email', { typed: detail.typed })
          : t('guestImport.sentence.emailTypo', {
              typed: detail.typed,
              suggestion: detail.suggestion,
            });
      case 'phoneInvalid':
        return t(
          detail.multipleNumbers === true
            ? 'guestImport.sentence.phoneInvalidMultiple'
            : 'guestImport.sentence.phoneInvalid',
        );
      case 'phoneChoices':
        return t('guestImport.paste.phoneChoices', { count: detail.count });
      case 'noCode':
        if (pasted)
          return t(
            problem.fixes.some((fix) => fix.key === 'addCode')
              ? 'guestImport.paste.noCode'
              : 'guestImport.paste.noCodeInvalid',
            { code: detail.code, country: countryInSentence(detail.country, problem.kind) },
          );
        return !problem.fixes.some((fix) => fix.key === 'addCode')
          ? t('guestImport.sentence.noCodeNone')
          : t('guestImport.sentence.noCode', { code: detail.code });
      case 'phoneLength': {
        const country = countryInSentence(detail.country, problem.kind);
        const long = detail.too === 'long';
        if (country == null)
          return t(
            long ? 'guestImport.sentence.phoneLongAny' : 'guestImport.sentence.phoneShortAny',
          );

        return t(long ? 'guestImport.sentence.phoneLong' : 'guestImport.sentence.phoneShort', {
          country,
        });
      }
      case 'dietary':
        return t(
          detail.ambiguous === true
            ? 'guestImport.sentence.dietaryAmbiguous'
            : 'guestImport.sentence.dietary',
          {
            typed: detail.typed,
          },
        );
      case 'group':
        return t('guestImport.sentence.group', { typed: detail.typed });
      case 'twice':
        return t(
          detail.same === 'email'
            ? 'guestImport.sentence.twiceEmail'
            : 'guestImport.sentence.twiceMobile',
          {
            row: problem.row,
            first: detail.first,
          },
        );
      case 'onList':
        return t(
          detail.same === 'email'
            ? 'guestImport.sentence.onListEmail'
            : 'guestImport.sentence.onListMobile',
          {
            name: detail.listed,
          },
        );
      case 'gone':
        return t('guestImport.sentence.gone', { name: problem.name ?? t('guestImport.noName') });
      case 'refused':
        return t(
          detail.verb === 'update'
            ? 'guestImport.sentence.refusedUpdate'
            : 'guestImport.sentence.refused',
        );
      default:
        return t(`guestImport.sentence.${problem.kind}`);
    }
  };
}

function ProblemRow({
  problem,
  done,
  own,
  like,
  onDecide,
  onUndo,
  onLike,
}: {
  problem: ImportProblem;
  done: ImportFix | null;
  own: boolean;
  like: LikeOffer;
  onDecide: (id: string, key: string) => void;
  onUndo: (problem: ImportProblem) => void;
  onLike: (like: NonNullable<LikeOffer>) => void;
}) {
  const { t } = useTranslation();
  const words = useFixWords();
  const sentence = useSentence();
  const inFile = useInFile();

  return (
    <li className={done == null ? 'gi-row' : 'gi-row is-decided'} data-problem={problem.id}>
      <div className="gi-row-head">
        <span className="gi-row-no">{t('guestImport.row', { row: problem.row })}</span>
        <h3 className={problem.name == null ? 'gi-row-name is-none' : 'gi-row-name'} tabIndex={-1}>
          {problem.name ?? t('guestImport.noName')}
        </h3>
        <span className="gi-kind">{t(`guestImport.kinds.${problem.kind}`)}</span>
      </div>
      <p className="desk-line is-ink">{sentence(problem)}</p>
      {problem.inFile !== '' && (
        <p className="gi-in-file">
          <span className="gi-in-file-word">{t('guestImport.inFile')}</span>
          <span className="gi-in-file-value">{inFile(problem)}</span>
        </p>
      )}
      {done == null ? (
        <div className="gi-fixes">
          {fixesOf(problem).map((fix) => (
            <button
              key={`${fix.key}-${String(fix.value ?? '')}`}
              type="button"
              className={fix.key === 'drop' ? 'desk-text is-red' : 'gs-pill is-secondary gi-pill'}
              onClick={() => onDecide(problem.id, fixId(fix))}
            >
              {words(fix, 'fix')}
            </button>
          ))}
        </div>
      ) : (
        <div className="gi-done">
          <Glyph name={done.outcome === 'drop' ? 'slash' : 'tick'} size={16} weight={2.6} />
          <span>{words(done, 'done')}</span>
          {own && (
            <button type="button" className="desk-text" onClick={() => onUndo(problem)}>
              <Glyph name="undo" size={15} weight={2.4} />
              {t('guestImport.undo')}
            </button>
          )}
          {like != null && <LikeButton like={like} fix={words(done, 'fix')} onLike={onLike} />}
        </div>
      )}
    </li>
  );
}

function LikeButton({
  like,
  fix,
  onLike,
}: {
  like: NonNullable<LikeOffer>;
  fix: string;
  onLike: (like: NonNullable<LikeOffer>) => void;
}) {
  const { t } = useTranslation();
  const words = t(like.kind === 'apply' ? 'guestImport.like' : 'guestImport.undoAll', {
    count: like.count,
  });

  return (
    <button
      type="button"
      className="desk-text gi-like"
      aria-label={t('guestImport.likeName', { words, fix })}
      onClick={() => onLike(like)}
    >
      <Glyph name={like.kind === 'apply' ? 'copy' : 'undo'} size={15} weight={2.4} />
      {words}
    </button>
  );
}

function CreateStep({
  analysis,
  plan,
  decisions,
  heading,
  failed,
  busy,
  pasted,
  onChange,
  onCreate,
  onNothing,
}: {
  analysis: Analysis;
  plan: ImportPlan;
  decisions: Decisions;
  heading: HeadingRef;
  failed: boolean;
  busy: boolean;
  pasted: boolean;
  onChange: (filter: ImportFilter, rows: readonly ImportProblem[]) => void;
  onCreate: (keep: boolean) => void;
  onNothing: () => void;
}) {
  const { t } = useTranslation();
  const verb = importVerbOf(plan);
  const problems = analysis.problems;
  const decidedAs = (...outcomes: string[]) =>
    problems.filter((problem) => {
      const fix = decidedFix(problem, problems, decisions);
      return fix != null && outcomes.includes(fix.outcome);
    });
  const lines = [
    {
      key: 'created',
      title: t('guestImport.summary.created', { count: plan.created }),
      line: t('guestImport.summary.createdLine'),
      rows: problems,
      filter: 'all' as const,
    },
    {
      key: 'fixed',
      title: t('guestImport.summary.fixed', { count: plan.fixed }),
      line:
        plan.updated === 0
          ? t('guestImport.summary.fixedLine')
          : t('guestImport.summary.fixedLineUpdated', { count: plan.updated }),
      rows: decidedAs('create', 'update', 'merge'),
      filter: 'decided' as const,
    },
    {
      key: 'skipped',
      title: t('guestImport.summary.skipped', { count: plan.skipped }),
      line: t('guestImport.summary.skippedLine'),
      rows: decidedAs('skip'),
      filter: 'decided' as const,
    },
    {
      key: 'dropped',
      title: t('guestImport.summary.dropped', { count: plan.dropped }),
      line: t(pasted ? 'guestImport.paste.droppedLine' : 'guestImport.summary.droppedLine'),
      rows: decidedAs('drop'),
      filter: 'decided' as const,
    },
    {
      key: 'open',
      title: t('guestImport.summary.open', { count: plan.open }),
      line:
        plan.open === 0
          ? t('guestImport.summary.openLineDone')
          : plan.created === 0
            ? t('guestImport.summary.openLineNone', { count: plan.open })
            : t('guestImport.summary.openLine', { count: plan.open }),
      rows: shownProblems(problems, decisions, 'open'),
      filter: 'open' as const,
    },
  ];

  return (
    <section className="gi-step-body">
      <StepHead
        heading={heading}
        title={t('guestImport.createTitle')}
        line={t('guestImport.createLine')}
      />
      {failed && (
        <p className="gi-failed" role="alert">
          <Glyph name="alert" size={18} weight={2.2} />
          {verb === 'update' ? t('guestImport.failedUpdate') : t('guestImport.failed')}
        </p>
      )}
      <ul className="desk-rows gi-summary">
        {lines.map((one) => (
          <li key={one.key} className={one.key === 'open' && plan.open > 0 ? 'is-open' : undefined}>
            <div className="desk-row-words">
              <span className="desk-row-title">{one.title}</span>
              <span className="desk-row-line">{one.line}</span>
            </div>
            {one.rows.length > 0 && (
              <button
                type="button"
                className="desk-text"
                aria-label={t('guestImport.changeOf', { what: one.title })}
                onClick={() => onChange(one.filter, one.rows)}
              >
                {t('guestImport.change')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {verb === 'create' && (
        <p className="gi-note">
          <Glyph name="info" size={16} weight={2.2} />
          {t('guestImport.nobodyInvited')}
        </p>
      )}
      {verb === 'nothing' ? (
        <>
          <p className="gi-nothing" role="status">
            {t(pasted ? 'guestImport.paste.nothingToAdd' : 'guestImport.nothingToAdd')}
          </p>
          <div className="gi-foot">
            <button type="button" className="gs-pill is-primary gi-pill" onClick={onNothing}>
              {t('guestImport.seeThem')}
            </button>
          </div>
        </>
      ) : (
        <CreateFoot plan={plan} verb={verb} busy={busy} onCreate={onCreate} />
      )}
    </section>
  );
}

function CreateFoot({
  plan,
  verb,
  busy,
  onCreate,
}: {
  plan: ImportPlan;
  verb: Exclude<ImportVerb, 'nothing'>;
  busy: boolean;
  onCreate: (keep: boolean) => void;
}) {
  const { t } = useTranslation();
  const count = verb === 'update' ? plan.updated : plan.created;
  const open = t('guestImport.rowsToDecide', { count: plan.open });
  const words =
    verb === 'update'
      ? plan.open > 0
        ? t('guestImport.updateOpen', { count, open })
        : t('guestImport.updateAll', { count })
      : plan.open > 0
        ? t('guestImport.createOpen', { count, open })
        : t('guestImport.createAll', { count });

  return (
    <div className="gi-foot">
      {plan.open > 0 && plan.created > 0 && (
        <button
          type="button"
          className="gs-pill is-secondary gi-pill"
          {...offButton(busy, { dim: false })}
          onClick={() => onCreate(true)}
        >
          {t('guestImport.createKeep', { count: plan.created, open: plan.open })}
        </button>
      )}
      <button
        type="button"
        className="gs-pill is-primary gi-pill"
        aria-busy={busy || undefined}
        {...offButton(busy, { dim: false })}
        onClick={() => onCreate(false)}
      >
        {busy && <span className="pending-spinner desk-turning" aria-hidden="true" />}
        {busy ? (verb === 'update' ? t('guestImport.updating') : t('guestImport.creating')) : words}
      </button>
    </div>
  );
}

function CreatedStep({
  created,
  invites,
  heading,
  guestsAt,
  onInvite,
}: {
  created: Created;
  invites: boolean;
  heading: HeadingRef;
  guestsAt: string;
  onInvite: () => void;
}) {
  const { t } = useTranslation();
  const inviting = invites && created.ids.length > 0;
  const onlyUpdated = created.ids.length === 0 && created.updated > 0;
  const leftOut = {
    skipped: t('guestImport.createdSkipped', { count: created.skipped }),
    dropped: t('guestImport.createdDropped', { count: created.dropped }),
  };

  return (
    <section className="gi-step-body">
      <div className="gi-created">
        <span className="gi-created-mark" aria-hidden="true">
          <Glyph name="tick" size={22} weight={2.8} />
        </span>
        <StepHead
          heading={heading}
          title={
            onlyUpdated
              ? t('guestImport.updatedTitle', { count: created.updated })
              : t('guestImport.createdTitle', { count: created.ids.length })
          }
          line={
            onlyUpdated
              ? t('guestImport.updatedLine', leftOut)
              : t('guestImport.createdLine', leftOut)
          }
        />
      </div>
      {created.kept > 0 && (
        <p className="gi-note">
          <Glyph name="clock" size={16} weight={2.2} />
          {t('guestImport.createdKept', { count: created.kept })}
        </p>
      )}
      <div className="gi-foot is-start">
        <Link
          to={guestsAt}
          className={inviting ? 'gs-pill is-secondary gi-pill' : 'gs-pill is-primary gi-pill'}
        >
          {t('guestImport.seeThem')}
        </Link>
        {inviting && (
          <button type="button" className="gs-pill is-primary gi-pill" onClick={onInvite}>
            {t('guestImport.inviteThem')}
          </button>
        )}
      </div>
    </section>
  );
}

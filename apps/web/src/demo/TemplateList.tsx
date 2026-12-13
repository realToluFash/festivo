import {
  type FormEvent,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { RowWords, TextAction } from '../components/SettingsParts.tsx';
import { BudgetDialog, BudgetLoading, BudgetShell, PageTitle, Rows } from './BudgetParts.tsx';
import { budgetAt, viewerOf } from './budgetSample.ts';
import { BUDGET_WORDS } from './budgetWords.ts';
import { type SampleEvent } from './events.ts';
import {
  type Answer,
  type Opened,
  type Phase,
  type RenameProblem,
  type SavedTemplate,
  type Server,
  type Told,
  answerTo,
  mayChange,
  refusalOf,
  renameCheck,
  seesLeadLine,
  startOf,
  templateLine,
  toldLine,
} from './templateList.ts';
import { TEMPLATE_LIST_WORDS as W } from './templateListWords.ts';
import { TemplateMark } from './Templates.tsx';
import { TEMPLATES_WORDS } from './templatesWords.ts';
import './templateList.css';

const SEND_MS = 900;

/** sc-2016: the organisation's templates, reached from Other events, each renamed or deleted where the caller may change it. */
export function TemplateListPage({ event, state }: { event: SampleEvent; state: string }) {
  const [params] = useSearchParams();
  const as = params.get('as');
  const viewer = viewerOf(as);
  const start = useMemo(() => startOf(state), [state]);
  const [phase, setPhase] = useState<Phase>(start.phase);
  const [templates, setTemplates] = useState(start.templates);
  const [server] = useState<Server>(start.server);
  const [opened, setOpened] = useState<Opened>(start.opened);
  const [told, setTold] = useState<Told>(start.told);
  const [lost, setLost] = useState<readonly string[]>([]);
  const [eventGone, setEventGone] = useState(false);
  const [retried, setRetried] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (retried && phase === 'list') title.current?.focus();
  }, [retried, phase]);

  const changes = (template: SavedTemplate) =>
    !eventGone && !lost.includes(template.id) && mayChange(viewer, template);
  const target = templates.find((one) => one.id === opened?.id);

  /** What a refusal after the page loaded does: the dialog closes and the page says why. */
  function refused(answer: Answer, id: string): void {
    setOpened(null);
    if (answer === 'gone') {
      setTemplates((now) => now.filter((one) => one.id !== id));
      setTold({ kind: 'gone' });
    } else if (answer === 'forbidden') {
      setLost((now) => [...now, id]);
      setTold({ kind: 'forbidden' });
    } else if (answer === 'eventGone') {
      setEventGone(true);
      setTold({ kind: 'eventGone' });
    }
  }

  return (
    <BudgetShell
      event={event}
      trail={[
        { label: BUDGET_WORDS.budget, to: budgetAt(undefined, as == null ? {} : { as }) },
        { label: W.title },
      ]}
    >
      {() => (
        <>
          <PageTitle title={W.title} titleRef={title} />
          <div className="tl-status" role="status">
            {told != null && (
              <p className="tl-told">
                <Glyph name={told.kind === 'deleted' ? 'tick' : 'info'} size={16} weight={2.3} />
                {toldLine(told)}
              </p>
            )}
          </div>
          {seesLeadLine(viewer) && !eventGone && phase === 'list' && (
            <p className="bud-info tl-lead-line">
              <Glyph name="info" size={16} weight={2.3} />
              {W.leadLine}
            </p>
          )}
          {phase === 'loading' ? (
            <BudgetLoading words={W.loading} card={false} />
          ) : phase === 'failed' ? (
            <>
              <p className="desk-line is-ink">{W.failed}</p>
              <TextAction
                label={W.tryAgain}
                onClick={() => {
                  setPhase('loading');
                  setRetried(true);
                  timer.current = window.setTimeout(() => setPhase('list'), SEND_MS);
                }}
              />
            </>
          ) : templates.length === 0 ? (
            <p className="tpl-empty">{W.empty}</p>
          ) : (
            <Rows label={W.title}>
              {templates.map((template) => (
                <li key={template.id}>
                  <TemplateRow
                    template={template}
                    changes={changes(template)}
                    onOpen={(kind) => setOpened({ kind, id: template.id })}
                  />
                </li>
              ))}
            </Rows>
          )}
          {opened?.kind === 'rename' && target != null && (
            <RenameDialog
              template={target}
              start={start.opened?.id === target.id ? start : null}
              send={(name) => answerTo(server, templates, target.id, name)}
              refusal={refusalOf(server)}
              onDismiss={() => setOpened(null)}
              onRenamed={(name) => {
                setTemplates((now) =>
                  now.map((one) => (one.id === target.id ? { ...one, name } : one)),
                );
                setOpened(null);
              }}
              onRefused={(answer) => refused(answer, target.id)}
            />
          )}
          {opened?.kind === 'delete' && target != null && (
            <DeleteDialog
              template={target}
              offline={start.opened?.id === target.id && start.failed === 'offline'}
              send={() => answerTo(server, templates, target.id)}
              refusal={refusalOf(server)}
              onDismiss={() => setOpened(null)}
              onDeleted={() => {
                setTemplates((now) => now.filter((one) => one.id !== target.id));
                setTold({ kind: 'deleted', name: target.name });
                setOpened(null);
              }}
              onRefused={(answer) => refused(answer, target.id)}
            />
          )}
        </>
      )}
    </BudgetShell>
  );
}

/** Not a button: Rename and Delete are its own 44 px text actions, named for the template; one the caller may not change has neither. */
function TemplateRow({
  template,
  changes,
  onOpen,
}: {
  template: SavedTemplate;
  changes: boolean;
  onOpen: (kind: 'rename' | 'delete') => void;
}) {
  return (
    <div className="desk-row bud-row tl-row">
      <span className="bud-lead tpl-lead">
        <TemplateMark />
      </span>
      <RowWords title={template.name} lines={[templateLine(template)]} />
      {changes && (
        <span className="tl-acts">
          <button
            type="button"
            className="desk-text tl-act"
            aria-label={W.renameNamed(template.name)}
            onClick={() => onOpen('rename')}
          >
            {W.rename}
          </button>
          <button
            type="button"
            className="desk-text tl-act"
            aria-label={W.deleteNamed(template.name)}
            onClick={() => onOpen('delete')}
          >
            {W.delete}
          </button>
        </span>
      )}
    </div>
  );
}

function FailedInset({ words }: { words: string }) {
  return (
    <div className="bud-alert" role="alert">
      <Glyph name="alert" size={16} weight={2.3} />
      <p>{words}</p>
    </div>
  );
}

type Failed = 'offline' | 'refused' | null;

/** Rename template (540): Name holds the current name; the field refuses before sending, the server's taken name is a field error, and a lost answer keeps what was typed. */
function RenameDialog({
  template,
  start,
  send,
  refusal,
  onDismiss,
  onRenamed,
  onRefused,
}: {
  template: SavedTemplate;
  start: { typed: string | null; problem: RenameProblem | null; failed: Failed } | null;
  send: (name: string) => Answer;
  refusal: string;
  onDismiss: () => void;
  onRenamed: (name: string) => void;
  onRefused: (answer: Answer) => void;
}) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [name, setName] = useState(start?.typed ?? template.name);
  const [problem, setProblem] = useState<RenameProblem | null>(start?.problem ?? null);
  const [failed, setFailed] = useState<Failed>(start?.failed ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function save(): void {
    if (busy) return;
    const checked = renameCheck(name, template.name);
    setFailed(null);
    if (checked === 'unchanged') {
      onDismiss();

      return;
    }
    if (checked != null) {
      setProblem(checked);
      field.current?.focus();

      return;
    }
    setBusy(true);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      const answer = send(name);
      if (answer === 'ok') onRenamed(name.trim());
      else if (answer === 'taken') {
        setProblem('taken');
        field.current?.focus();
      } else if (answer === 'refused') setFailed('refused');
      else onRefused(answer);
    }, SEND_MS);
  }

  function typed(next: string): void {
    setName(next);
    if (problem == null) return;
    const checked = renameCheck(next, template.name);
    if (problem === 'taken' || checked == null || checked === 'unchanged') setProblem(null);
  }

  return (
    <BudgetDialog
      title={W.renameTitle}
      verb={busy ? BUDGET_WORDS.saving : BUDGET_WORDS.save}
      locked={busy}
      first={field}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <form
        className="tpl-save"
        noValidate
        onSubmit={(sent: FormEvent) => {
          sent.preventDefault();
          save();
        }}
      >
        {failed != null && <FailedInset words={failed === 'offline' ? W.notSaved : refusal} />}
        <div className="desk-field">
          <label htmlFor={id} className="desk-label">
            {W.name}
          </label>
          <div className={problem == null ? 'desk-box' : 'desk-box is-wrong'}>
            <input
              ref={field}
              id={id}
              type="text"
              value={name}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={problem != null}
              aria-describedby={problem == null ? `${id}-line` : `${id}-error ${id}-line`}
              onChange={(change) => typed(change.target.value)}
            />
          </div>
          {problem != null && (
            <p
              id={`${id}-error`}
              className="desk-error"
              role={problem === 'taken' ? 'alert' : undefined}
            >
              <Glyph name="alert" size={15} weight={2.2} />
              {TEMPLATES_WORDS[problem]}
            </p>
          )}
        </div>
        <p id={`${id}-line`} className="tpl-save-line">
          {W.renameLine}
        </p>
      </form>
    </BudgetDialog>
  );
}

/** The dialog bar's own Cancel, which `Dialog`'s `first` cannot name from its body: the product needs a way to start there. */
function useBarCancel(inside: RefObject<HTMLElement | null>): RefObject<HTMLElement | null> {
  return useMemo(
    () => ({
      get current(): HTMLElement | null {
        return (
          inside.current
            ?.closest('[role="dialog"]')
            ?.querySelector<HTMLElement>('.desk-nav-cancel') ?? null
        );
      },
    }),
    [inside],
  );
}

/** Delete template (540): the question names it, its verb in the bar and never red; it opens on Cancel. */
function DeleteDialog({
  template,
  offline,
  send,
  refusal,
  onDismiss,
  onDeleted,
  onRefused,
}: {
  template: SavedTemplate;
  offline: boolean;
  send: () => Answer;
  refusal: string;
  onDismiss: () => void;
  onDeleted: () => void;
  onRefused: (answer: Answer) => void;
}) {
  const id = useId();
  const ask = useRef<HTMLParagraphElement>(null);
  const first = useBarCancel(ask);
  const timer = useRef<number | undefined>(undefined);
  const [failed, setFailed] = useState<Failed>(offline ? 'offline' : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** The question is the dialog's description, which `Dialog` has no way to name yet. */
  const asked = useCallback(
    (node: HTMLParagraphElement | null) => {
      ask.current = node;
      node?.closest('[role="dialog"]')?.setAttribute('aria-describedby', `${id}-ask`);
    },
    [id],
  );

  function confirm(): void {
    if (busy) return;
    setFailed(null);
    setBusy(true);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      const answer = send();
      if (answer === 'ok') onDeleted();
      else if (answer === 'refused') setFailed('refused');
      else onRefused(answer);
    }, SEND_MS);
  }

  return (
    <BudgetDialog
      title={W.deleteTitle}
      verb={busy ? W.deleting : W.deleteVerb}
      locked={busy}
      first={first}
      onDismiss={onDismiss}
      onConfirm={confirm}
    >
      <div className="tpl-save">
        {failed != null && <FailedInset words={failed === 'offline' ? W.notDeleted : refusal} />}
        <p ref={asked} id={`${id}-ask`} className="desk-line is-ink">
          {W.deleteAsk(template.name)}
        </p>
      </div>
    </BudgetDialog>
  );
}

import {
  ApiError,
  type OrganisationEvent,
  type SavedTemplate,
  type SavedTemplates,
} from '@soirely/api-client';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { focusWhenFree } from '../../../layers.ts';
import { Ask, Dialog, RowWords } from '../../../components/SettingsParts.tsx';
import { useAnsweredAgain } from '../../../tabKept.ts';
import { Loading } from './BudgetArea.tsx';
import { BudgetWithheld } from './BudgetWithheld.tsx';
import { TEMPLATE_NAME_MAX, type NameProblem } from './budgetTemplates.ts';
import { Rows } from './QuoteParts.tsx';
import { Failed, Page, TemplateMark } from './TemplatesArea.tsx';
import { type Refusal, type Told, refusalOf, renameCheck } from './templateListArea.ts';
import './templateList.css';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; read: SavedTemplates }
  | { kind: 'withheld' };

type Opened = { kind: 'rename' | 'delete'; id: string } | null;

/** Templates (sc-2016): the organisation's saved templates, from Other events, each renamed or deleted where the caller may change it. */
export function TemplateListArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const answeredAgain = useAnsweredAgain();
  const title = useRef<HTMLHeadingElement>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<Opened>(null);
  const [told, setTold] = useState<Told | null>(null);
  const [lost, setLost] = useState<readonly string[]>([]);
  const [eventGone, setEventGone] = useState(false);
  const retried = useRef(false);
  const manages = event.permissions.includes('budget.manage');

  useEffect(() => {
    let current = true;
    api.budgetTemplates(event.id).then(
      (read) => current && setLoad({ kind: 'loaded', read }),
      (error: unknown) =>
        current &&
        setLoad((was) =>
          error instanceof ApiError && error.status === 403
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

  if (!manages || load.kind === 'withheld') return <BudgetWithheld event={event} />;

  const templates = load.kind === 'loaded' ? load.read.templates : [];
  const target = templates.find((one) => one.id === opened?.id);
  const changes = (template: SavedTemplate): boolean =>
    !eventGone && !lost.includes(template.id) && template.changes;

  function listed(update: (now: SavedTemplate[]) => SavedTemplate[]): void {
    setLoad((was) =>
      was.kind === 'loaded'
        ? { kind: 'loaded', read: { ...was.read, templates: update(was.read.templates) } }
        : was,
    );
  }

  function closed(next: Told): void {
    setOpened(null);
    setTold(next);
    focusWhenFree(() => title.current);
  }

  /** A 404 is the template deleted, or the caller no longer on the event (sc-29912): the list read again says which, and the page never claims a deletion it cannot see. False when the read again had no answer, so nothing is known and the dialog stays open. */
  async function refused(refusal: Refusal, id: string): Promise<boolean> {
    if (refusal.kind === 'forbidden') {
      setLost((now) => [...now, id]);
      closed({ kind: 'forbidden' });

      return true;
    }
    let again: SavedTemplates | null = null;
    try {
      again = await api.budgetTemplates(event.id);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) return false;
      if (error.status === 404) {
        setEventGone(true);
        closed({ kind: 'eventGone' });

        return true;
      }
    }
    if (again == null) listed((now) => now.filter((one) => one.id !== id));
    else
      setLoad({
        kind: 'loaded',
        read: { ...again, templates: again.templates.filter((one) => one.id !== id) },
      });
    closed({ kind: 'gone' });

    return true;
  }

  return (
    <Page event={event} name={t('budgetTemplates.list.title')} titleRef={title}>
      <div className="tl-status" role="status">
        {told != null && (
          <p className="tl-told">
            <Glyph name={told.kind === 'deleted' ? 'tick' : 'info'} size={16} weight={2.3} />
            {told.kind === 'deleted'
              ? t('budgetTemplates.list.deleted', { name: told.name })
              : told.kind === 'gone'
                ? t('budgetTemplates.list.alreadyDeleted')
                : told.kind === 'forbidden'
                  ? t('budgetTemplates.list.noLonger')
                  : t('eventEdit.eventGone')}
          </p>
        )}
      </div>
      {load.kind === 'loading' && (
        <Loading words={t('budgetTemplates.list.loading')} card={false} />
      )}
      {load.kind === 'failed' && (
        <Failed
          words={t('budgetTemplates.list.failed')}
          onTry={() => {
            retried.current = true;
            setLoad({ kind: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {load.kind === 'loaded' && (
        <>
          {!load.read.administers && !eventGone && (
            <p className="tl-info">
              <Glyph name="info" size={16} weight={2.3} />
              {t('budgetTemplates.list.leadLine')}
            </p>
          )}
          {templates.length === 0 ? (
            <p className="tpl-empty">{t('budgetTemplates.list.empty')}</p>
          ) : (
            <Rows label={t('budgetTemplates.list.title')}>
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
        </>
      )}
      {opened?.kind === 'rename' && target != null && (
        <RenameDialog
          eventId={event.id}
          template={target}
          onDismiss={() => setOpened(null)}
          onRenamed={(name) => {
            listed((now) => now.map((one) => (one.id === target.id ? { ...one, name } : one)));
            setOpened(null);
          }}
          onRefused={(refusal) => refused(refusal, target.id)}
        />
      )}
      {opened?.kind === 'delete' && target != null && (
        <DeleteDialog
          eventId={event.id}
          template={target}
          onDismiss={() => setOpened(null)}
          onDeleted={() => {
            listed((now) => now.filter((one) => one.id !== target.id));
            closed({ kind: 'deleted', name: target.name });
          }}
          onRefused={(refusal) => refused(refusal, target.id)}
        />
      )}
    </Page>
  );
}

/** Not a button: Rename and Delete are its own text actions, named for the template; one the caller may not change has neither. */
function TemplateRow({
  template,
  changes,
  onOpen,
}: {
  template: SavedTemplate;
  changes: boolean;
  onOpen: (kind: 'rename' | 'delete') => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="desk-row bt-row tl-row">
      <span className="bt-lead tpl-lead">
        <TemplateMark />
      </span>
      <RowWords
        title={template.name}
        lines={[
          t('budgetTemplates.list.costsIn', { count: template.costs, currency: template.currency }),
        ]}
      />
      {changes && (
        <span className="tl-acts">
          <button
            type="button"
            className="desk-text tl-act"
            aria-label={t('budgetTemplates.list.renameNamed', { name: template.name })}
            onClick={() => onOpen('rename')}
          >
            {t('budgetTemplates.list.rename')}
          </button>
          <button
            type="button"
            className="desk-text tl-act"
            aria-label={t('budgetTemplates.list.deleteNamed', { name: template.name })}
            onClick={() => onOpen('delete')}
          >
            {t('budgetTemplates.list.delete')}
          </button>
        </span>
      )}
    </div>
  );
}

/** Rename template: Name holds the current name; the field refuses before sending, a taken name is the server's field error, and a lost answer keeps what was typed. */
function RenameDialog({
  eventId,
  template,
  onDismiss,
  onRenamed,
  onRefused,
}: {
  eventId: string;
  template: SavedTemplate;
  onDismiss: () => void;
  onRenamed: (name: string) => void;
  onRefused: (refusal: Refusal) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(template.name);
  const [problem, setProblem] = useState<NameProblem | 'taken' | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(): Promise<void> {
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
    const typed = name.trim();
    setBusy(true);
    try {
      await api.renameBudgetTemplate(eventId, template.id, typed);
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal.kind !== 'gone' && refusal.kind !== 'forbidden') setBusy(false);
      if (refusal.kind === 'taken') {
        setTaken(refusal.words);
        setProblem('taken');
        field.current?.focus();
      } else if (refusal.kind === 'offline') setFailed(t('budgetTemplates.save.failed'));
      else if (refusal.kind === 'refused') setFailed(refusal.words);
      else if (!(await onRefused(refusal))) {
        setBusy(false);
        setFailed(t('budgetTemplates.save.failed'));
      }

      return;
    }
    onRenamed(typed);
  }

  function typed(next: string): void {
    setName(next);
    if (problem == null) return;
    const checked = renameCheck(next, template.name);
    if (problem === 'taken' || checked == null || checked === 'unchanged') setProblem(null);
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
      title={t('budgetTemplates.list.renameTitle')}
      verb={busy ? t('budgetTemplates.save.saving') : t('budgetTemplates.save.save')}
      locked={busy}
      first={field}
      onDismiss={onDismiss}
      onConfirm={() => void save()}
    >
      <form
        className="tpl-save"
        noValidate
        onSubmit={(sent: FormEvent) => {
          sent.preventDefault();
          void save();
        }}
      >
        {failed != null && (
          <div className="bt-alert" role="alert">
            <Glyph name="alert" size={16} weight={2.3} />
            <p>{failed}</p>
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
          {t('budgetTemplates.list.renameLine')}
        </p>
      </form>
    </Dialog>
  );
}

/** Delete template: the web's one confirm, never red, opening on Cancel. */
function DeleteDialog({
  eventId,
  template,
  onDismiss,
  onDeleted,
  onRefused,
}: {
  eventId: string;
  template: SavedTemplate;
  onDismiss: () => void;
  onDeleted: () => void;
  onRefused: (refusal: Refusal) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm(): Promise<void> {
    if (busy) return;
    setFailed(null);
    setBusy(true);
    try {
      await api.deleteBudgetTemplate(eventId, template.id);
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal.kind !== 'gone' && refusal.kind !== 'forbidden') setBusy(false);
      if (refusal.kind === 'offline') setFailed(t('budgetTemplates.list.notDeleted'));
      else if (refusal.kind === 'refused' || refusal.kind === 'taken') setFailed(refusal.words);
      else if (!(await onRefused(refusal))) {
        setBusy(false);
        setFailed(t('budgetTemplates.list.notDeleted'));
      }

      return;
    }
    onDeleted();
  }

  return (
    <Ask
      title={t('budgetTemplates.list.deleteTitle')}
      line={t('budgetTemplates.list.deleteAsk', { name: template.name })}
      keep={t('budget.cancel')}
      go={t('budgetTemplates.list.deleteVerb')}
      red={false}
      busy={busy ? t('budgetTemplates.list.deleting') : undefined}
      failed={failed ?? undefined}
      keepFirst
      onKeep={onDismiss}
      onGo={() => void confirm()}
    />
  );
}

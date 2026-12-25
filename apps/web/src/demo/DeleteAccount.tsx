import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { ActionPair } from '../components/ActionPair.tsx';
import { Bones } from '../components/GeneralParts.tsx';
import {
  BackRow,
  Dialog,
  Field,
  Head,
  Note,
  RowWords,
  Tag,
  TextAction,
  TitleRow,
} from '../components/SettingsParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { focusWhenFree } from '../layers.ts';
import { offButton } from '../offButton.ts';
import { Providers } from './BoardPage.tsx';
import {
  APPLE_STEPS,
  type Act,
  KEPT_AT,
  type Owned,
  PRIVACY_CONTACT,
  type View,
  W,
  autoFill,
  countsOf,
  firstField,
  goesWith,
  missedLine,
  press,
  receiptOf,
  sorted,
  viewOf,
} from './deleteAccount.ts';
import { DeleteDialog, TransferDialog } from './GeneralDialogs.tsx';
import { CANDIDATES } from './general.ts';
import type { Deletion } from './useDeletion.ts';
import './deleteAccount.css';

const RETRY_MS = 700;

/** After a press the wrong field takes the focus; on a new step, its first field. */
function useFieldFocus(deletion: Deletion): RefObject<HTMLInputElement | null> {
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (deletion.turn > 0) field.current?.focus();
  }, [deletion.turn]);

  return field;
}

export function StepNotice({ view }: { view: View }) {
  const { notice } = view;
  if (notice == null) return null;

  return (
    <div className="notice notice-attention" role={notice.alert ? 'alert' : 'status'}>
      <span className="mark mark-attention" aria-hidden="true">
        !
      </span>
      <div className="notice-body">
        <p className="del-strong">{notice.title}</p>
        {notice.body != null && <p>{notice.body}</p>}
      </div>
    </div>
  );
}

export function StepFacts({ view }: { view: View }) {
  return view.facts.length === 0 ? null : (
    <ul className="del-facts">
      {view.facts.map((fact) => (
        <li key={fact}>{fact}</li>
      ))}
    </ul>
  );
}

export function StepLink({ view }: { view: View }) {
  const { link } = view;
  if (link == null) return null;

  return (
    <p className="del-link-line">
      {link.before}{' '}
      {link.to === 'privacy' ? (
        <Link className="del-link" to={`/demo${KEPT_AT}`}>
          {link.label}
        </Link>
      ) : (
        <a className="del-link" href={APPLE_STEPS} target="_blank" rel="noreferrer">
          {link.label}
        </a>
      )}
      .
    </p>
  );
}

export function StepHelp({ view }: { view: View }) {
  const [before, after] = (view.help ?? '').split(PRIVACY_CONTACT);

  return (
    <div role="status" className="del-help">
      {view.help != null && (
        <p>
          {before}
          <a className="del-link" href={`mailto:${PRIVACY_CONTACT}`}>
            {PRIVACY_CONTACT}
          </a>
          {after}
        </p>
      )}
    </div>
  );
}

/** Your account's last section: a quiet way in, never red. */
export function DeleteSection({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="desk-block" id="delete-account">
      <Head title={W.section} />
      <div className="desk-red">
        <TextAction label={W.wayIn} onClick={onOpen} />
        <p className="desk-note">{W.wayInLine}</p>
      </div>
    </section>
  );
}

/** Every step but the organisations, as the dialogs Your account already uses. */
export function DeleteDialogs({ deletion }: { deletion: Deletion }) {
  const navigate = useNavigate();
  const { flow, act } = deletion;
  const at = flow?.step.at;

  useEffect(() => {
    if (at === 'receipt' && flow != null)
      void navigate(`/demo/delete-account?state=${receiptOf(flow.who)}`, { replace: true });
  }, [at, flow, navigate]);

  if (flow == null || at === 'orgs' || at === 'receipt') return null;

  return at === 'confirm' ? (
    <ConfirmDialog view={viewOf(flow)} act={act} />
  ) : (
    <StepDialog key={at} deletion={deletion} view={viewOf(flow)} />
  );
}

function StepDialog({ deletion, view }: { deletion: Deletion; view: View }) {
  const { act, typed, type } = deletion;
  const field = useFieldFocus(deletion);

  return (
    <Dialog
      title={view.title}
      verb={view.verb?.label ?? null}
      dismiss={W.cancel}
      first={view.fields.length > 0 ? field : undefined}
      onDismiss={() => act('keep')}
      onConfirm={() => act('continue')}
    >
      <StepNotice view={view} />
      {view.lines.map((line) => (
        <Note key={line}>{line}</Note>
      ))}
      <StepLink view={view} />
      {view.fields.length > 0 && (
        <div className="desk-fields">
          {view.fields.map((each, index) => (
            <Field
              key={each.key}
              label={each.label}
              value={typed[each.key] ?? ''}
              secret={each.secret}
              error={each.error}
              autoComplete={autoFill(each.key)}
              {...(each.help == null ? {} : { help: each.help })}
              {...(index === firstField(view) ? { inputRef: field } : {})}
              onChange={(value) => type(each.key, value)}
            />
          ))}
        </div>
      )}
      {view.provider != null && (
        <Providers
          only={[view.provider]}
          apple="black"
          busy={false}
          onChoose={() => act('continue')}
        />
      )}
      {view.quiet.length > 0 && (
        <div className="account-acts">
          {view.quiet.map((each) => (
            <TextAction key={each.act} label={each.label} onClick={() => act(each.act)} />
          ))}
        </div>
      )}
      <StepHelp view={view} />
    </Dialog>
  );
}

/** The last question, its two answers under what they do: the way back first, the other outlined and never red. */
function ConfirmDialog({ view, act }: { view: View; act: (which: Act) => void }) {
  const keep = useRef<HTMLButtonElement>(null);

  return (
    <Dialog
      title={view.title}
      verb={null}
      cancel={false}
      first={keep}
      onDismiss={() => act('keep')}
      onConfirm={() => act('continue')}
    >
      <StepNotice view={view} />
      <StepFacts view={view} />
      {view.lines.map((line) => (
        <Note key={line}>{line}</Note>
      ))}
      <StepLink view={view} />
      <Answers view={view} act={act} keepRef={keep} />
    </Dialog>
  );
}

export function Answers({
  view,
  act,
  keepRef,
}: {
  view: View;
  act: (which: Act) => void;
  keepRef?: RefObject<HTMLButtonElement | null>;
}) {
  const busy = view.verb?.busy === true;

  return (
    <ActionPair
      className="del-answers"
      dismiss={
        <button
          ref={keepRef}
          type="button"
          className="button button-primary"
          {...offButton(busy, { dim: true })}
          onClick={() => act('keep')}
        >
          {W.keep}
        </button>
      }
      confirm={
        <button
          type="button"
          className="button"
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={() => act('continue')}
        >
          {busy && <span className="pending-spinner desk-turning" aria-hidden="true" />}
          {view.verb?.label}
        </button>
      }
    />
  );
}

/** The organisations they are the only owner of, in Your account's place, each opening sc-68's own steps. */
export function DeleteOrgs({ deletion, onBack }: { deletion: Deletion; onBack: () => void }) {
  const { flow } = deletion;
  if (flow?.step.at !== 'orgs') return null;

  return (
    <div className="desk-page">
      <div className="desk-column">
        <BackRow to="Your account" onBack={onBack} />
        <TitleRow title={viewOf(flow).title} underBack />
        <Organisations deletion={deletion} onCancel={onBack} />
      </div>
    </div>
  );
}

/** What both the page in Settings and the signed-out page put under their own title. */
export function Organisations({
  deletion,
  onCancel,
}: {
  deletion: Deletion;
  onCancel: () => void;
}) {
  const { flow, setFlow, act, turn } = deletion;
  const [open, setOpen] = useState<{ org: Owned; which: 'transfer' | 'delete' } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const rows = useRef<HTMLUListElement>(null);
  const loading = retrying && flow?.step.at === 'orgs' && flow.step.load === 'loading';

  useEffect(() => {
    if (!loading) return undefined;
    const timer = window.setTimeout(
      () => setFlow((now) => (now == null ? now : press(now, 'retry'))),
      RETRY_MS,
    );

    return () => window.clearTimeout(timer);
  }, [loading, setFlow]);

  if (flow?.step.at !== 'orgs') return null;

  const { step } = flow;
  const view = viewOf(flow);
  const settle = (how: 'Transferred' | 'Deleted') => {
    if (open != null) {
      const { id } = open.org;
      setFlow(sorted(flow, id, how));
      focusWhenFree(() => rows.current?.querySelector<HTMLElement>(`[data-org="${id}"]`) ?? null);
    }
    setOpen(null);
  };

  return (
    <>
      {step.load === 'loading' && <Bones count={2} label={W.loading} />}
      {step.load === 'failed' && (
        <div className="desk-failed" role="alert">
          <p className="desk-line">{W.loadFailed}</p>
          <TextAction
            label={W.tryAgain}
            onClick={() => {
              setRetrying(true);
              setFlow({ ...flow, step: { ...step, load: 'loading' } });
            }}
          />
        </div>
      )}
      {step.load === 'ready' && (
        <>
          <StepNotice view={view} />
          {view.lines.map((line) => (
            <Note key={line}>{line}</Note>
          ))}
          <ul ref={rows} className="desk-rows del-orgs">
            {flow.owned.map((org) => (
              <OrgRow
                key={org.id}
                org={org}
                missed={step.missed === org.id ? turn : null}
                onTransfer={() => setOpen({ org, which: 'transfer' })}
                onDelete={() => setOpen({ org, which: 'delete' })}
              />
            ))}
          </ul>
          <div className="del-foot">
            <button type="button" className="button" onClick={onCancel}>
              {W.cancel}
            </button>
            <button type="button" className="button button-primary" onClick={() => act('continue')}>
              {view.verb?.label}
            </button>
          </div>
        </>
      )}
      {open?.which === 'transfer' && (
        <TransferDialog
          picked={false}
          candidates={CANDIDATES}
          onClose={() => setOpen(null)}
          onDone={() => settle('Transferred')}
        />
      )}
      {open?.which === 'delete' && (
        <DeleteDialog
          locale="en-GB"
          mistyped={false}
          counted
          onlyOwner
          organisation={open.org.name}
          counts={goesWith(open.org)}
          onClose={() => setOpen(null)}
          onDeleted={() => settle('Deleted')}
        />
      )}
    </>
  );
}

function OrgRow({
  org,
  missed,
  onTransfer,
  onDelete,
}: {
  org: Owned;
  /** The press that found it still to do, so the focus goes to it again on each. */
  missed: number | null;
  onTransfer: () => void;
  onDelete: () => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  const id = useId();

  useEffect(() => {
    if (missed != null && missed > 0) row.current?.focus();
  }, [missed]);

  return (
    <li
      ref={row}
      className="del-org"
      data-org={org.id}
      tabIndex={-1}
      aria-describedby={missed == null ? undefined : id}
    >
      <RowWords
        title={org.name}
        tag={org.done != null && <Tag kind="yes" word={org.done} />}
        lines={org.done === 'Deleted' ? [] : [countsOf(org).join(' · ')]}
      />
      {missed != null && (
        <p id={id} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {missedLine(org.name)}
        </p>
      )}
      {org.done == null && !org.heir && <p className="desk-note">{W.noHeir}</p>}
      {org.done == null && (
        <div className="account-acts">
          {org.heir && <TextAction label={W.transfer} onClick={onTransfer} />}
          <TextAction label={W.deleteOrg} onClick={onDelete} />
        </div>
      )}
    </li>
  );
}

import {
  type DeletionField,
  type DeletionView,
  type OrganisationMember,
  type OwnedOrganisation,
  type Provider,
  deletionView,
} from '@soirely/api-client';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { APPLE_STEPS, deletionWords } from '../accountDeletion.ts';
import { api, apiAs } from '../api.ts';
import { config } from '../config.ts';
import { currentLocale } from '../i18n/index.ts';
import { focusWhenFree } from '../layers.ts';
import { offButton } from '../offButton.ts';
import { canUsePasskeys } from '../passkey.ts';
import { PROVIDER_NAMES } from '../providerSignIn.ts';
import { DeleteDialog, TransferDialog } from '../routes/app/settings/GeneralDeskOwnership.tsx';
import type { Deletion } from '../useDeletion.ts';
import { ActionPair } from './ActionPair.tsx';
import { Bones } from './GeneralParts.tsx';
import { Glyph } from './Glyph.tsx';
import { AppleMark, GoogleMark } from './ProviderSignIn.tsx';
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
} from './SettingsParts.tsx';
import './deleteAccount.css';

export function fieldError(
  error: DeletionField['error'],
  t: ReturnType<typeof useTranslation>['t'],
): string | null {
  if (error == null) return null;

  return 'said' in error ? error.said : deletionWords(error, t);
}

/** Where a press lands: the field that was refused, else the step's first. */
export function firstField(view: DeletionView): number {
  return Math.max(
    0,
    view.fields.findIndex((field) => field.error != null),
  );
}

export const AUTO_FILL: Record<DeletionField['key'], string> = {
  password: 'current-password',
  code: 'one-time-code',
  newPassword: 'new-password',
};

export function StepNotice({ view }: { view: DeletionView }) {
  const { t } = useTranslation();
  if (view.notice == null) return null;

  return (
    <Attention title={deletionWords(view.notice.title, t)}>
      {view.notice.body != null && <p>{deletionWords(view.notice.body, t)}</p>}
    </Attention>
  );
}

export function Attention({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="notice notice-attention" role="alert">
      <span className="mark mark-attention" aria-hidden="true">
        !
      </span>
      <div className="notice-body">
        <p className="del-strong">{title}</p>
        {children}
      </div>
    </div>
  );
}

export function StepFacts({ view }: { view: DeletionView }) {
  const { t } = useTranslation();

  return view.facts.length === 0 ? null : (
    <ul className="del-facts">
      {view.facts.map((fact) => (
        <li key={fact.key}>{deletionWords(fact, t)}</li>
      ))}
    </ul>
  );
}

const LINK_KEYS = {
  privacy: 'deleteAccount.links.privacy',
  apple: 'deleteAccount.links.apple',
  appleRemove: 'deleteAccount.links.appleRemove',
} as const;

/** Opened in a new tab, so the step stays. */
export function StepLink({ view }: { view: DeletionView }) {
  if (view.link == null) return null;

  return (
    <p className="del-link-line">
      <Trans
        i18nKey={LINK_KEYS[view.link]}
        components={{ go: <Out href={view.link === 'privacy' ? keptAt() : APPLE_STEPS} /> }}
      />
    </p>
  );
}

export function keptAt(): string {
  return `/privacy?lang=${currentLocale()}#how-long-we-keep-it`;
}

export function Out({ href, children }: { href: string; children?: ReactNode }) {
  const { t } = useTranslation();

  return (
    <a className="del-link" href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="visually-hidden"> {t('termsAtFounding.newTab')}</span>
    </a>
  );
}

export function StepHelp({ view }: { view: DeletionView }) {
  const address = config().privacyAddress;

  return (
    <div role="status" className="del-help">
      {view.help && (
        <p>
          <Trans
            i18nKey="deleteAccount.write"
            values={{ address }}
            components={{ go: <Mail address={address} /> }}
          />
        </p>
      )}
    </div>
  );
}

export function Mail({ address, children }: { address: string; children?: ReactNode }) {
  return (
    <a className="del-link" href={`mailto:${address}`}>
      {children ?? address}
    </a>
  );
}

export function StepProviders({
  only,
  busy,
  onChoose,
}: {
  only: readonly Provider[];
  busy: boolean;
  onChoose: (provider: Provider) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="del-providers">
      {only.map((provider) => (
        <button
          key={provider}
          type="button"
          className={
            provider === 'google'
              ? 'button button-google'
              : only.length > 1
                ? 'button button-apple button-apple-light'
                : 'button button-apple'
          }
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={() => onChoose(provider)}
        >
          {provider === 'google' ? <GoogleMark /> : <AppleMark onLight={only.length > 1} />}
          <span>{t('waysCard.continueWith', { provider: PROVIDER_NAMES[provider] })}</span>
        </button>
      ))}
    </div>
  );
}

/** Your account's last section: a quiet way in, never red. */
export function DeleteSection({ checking, onOpen }: { checking: boolean; onOpen: () => void }) {
  const { t } = useTranslation();

  return (
    <section className="desk-block" id="delete-account">
      <Head title={t('deleteAccount.section')} />
      <div className="desk-red">
        <TextAction label={t('deleteAccount.wayIn')} checking={checking} onClick={onOpen} />
        <p className="desk-note">{t('deleteAccount.wayInLine')}</p>
      </div>
    </section>
  );
}

/** Every step but the organisations, as the dialogs Your account already uses. */
export function DeleteDialogs({ deletion }: { deletion: Deletion }) {
  const { state } = deletion;
  const { at } = state.step;
  if (at === 'orgs' || at === 'receipt') return null;
  const view = deletionView(state, canUsePasskeys());

  return at === 'confirm' ? (
    <ConfirmDialog view={view} deletion={deletion} />
  ) : (
    <StepDialog key={at} view={view} deletion={deletion} />
  );
}

function StepDialog({ deletion, view }: { deletion: Deletion; view: DeletionView }) {
  const { t } = useTranslation();
  const { act, typed, type, keep, state } = deletion;
  const field = useRef<HTMLInputElement>(null);
  const verb = view.verb == null ? null : deletionWords(view.verb, t);

  useEffect(() => {
    if (state.turn > 0) field.current?.focus();
  }, [state.turn]);

  return (
    <Dialog
      title={deletionWords(view.title, t)}
      verb={verb}
      on={!state.busy}
      busy={state.busy && verb != null ? verb : undefined}
      dismiss={t('deleteAccount.cancel')}
      first={view.fields.length > 0 ? field : undefined}
      onDismiss={keep}
      onConfirm={() => act('continue')}
    >
      <StepNotice view={view} />
      {view.lines.map((line) => (
        <Note key={line.key}>{deletionWords(line, t)}</Note>
      ))}
      <StepLink view={view} />
      {view.fields.length > 0 && (
        <div className="desk-fields">
          {view.fields.map((each, index) => (
            <Field
              key={each.key}
              label={deletionWords(each.label, t)}
              value={typed[each.key] ?? ''}
              secret={each.secret}
              error={fieldError(each.error, t)}
              autoComplete={AUTO_FILL[each.key]}
              {...(each.figures ? { inputMode: 'numeric' as const } : {})}
              {...(each.help == null ? {} : { help: deletionWords(each.help, t) })}
              {...(index === firstField(view) ? { inputRef: field } : {})}
              onChange={(value) => type(each.key, value)}
            />
          ))}
        </div>
      )}
      {view.providers.length > 0 && (
        <StepProviders only={view.providers} busy={state.busy} onChoose={act} />
      )}
      {view.quiet.length > 0 && (
        <div className="account-acts">
          {view.quiet.map((each) => (
            <TextAction
              key={each.act}
              label={deletionWords(each.label, t)}
              off={each.off}
              onClick={() => act(each.act)}
            />
          ))}
        </div>
      )}
      <StepHelp view={view} />
    </Dialog>
  );
}

/** The last question, its two answers under what they do: the way back first, the other outlined and never red. */
function ConfirmDialog({ view, deletion }: { view: DeletionView; deletion: Deletion }) {
  const { t } = useTranslation();
  const keepRef = useRef<HTMLButtonElement>(null);
  const { state, keep, act } = deletion;

  return (
    <Dialog
      title={deletionWords(view.title, t)}
      verb={null}
      cancel={false}
      locked={state.busy}
      first={keepRef}
      onDismiss={() => !state.busy && keep()}
      onConfirm={() => act('continue')}
    >
      <StepNotice view={view} />
      <StepFacts view={view} />
      {view.lines.map((line) => (
        <Note key={line.key}>{deletionWords(line, t)}</Note>
      ))}
      <StepLink view={view} />
      <Answers view={view} deletion={deletion} keepRef={keepRef} />
    </Dialog>
  );
}

export function Answers({
  view,
  deletion,
  keepRef,
}: {
  view: DeletionView;
  deletion: Deletion;
  keepRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation();
  const { busy } = deletion.state;

  return (
    <ActionPair
      className="del-answers"
      dismiss={
        <button
          ref={keepRef}
          type="button"
          className="button button-primary"
          {...offButton(busy, { dim: true })}
          onClick={deletion.keep}
        >
          {t('deleteAccount.keep')}
        </button>
      }
      confirm={
        <button
          type="button"
          className="button"
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={() => deletion.act('continue')}
        >
          {busy && <span className="pending-spinner desk-turning" aria-hidden="true" />}
          {view.verb != null && deletionWords(view.verb, t)}
        </button>
      }
    />
  );
}

/** The organisations they are the only owner of, in Your account's place. */
export function DeleteOrgs({ deletion }: { deletion: Deletion }) {
  const { t } = useTranslation();
  const view = deletionView(deletion.state, canUsePasskeys());
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => title.current?.focus(), []);

  return (
    <div className="desk-column">
      <BackRow to={t('account.title')} onBack={deletion.keep} />
      <TitleRow title={deletionWords(view.title, t)} titleRef={title} underBack />
      <Organisations deletion={deletion} />
    </div>
  );
}

type Opened =
  | { org: OwnedOrganisation; which: 'transfer'; candidates: OrganisationMember[] }
  | { org: OwnedOrganisation; which: 'delete' };

/** What both the page in Settings and the signed-out page put under their own title. */
export function Organisations({ deletion }: { deletion: Deletion }) {
  const { t } = useTranslation();
  const { flow, state, act, keep } = deletion;
  const [open, setOpen] = useState<Opened | null>(null);
  const [reading, setReading] = useState<{ id: string; failed: boolean } | null>(null);
  const rows = useRef<HTMLUListElement>(null);
  const token = state.session?.token ?? null;
  const [by, setBy] = useState(() => ({ token, api: token == null ? api : apiAs(token) }));
  if (by.token !== token) setBy({ token, api: token == null ? api : apiAs(token) });

  if (state.step.at !== 'orgs') return null;
  const { step } = state;
  const view = deletionView(state, canUsePasskeys());

  function settle(how: 'transferred' | 'deleted'): void {
    if (open != null) {
      const { id } = open.org;
      flow.settled(id, how);
      focusWhenFree(() => rows.current?.querySelector<HTMLElement>(`[data-org="${id}"]`) ?? null);
    }
    setOpen(null);
  }

  async function transfer(org: OwnedOrganisation): Promise<void> {
    if (reading != null && !reading.failed) return;
    setReading({ id: org.id, failed: false });
    try {
      const active = await by.api.everyMember(org.id, 'active');
      setReading(null);
      setOpen({ org, which: 'transfer', candidates: active.filter((one) => !one.self) });
    } catch {
      setReading({ id: org.id, failed: true });
    }
  }

  return (
    <>
      {step.load === 'loading' && <Bones count={2} label={t('deleteAccount.loading')} />}
      {step.load === 'failed' && (
        <div className="desk-failed" role="alert">
          <p className="desk-line">{t('deleteAccount.loadFailed')}</p>
          <TextAction label={t('deleteAccount.tryAgain')} onClick={() => act('retry')} />
        </div>
      )}
      {step.load === 'ready' && (
        <>
          <StepNotice view={view} />
          {view.lines.map((line) => (
            <Note key={line.key}>{deletionWords(line, t)}</Note>
          ))}
          <ul ref={rows} className="desk-rows del-orgs">
            {state.owned.map((org) => (
              <OrgRow
                key={org.id}
                org={org}
                missed={step.missed === org.id ? state.turn : null}
                reading={reading?.id === org.id ? reading : null}
                onTransfer={() => void transfer(org)}
                onDelete={() => setOpen({ org, which: 'delete' })}
              />
            ))}
          </ul>
          <div className="del-foot">
            <button type="button" className="button" onClick={keep}>
              {t('deleteAccount.cancel')}
            </button>
            <button
              type="button"
              className="button button-primary"
              aria-busy={state.busy || undefined}
              {...offButton(state.busy, { dim: false })}
              onClick={() => act('continue')}
            >
              {t('deleteAccount.continue')}
            </button>
          </div>
        </>
      )}
      {open?.which === 'transfer' && (
        <TransferDialog
          organisation={open.org}
          via={null}
          candidates={open.candidates}
          standing={{
            api: by.api,
            proof: flow.proof(),
            onExpired: () => {
              setOpen(null);
              flow.expired();
            },
          }}
          onClose={() => setOpen(null)}
          onDone={() => settle('transferred')}
        />
      )}
      {open?.which === 'delete' && (
        <DeleteDialog
          organisation={open.org}
          onlyOwner
          standing={{ api: by.api, onDeleted: () => settle('deleted') }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function countsOf(org: OwnedOrganisation, t: ReturnType<typeof useTranslation>['t']): string {
  return [
    t('ownership.events', { count: org.events }),
    t('ownership.guests', { count: org.guests }),
    t('ownership.members', { count: org.members }),
  ].join(' · ');
}

function OrgRow({
  org,
  missed,
  reading,
  onTransfer,
  onDelete,
}: {
  org: OwnedOrganisation;
  /** The press that found it still to do, so the focus goes to it again on each. */
  missed: number | null;
  reading: { failed: boolean } | null;
  onTransfer: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const row = useRef<HTMLLIElement>(null);
  const id = useId();
  const organisation = org.name;

  useEffect(() => {
    if (missed != null) row.current?.focus();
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
        title={organisation}
        tag={
          org.done != null && (
            <Tag
              kind="yes"
              word={t(
                org.done === 'transferred' ? 'deleteAccount.transferred' : 'deleteAccount.deleted',
              )}
            />
          )
        }
        lines={org.done === 'deleted' ? [] : [countsOf(org, t)]}
      />
      {missed != null && org.done == null && (
        <p id={id} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('deleteAccount.missed', { organisation })}
        </p>
      )}
      {org.done == null && !org.canTransfer && (
        <p className="desk-note">{t('deleteAccount.noHeir')}</p>
      )}
      {org.done == null && (
        <div className="account-acts">
          {org.canTransfer && (
            <TextAction
              label={t('deleteAccount.transfer')}
              heard={t('deleteAccount.transferNamed', { organisation })}
              checking={reading?.failed === false}
              onClick={onTransfer}
            />
          )}
          <TextAction
            label={t('deleteAccount.deleteOrganisation')}
            heard={t('deleteAccount.deleteNamed', { organisation })}
            onClick={onDelete}
          />
        </div>
      )}
      {reading?.failed === true && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('membersScreen.actionFailed')}
        </p>
      )}
    </li>
  );
}

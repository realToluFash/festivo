import {
  type AccountDeletionReceipt,
  type DeletionFlow,
  type DeletionState,
  type DeletionStep,
  type DeletionTrip,
  type Provider,
  deletionStart,
  deletionView,
} from '@soirely/api-client';
import { callingCode, countryChoices, maskedPhone, phoneLengthProblem } from '@soirely/domain';
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';

import {
  accountDeletion,
  deletionReturn,
  deletionWords,
  heldDeletion,
  resumed,
} from '../../accountDeletion.ts';
import { AuthPage } from '../../components/AuthPage.tsx';
import {
  AUTO_FILL,
  Answers,
  Attention,
  Mail,
  Organisations,
  StepFacts,
  StepHelp,
  StepLink,
  StepNotice,
  StepProviders,
  fieldError,
  firstField,
  keptAt,
} from '../../components/DeleteAccount.tsx';
import { FieldError } from '../../components/FieldError.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { ColumnBack, SignedInAs } from '../../components/Onboarding.tsx';
import { OrLine } from '../../components/OrLine.tsx';
import { PasswordField } from '../../components/PasswordField.tsx';
import { Pending } from '../../components/Pending.tsx';
import { config } from '../../config.ts';
import { emailMessage } from '../../formChecks.ts';
import { currentLocale } from '../../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../../layers.ts';
import { offButton } from '../../offButton.ts';
import { canUsePasskeys } from '../../passkey.ts';
import { codeChoice } from '../../phoneProblem.ts';
import { forgetSession, restoreSession, useSessionState } from '../../session.ts';
import { useSignOut } from '../../signOut.ts';
import { singleSignOnAt } from '../../ssoSignIn.ts';
import { tokens } from '../../tokens.ts';
import { TO_DELETION } from '../../useAccountDeletion.ts';
import { type Deletion, useDeletion } from '../../useDeletion.ts';
import '../../components/SettingsParts.css';
import '../../components/AccountParts.css';
import '../../components/GeneralParts.css';
import './redeem.css';

interface Arrival {
  /** The receipt of an account deleted from Your account, whose page went with the session. */
  receipt?: AccountDeletionReceipt;
  /** A sign-in elsewhere found the account already being deleted; the day it is gone by. */
  goneBy?: string | null;
  /** The night they came from, where Keep my account goes back to. */
  from?: string;
}

const quietly = () => undefined;

type Mode = 'open' | 'here';

/** /delete-account (sc-206806): signed out, with any account; signed in, for somebody in no organisation, who has no Your account to do it from. */
export function DeleteAccountPage() {
  const session = useSessionState();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const arrival = (useLocation().state ?? {}) as Arrival;
  const [place] = useState(() => deletionReturn(params));
  const [held] = useState(() => (place === 'page' ? heldDeletion() : null));
  const [mode, setMode] = useState<Mode | null>(held == null ? null : 'open');
  const [round, setRound] = useState(0);
  const { receipt, goneBy } = arrival;
  const waiting = session.status === 'unknown' || session.status === 'checking';

  useEffect(() => {
    if (receipt == null && goneBy === undefined) void restoreSession();
  }, [receipt, goneBy]);

  if (receipt != null) return <Accepted receipt={receipt} />;
  if (goneBy !== undefined)
    return (
      <AuthPage bare end={null}>
        <Ended state={{ ...deletionStart(true), step: { at: 'pending' }, goneBy }} />
      </AuthPage>
    );
  if (place === 'account') return <Navigate to="/app/account" replace />;

  if (mode == null) {
    if (waiting) return <Waiting />;
    if (session.status !== 'signedIn') setMode('open');
    else if (arrival.from != null) setMode('here');
    else
      return (
        <Already
          contact={session.session.email || session.session.name}
          onContinue={() => {
            if (session.session.organisations.length > 0)
              void navigate('/app/account', { state: TO_DELETION });
            else setMode('here');
          }}
        />
      );

    return null;
  }

  return (
    <Steps
      key={`${mode}:${round}`}
      start={() =>
        held != null && round === 0
          ? resumed(held, quietly)
          : accountDeletion('page', quietly, deletionStart(mode === 'open'))
      }
      trip={round === 0 ? held?.trip : undefined}
      onLeave={() => {
        if (mode === 'here' && arrival.from != null) void navigate(arrival.from);
        else if (mode === 'here') setMode(null);
        else setRound((n) => n + 1);
      }}
    />
  );
}

function Waiting() {
  return (
    <AuthPage bare end={null}>
      <Pending />
    </AuthPage>
  );
}

function Already({ contact, onContinue }: { contact: string; onContinue: () => void }) {
  const { t } = useTranslation();
  const { signOut } = useSignOut(quietly);

  return (
    <AuthPage bare end={<SignedInAs email={contact} onSignOut={() => void signOut()} />}>
      <Heading lead={<p>{t('deleteAccount.public.signedInAs', { contact })}</p>}>
        {t('deleteAccount.public.title')}
      </Heading>
      <button type="button" className="button button-primary" onClick={onContinue}>
        {t('deleteAccount.continue')}
      </button>
      <div className="del-quiet">
        <button type="button" className="link-button" onClick={() => void signOut()}>
          {t('redeem.signOut')}
        </button>
      </div>
    </AuthPage>
  );
}

/** The session went with the account, on every device: this browser lets go of its own too. */
function useSessionOver(over: boolean): void {
  useEffect(() => {
    if (!over) return;
    void tokens.clear();
    forgetSession();
  }, [over]);
}

function Accepted({ receipt }: { receipt: AccountDeletionReceipt }) {
  useSessionOver(true);
  const state: DeletionState = { ...deletionStart(true), step: { at: 'receipt' }, receipt };

  return (
    <AuthPage bare end={null}>
      <Ended state={state} />
    </AuthPage>
  );
}

function Steps({
  start,
  trip,
  onLeave,
}: {
  start: () => DeletionFlow;
  trip: DeletionTrip | undefined;
  onLeave: () => void;
}) {
  const [flow] = useState(start);
  const deletion = useDeletion(flow, { trip, onKeep: onLeave });
  const session = useSessionState();
  const { signOut } = useSignOut(quietly);
  const { layers, covered, setHost } = useDeskLayers();
  const at = deletion?.state.step.at;
  useSessionOver(at === 'receipt');

  useEffect(() => {
    const { open, account, turn } = flow.state();
    if (!open && account == null && turn === 0) void flow.begin();
  }, [flow]);

  if (deletion == null) return null;

  const { state, keep } = deletion;
  const { step } = state;
  const resting = step.at === 'start' || step.at === 'unknown';
  const done = step.at === 'receipt' || step.at === 'pending';
  const signedIn = !state.open && !done && session.status === 'signedIn' ? session.session : null;

  if (!state.open && state.turn === 0) return <Waiting />;

  return (
    <LayersContext value={layers}>
      <div className="del-page" inert={covered}>
        <AuthPage
          bare
          end={
            signedIn == null ? null : (
              <SignedInAs
                email={state.account?.contact || signedIn.name}
                onSignOut={() => void signOut()}
              />
            )
          }
        >
          {!resting && !done && <ColumnBack onClick={keep} />}
          {step.at === 'start' || step.at === 'unknown' ? (
            <Resting deletion={deletion} step={step} />
          ) : step.at === 'signIn' ? (
            <SignIn deletion={deletion} />
          ) : step.at === 'number' ? (
            <NumberStep deletion={deletion} step={step} />
          ) : step.at === 'orgs' ? (
            <OrganisationsStep deletion={deletion} />
          ) : done ? (
            <Ended state={state} />
          ) : (
            <StepPage key={step.at} deletion={deletion} />
          )}
        </AuthPage>
      </div>
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}

function OrganisationsStep({ deletion }: { deletion: Deletion }) {
  const { t } = useTranslation();

  return (
    <div className="desk del-sort">
      <Heading>{deletionWords(deletionView(deletion.state, canUsePasskeys()).title, t)}</Heading>
      <Organisations deletion={deletion} />
    </div>
  );
}

function Heading({ children, lead }: { children: ReactNode; lead?: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => title.current?.focus(), []);

  return (
    <div className="auth-heading">
      <h1 ref={title} tabIndex={-1}>
        {children}
      </h1>
      {lead}
    </div>
  );
}

const UNKNOWN = {
  number: 'deleteAccount.public.unknownNumber',
  google: 'deleteAccount.public.unknownGoogle',
  apple: 'deleteAccount.public.unknownApple',
  sso: 'deleteAccount.public.unknownWork',
} as const;

function Resting({
  deletion,
  step,
}: {
  deletion: Deletion;
  step: Extract<DeletionStep, { at: 'start' | 'unknown' }>;
}) {
  const { t } = useTranslation();
  const address = config().privacyAddress;
  const { act, state } = deletion;

  return (
    <div className="del-public">
      {step.at === 'unknown' && <Attention key={state.turn} title={t(UNKNOWN[step.what])} />}
      <div className="auth-heading">
        <h1>{t('deleteAccount.public.title')}</h1>
        <p>{t('deleteAccount.public.named')}</p>
      </div>
      <ol className="del-steps">
        <li>{t('deleteAccount.public.steps.show')}</li>
        <li>{t('deleteAccount.public.steps.owner')}</li>
        <li>{t('deleteAccount.public.steps.confirm')}</li>
      </ol>
      <div className="del-starts">
        <button
          type="button"
          className="button button-primary del-start"
          onClick={() => act('signIn')}
        >
          {t('deleteAccount.public.signIn')}
        </button>
        <button type="button" className="button del-start" onClick={() => act('useNumber')}>
          {t('deleteAccount.public.number')}
        </button>
      </div>
      <div className="del-summary">
        <Part title={t('deleteAccount.public.deleted.title')}>
          <p>{t('deleteAccount.public.deleted.lead')}</p>
          <ul>
            <li>{t('deleteAccount.public.deleted.contacts')}</li>
            <li>{t('deleteAccount.public.deleted.ways')}</li>
            <li>{t('deleteAccount.public.deleted.place')}</li>
            <li>{t('deleteAccount.public.deleted.settings')}</li>
            <li>{t('deleteAccount.public.deleted.assistant')}</li>
            <li>{t('deleteAccount.public.deleted.exports')}</li>
          </ul>
          <p>{t('deleteAccount.public.deleted.backups')}</p>
        </Part>
        <Part title={t('deleteAccount.public.shared.title')}>
          <p>{t('deleteAccount.public.shared.lead')}</p>
        </Part>
        <Part title={t('deleteAccount.public.kept.title')}>
          <ul>
            <li>{t('deleteAccount.public.kept.terms')}</li>
            <li>{t('deleteAccount.public.kept.security')}</li>
            <li>{t('deleteAccount.public.kept.stopped')}</li>
          </ul>
        </Part>
        <Part title={t('deleteAccount.public.hosts.title')}>
          <ul>
            <li>{t('deleteAccount.public.hosts.staff')}</li>
            <li>{t('deleteAccount.public.hosts.contacts')}</li>
            <li>{t('deleteAccount.public.hosts.guest')}</li>
          </ul>
        </Part>
        <p>
          {t('deleteAccount.public.isSummary')}{' '}
          <Link className="del-link" to={keptAt()}>
            {t('deleteAccount.public.seeAll')}
          </Link>
        </p>
      </div>
      <section className="del-stuck" aria-labelledby="del-stuck">
        <h2 id="del-stuck">{t('deleteAccount.public.stuck')}</h2>
        <ul>
          <li>
            <Link className="del-link" to="/forgot-password">
              {t('deleteAccount.public.reset')}
            </Link>
          </li>
          <li>
            <Link className="del-link" to="/sign-in">
              {t('deleteAccount.public.lost')}
            </Link>
          </li>
        </ul>
        <p>
          {t('deleteAccount.public.write')} <Mail address={address} />
        </p>
      </section>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Input({
  id,
  label,
  value,
  error,
  help,
  type = 'text',
  autoComplete,
  numeric = false,
  focused,
  busy,
  onChange,
  onBlur,
}: {
  id: string;
  label: string;
  value: string;
  error: string | null;
  help?: string | null;
  type?: 'text' | 'email' | 'tel' | 'password';
  autoComplete: string;
  numeric?: boolean;
  /** Counts the presses this field answers: it takes the focus on each. */
  focused: number;
  busy: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const wrong = error != null;
  const told = [help != null && `${id}-help`, wrong && `${id}-error`].filter(Boolean).join(' ');

  useEffect(() => {
    if (focused > 0) input.current?.focus();
  }, [focused]);

  return (
    <div className={wrong ? 'field field-wrong' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {type === 'password' ? (
        <PasswordField
          id={id}
          autoComplete={autoComplete === 'new-password' ? 'new-password' : 'current-password'}
          wrong={wrong}
          submitting={busy}
          value={value}
          inputRef={input}
          describedBy={told === '' ? undefined : told}
          onChange={onChange}
        />
      ) : (
        <input
          ref={input}
          id={id}
          className={wrong ? 'input input-wrong' : 'input'}
          type={type}
          value={value}
          required
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode={numeric ? 'numeric' : undefined}
          aria-invalid={wrong}
          aria-describedby={told === '' ? undefined : told}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {help != null && (
        <p id={`${id}-help`} className="del-line del-field-help">
          {help}
        </p>
      )}
      {error != null && <FieldError id={`${id}-error`} message={error} />}
    </div>
  );
}

function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      className="button button-primary"
      aria-busy={busy || undefined}
      {...offButton(busy, { dim: false })}
    >
      {children}
    </button>
  );
}

const domainOf = (email: string) => email.trim().split('@')[1]?.toLowerCase() ?? '';

function SignIn({ deletion }: { deletion: Deletion }) {
  const { t } = useTranslation();
  const { typed, type, act, state, flow } = deletion;
  const [tried, setTried] = useState(0);
  const [blank, setBlank] = useState(false);
  const [sso, setSso] = useState<{ domain: string; organisation: string; provider: string }>();
  const email = typed.email ?? '';
  const password = typed.password ?? '';
  const trouble = state.step.at === 'signIn' ? state.step.trouble : null;
  const work = sso != null && sso.domain === domainOf(email) ? sso : null;
  const emailError = tried === 0 ? null : emailMessage(email, t);
  const passwordError = blank
    ? t('signIn.passwordBlank')
    : trouble === 'wrong'
      ? t('signIn.noMatch')
      : null;

  function discover(): void {
    if (!email.includes('@') || sso?.domain === domainOf(email)) return;
    singleSignOnAt(email.trim())
      .then((found) => {
        if (found != null) setSso({ ...found, domain: domainOf(email) });
      })
      // Left on the password: the sign-in's own refusal still sends them on.
      .catch(quietly);
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (state.busy) return;
    setTried((count) => count + 1);
    setBlank(work == null && password === '');
    if (emailMessage(email, t) != null) return;
    if (work != null) void flow.throughSingleSignOn(email.trim());
    else if (password !== '') act('continue');
  }

  const view = deletionView(state, canUsePasskeys());

  return (
    <>
      <Heading>{t('deleteAccount.public.signIn')}</Heading>
      <StepNotice view={view} />
      <form className="auth-form" noValidate onSubmit={submit}>
        <div className="auth-fields">
          <Input
            id="del-email"
            label={t('signIn.email')}
            type="email"
            autoComplete="email"
            value={email}
            error={emailError}
            focused={emailError == null ? 0 : tried}
            busy={state.busy}
            onBlur={discover}
            onChange={(value) => type('email', value)}
          />
          {work == null && (
            <Input
              id="del-password"
              label={t('signIn.password')}
              type="password"
              autoComplete="current-password"
              value={password}
              error={passwordError}
              focused={passwordError == null || emailError != null ? 0 : state.turn + tried}
              busy={state.busy}
              onChange={(value) => {
                setBlank(false);
                type('password', value);
              }}
            />
          )}
        </div>
        {work != null && (
          <p className="del-line">
            {t('deleteAccount.proveSso', {
              organisation: work.organisation,
              provider: work.provider,
            })}
          </p>
        )}
        <Submit busy={state.busy}>
          {work == null
            ? t('signIn.submit')
            : t('deleteAccount.continueTo', { provider: work.provider })}
        </Submit>
      </form>
      {work == null && (
        <>
          <OrLine words={t('signIn.or')} />
          <StepProviders only={BOTH} busy={state.busy} onChoose={act} />
        </>
      )}
    </>
  );
}

const BOTH: readonly Provider[] = ['google', 'apple'];

const LENGTH = {
  blank: 'deleteAccount.public.numberBlank',
  noCountry: 'deleteAccount.public.numberBlank',
  tooShort: 'deleteAccount.public.numberShort',
  tooLong: 'deleteAccount.public.numberLong',
} as const;

function NumberStep({
  deletion,
  step,
}: {
  deletion: Deletion;
  step: Extract<DeletionStep, { at: 'number' }>;
}) {
  const { t } = useTranslation();
  const { flow, state } = deletion;
  const locale = currentLocale();
  const [country, setCountry] = useState('GB');
  const [number, setNumber] = useState('');
  const [tried, setTried] = useState(0);
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );
  const problem = phoneLengthProblem(number, country);
  const refused = step.trouble === 'short' || step.trouble === 'blocked';
  const error =
    tried > 0 && problem != null
      ? t(LENGTH[problem])
      : refused
        ? t('deleteAccount.public.numberShort')
        : null;

  function send(event: FormEvent): void {
    event.preventDefault();
    setTried((count) => count + 1);
    if (problem != null) return;
    const lastDigits = number.replace(/\D/gu, '').slice(-4);
    void flow.sendTo(country, number, maskedPhone({ countryCode: country, lastDigits }));
  }

  return (
    <>
      <Heading lead={<p>{t('deleteAccount.public.numberLead')}</p>}>
        {t('deleteAccount.public.numberTitle')}
      </Heading>
      {step.trouble === 'locked' ? (
        <Attention title={t('deleteAccount.public.tooMany')} />
      ) : (
        <StepNotice view={deletionView(state, false)} />
      )}
      <form className="auth-form" noValidate onSubmit={send}>
        <div className="del-number">
          <div className="field">
            <label htmlFor="del-country">{t('deleteAccount.public.country')}</label>
            <div className="rd-country">
              <span className="rd-country-code" aria-hidden="true">
                {callingCode(country)}
                <Glyph name="chevdown" size={14} weight={2.4} />
              </span>
              <select
                id="del-country"
                className="rd-country-pick"
                value={country}
                onChange={(event) => setCountry(event.target.value)}
              >
                {countries.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {codeChoice(code, name)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Input
            id="del-mobile"
            label={t('deleteAccount.public.mobile')}
            type="tel"
            autoComplete="tel-national"
            value={number}
            error={error}
            focused={error == null ? 0 : tried + state.turn}
            busy={state.busy}
            onChange={setNumber}
          />
        </div>
        <Submit busy={state.busy}>{t('deleteAccount.sendCode')}</Submit>
      </form>
    </>
  );
}

/** What stays when it is over: the receipt, or the day an account already being deleted is gone by. */
function Ended({ state }: { state: DeletionState }) {
  const { t } = useTranslation();
  const view = deletionView(state, false);

  return (
    <>
      <Heading
        lead={
          <div role="status" className="del-lines">
            {view.lines.map((line) => (
              <p key={line.key}>{deletionWords(line, t)}</p>
            ))}
          </div>
        }
      >
        {deletionWords(view.title, t)}
      </Heading>
      <StepLink view={view} />
      <Link className="button" to="/">
        {t('deleteAccount.public.frontPage')}
      </Link>
    </>
  );
}

function StepPage({ deletion }: { deletion: Deletion }) {
  const { t } = useTranslation();
  const { typed, type, act, state } = deletion;
  const { at } = state.step;
  const view = deletionView(state, canUsePasskeys());
  const lines = view.lines.map((line) => (
    <p key={line.key} className="del-line">
      {deletionWords(line, t)}
    </p>
  ));

  return (
    <>
      <Heading lead={at !== 'confirm' && <div className="del-lines">{lines}</div>}>
        {deletionWords(view.title, t)}
      </Heading>
      <StepNotice view={view} />
      <StepFacts view={view} />
      {at === 'confirm' && lines}
      <StepLink view={view} />
      {at === 'confirm' ? (
        <Answers view={view} deletion={deletion} />
      ) : (
        <form
          className="auth-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            act('continue');
          }}
        >
          {view.fields.map((field, index) => (
            <Input
              key={field.key}
              id={`del-${field.key}`}
              label={deletionWords(field.label, t)}
              type={field.secret ? 'password' : 'text'}
              autoComplete={AUTO_FILL[field.key]}
              numeric={field.figures}
              value={typed[field.key] ?? ''}
              error={fieldError(field.error, t)}
              help={field.help == null ? null : deletionWords(field.help, t)}
              focused={index === firstField(view) ? state.turn : 0}
              busy={state.busy}
              onChange={(value) => type(field.key, value)}
            />
          ))}
          {view.verb != null && <Submit busy={state.busy}>{deletionWords(view.verb, t)}</Submit>}
          {view.providers.length > 0 && (
            <StepProviders only={view.providers} busy={state.busy} onChoose={act} />
          )}
        </form>
      )}
      {at !== 'confirm' && view.quiet.length > 0 && (
        <div className="del-quiet">
          {view.quiet.map((each) => (
            <button
              key={each.act}
              type="button"
              className="link-button"
              {...offButton(each.off)}
              onClick={() => act(each.act)}
            >
              {deletionWords(each.label, t)}
            </button>
          ))}
        </div>
      )}
      {at === 'prove' && <StepHelp view={view} />}
    </>
  );
}

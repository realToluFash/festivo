import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { callingCode } from '@soirely/domain';

import { Glyph } from '../components/Glyph.tsx';
import { LayersContext, useDeskLayers } from '../layers.ts';
import { offButton } from '../offButton.ts';
import { BoardPage, OrLine, Providers, SignedInAs } from './BoardPage.tsx';
import {
  Answers,
  Organisations,
  StepFacts,
  StepHelp,
  StepLink,
  StepNotice,
} from './DeleteAccount.tsx';
import {
  DRAWN,
  type DeleteState,
  type Flow,
  KEPT_AT,
  PRIVACY_CONTACT,
  PUBLIC,
  SIGN_IN_WRONG,
  SSO_EMAIL,
  type Step,
  W,
  autoFill,
  deleteStateOf,
  firstField,
  flowOf,
  fromNight,
  masked,
  numberLine,
  numberTrouble,
  unknownLine,
  viewOf,
} from './deleteAccount.ts';
import { fieldClass } from './parts.tsx';
import { COUNTRIES, type FieldLines, codeChoice, fieldLines } from './rules.ts';
import { type Deletion, useDeletion } from './useDeletion.ts';
import './redeem.css';

/** /delete-account with nobody signed in, and the same steps for somebody signed in with only a phone number (sc-206806). */
export function DeleteAccountPage() {
  const [params] = useSearchParams();
  const { key } = useLocation();
  const asked = params.get('state');
  const night = asked === 'from-night';
  const state = deleteStateOf(asked) ?? 'start';

  return (
    <Pages key={key} state={state} start={night ? fromNight() : flowOf(state)} night={night} />
  );
}

function Pages({ state, start, night }: { state: DeleteState; start: Flow; night: boolean }) {
  const navigate = useNavigate();
  const staff = night || DRAWN[state].place === 'staff';
  const home = staff ? '/demo/my-night' : '/demo/delete-account';
  const deletion = useDeletion(
    start,
    () =>
      void navigate(deletion.flow?.step.at === 'already' ? '/demo/sign-in?state=signed-out' : home),
  );
  const { layers, covered, setHost } = useDeskLayers();
  const { flow } = deletion;
  const at = flow?.step.at;
  const toSettings =
    flow != null && flow.who.member && !flow.open && at !== 'receipt' && at !== 'pending';

  useEffect(() => {
    if (toSettings) void navigate('/demo/settings/account?state=delete-org');
  }, [toSettings, navigate]);

  if (flow == null || toSettings) return null;

  const { step, who } = flow;
  const done = step.at === 'receipt' || step.at === 'pending';
  const signedIn = (staff && !done) || step.at === 'already';
  const resting = step.at === 'start' || step.at === 'unknown';

  return (
    <LayersContext value={layers}>
      <div className="del-page" inert={covered}>
        <BoardPage
          end={signedIn ? <SignedInAs email={who.contact} /> : null}
          tall={resting}
          {...(done || resting || step.at === 'already' ? {} : { back: { to: home } })}
        >
          {step.at === 'start' || step.at === 'unknown' ? (
            <Resting deletion={deletion} step={step} />
          ) : step.at === 'signIn' ? (
            <SignIn deletion={deletion} step={step} />
          ) : step.at === 'number' ? (
            <NumberStep deletion={deletion} step={step} />
          ) : step.at === 'orgs' ? (
            <div className="desk del-sort">
              <Heading>{viewOf(flow).title}</Heading>
              <Organisations deletion={deletion} onCancel={() => deletion.act('keep')} />
            </div>
          ) : (
            <StepPage key={step.at} deletion={deletion} flow={flow} />
          )}
        </BoardPage>
      </div>
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}

function Resting({
  deletion,
  step,
}: {
  deletion: Deletion;
  step: Extract<Step, { at: 'start' | 'unknown' }>;
}) {
  return (
    <div className="del-public">
      {step.at === 'unknown' && (
        <div className="notice notice-attention" role="alert">
          <span className="mark mark-attention" aria-hidden="true">
            !
          </span>
          <p className="notice-body del-strong">{unknownLine(step.what)}</p>
        </div>
      )}
      <div className="demo-heading">
        <h1>{PUBLIC.title}</h1>
        <p className="demo-muted">{PUBLIC.named}</p>
      </div>
      <ol className="del-steps">
        {PUBLIC.steps.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <div className="del-starts">
        <button
          type="button"
          className="button button-primary del-start"
          onClick={() => deletion.act('signIn')}
        >
          {PUBLIC.signIn}
        </button>
        <button
          type="button"
          className="button del-start"
          onClick={() => deletion.act('useNumber')}
        >
          {PUBLIC.number}
        </button>
      </div>
      <div className="del-summary">
        {PUBLIC.summary.map((part) => (
          <section key={part.key} aria-labelledby={`del-${part.key}`}>
            <h2 id={`del-${part.key}`}>{part.title}</h2>
            {part.lead != null && <p>{part.lead}</p>}
            {part.items.length > 0 && (
              <ul>
                {part.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {part.foot != null && <p>{part.foot}</p>}
          </section>
        ))}
        <p>
          {PUBLIC.isSummary}{' '}
          <Link className="del-link" to={`/demo${KEPT_AT}`}>
            {PUBLIC.seeAll}
          </Link>
        </p>
      </div>
      <section className="del-stuck" aria-labelledby="del-stuck">
        <h2 id="del-stuck">{PUBLIC.stuck}</h2>
        <ul>
          <li>
            <Link className="del-link" to="/demo/get-back-in">
              {PUBLIC.reset}
            </Link>
          </li>
          <li>
            <Link className="del-link" to="/demo/two-factor">
              {PUBLIC.lost}
            </Link>
          </li>
        </ul>
        <p>
          {PUBLIC.write}{' '}
          <a className="del-link" href={`mailto:${PRIVACY_CONTACT}`}>
            {PRIVACY_CONTACT}
          </a>
        </p>
      </section>
    </div>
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
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error: string | null;
  help?: string | undefined;
  type?: 'text' | 'email' | 'password' | 'tel';
  autoComplete: string;
  numeric?: boolean;
  /** Counts the presses this field answers: it takes the focus on each. */
  focused: number;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const told = [help != null && `${id}-help`, error != null && `${id}-line`].filter(Boolean);

  useEffect(() => {
    if (focused > 0) input.current?.focus();
  }, [focused]);

  return (
    <div className={fieldClass(error != null)}>
      <label htmlFor={id}>{label}</label>
      <input
        ref={input}
        id={id}
        className="demo-input"
        type={type}
        value={value}
        required
        autoComplete={autoComplete}
        inputMode={numeric ? 'numeric' : undefined}
        aria-invalid={error != null || undefined}
        aria-describedby={told.join(' ') || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {help != null && (
        <p id={`${id}-help`} className="del-help-line">
          {help}
        </p>
      )}
      {error != null && (
        <p id={`${id}-line`} className="demo-line del-line">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function Heading({ children, lead }: { children: ReactNode; lead?: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => title.current?.focus(), []);

  return (
    <div className="demo-heading">
      <h1 ref={title} tabIndex={-1}>
        {children}
      </h1>
      {lead}
    </div>
  );
}

function SignIn({ deletion, step }: { deletion: Deletion; step: Extract<Step, { at: 'signIn' }> }) {
  const { typed, type, act, turn } = deletion;
  const [lines, setLines] = useState<FieldLines>(
    step.trouble === 'blank' ? fieldLines('', '') : {},
  );
  const [tries, setTries] = useState(0);
  const wrong = lines.password ?? (step.trouble === 'wrong' ? SIGN_IN_WRONG : null);
  const sso = typed.email?.trim().toLowerCase() === SSO_EMAIL || step.sso;

  return (
    <>
      <Heading>{PUBLIC.signIn}</Heading>
      <form
        className="demo-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const missing = sso ? {} : fieldLines(typed.email ?? '', typed.password ?? '');
          setLines(missing);
          setTries((count) => count + 1);
          if (missing.email == null && missing.password == null) act(sso ? 'sso' : 'continue');
        }}
      >
        <div className="demo-fields">
          <Input
            id="del-email"
            label="Email address"
            type="email"
            autoComplete="email"
            value={typed.email ?? (step.sso ? SSO_EMAIL : '')}
            error={lines.email ?? null}
            focused={lines.email == null ? 0 : tries}
            onChange={(value) => type('email', value)}
          />
          {!sso && (
            <Input
              id="del-password"
              label="Password"
              type="password"
              autoComplete="current-password"
              value={typed.password ?? ''}
              error={wrong}
              focused={wrong == null || lines.email != null ? 0 : turn + tries}
              onChange={(value) => type('password', value)}
            />
          )}
        </div>
        {sso && <p>Ire Events signs you in through Okta.</p>}
        <button type="submit" className="button button-primary demo-wide">
          {sso ? 'Continue to Okta' : 'Sign in'}
        </button>
      </form>
      {!sso && (
        <>
          <OrLine />
          <Providers
            busy={false}
            onChoose={(provider) => act(provider.toLowerCase() === 'apple' ? 'apple' : 'google')}
          />
        </>
      )}
    </>
  );
}

function NumberStep({
  deletion,
  step,
}: {
  deletion: Deletion;
  step: Extract<Step, { at: 'number' }>;
}) {
  const [country, setCountry] = useState('GB');
  const [number, setNumber] = useState(
    step.trouble === 'short' ? '7700 900' : step.trouble === 'long' ? '7700 900142 88' : '',
  );
  const [trouble, setTrouble] = useState(step.trouble);
  const [turn, setTurn] = useState(0);
  const locked = trouble === 'locked';

  function send(event: FormEvent): void {
    event.preventDefault();
    if (locked) return;
    const found = numberTrouble(number);
    setTrouble(found);
    setTurn((count) => count + 1);
    if (found == null)
      deletion.act('continue', { contact: masked(callingCode(country) ?? '', number) });
  }

  return (
    <>
      <Heading lead={<p className="demo-muted">{PUBLIC.numberLead}</p>}>
        {PUBLIC.numberTitle}
      </Heading>
      {locked && (
        <div className="notice notice-attention" role="alert">
          <span className="mark mark-attention" aria-hidden="true">
            !
          </span>
          <p className="notice-body del-strong">{PUBLIC.tooMany}</p>
        </div>
      )}
      <form className="demo-form" noValidate onSubmit={send}>
        <div className="del-number">
          <div className="demo-field">
            <label htmlFor="del-country">{PUBLIC.country}</label>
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
                {COUNTRIES.map((one) => (
                  <option key={one.code} value={one.code}>
                    {codeChoice(one.code)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Input
            id="del-mobile"
            label={PUBLIC.mobile}
            type="tel"
            autoComplete="tel-national"
            value={number}
            error={numberLine(trouble)}
            focused={trouble == null ? 0 : turn}
            onChange={setNumber}
          />
        </div>
        <button type="submit" className="button button-primary demo-wide" {...offButton(locked)}>
          {PUBLIC.sendCode}
        </button>
      </form>
    </>
  );
}

function StepPage({ deletion, flow }: { deletion: Deletion; flow: Flow }) {
  const { typed, type, act, turn } = deletion;
  const { at } = flow.step;
  const view = viewOf(flow);
  const receipt = at === 'receipt' || at === 'pending';

  return (
    <>
      <Heading
        lead={
          <div role={receipt ? 'status' : undefined} className="del-lines">
            {at !== 'confirm' && view.lines.map((line) => <p key={line}>{line}</p>)}
          </div>
        }
      >
        {view.title}
      </Heading>
      <StepNotice view={view} />
      <StepFacts view={view} />
      {at === 'confirm' && view.lines.map((line) => <p key={line}>{line}</p>)}
      <StepLink view={view} />
      {at === 'confirm' ? (
        <Answers view={view} act={act} />
      ) : (
        <form
          className="demo-form"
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
              label={field.label}
              type={field.secret ? 'password' : 'text'}
              autoComplete={autoFill(field.key)}
              numeric={field.key === 'code' && at === 'code'}
              value={typed[field.key] ?? ''}
              error={field.error}
              help={field.help}
              focused={index === firstField(view) ? turn : 0}
              onChange={(value) => type(field.key, value)}
            />
          ))}
          {view.verb != null && (
            <button type="submit" className="button button-primary demo-wide">
              {view.verb.label}
            </button>
          )}
          {view.provider != null && (
            <Providers only={[view.provider]} busy={false} onChoose={() => act('continue')} />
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
              {...offButton(each.off === true)}
              onClick={() => act(each.act)}
            >
              {each.label}
            </button>
          ))}
        </div>
      )}
      {at === 'prove' && <StepHelp view={view} />}
      {receipt && (
        <Link className="button demo-wide" to="/demo/front-page">
          {W.frontPage}
        </Link>
      )}
    </>
  );
}

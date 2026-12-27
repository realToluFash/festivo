import { followCountry, pickPhoneCountry } from '@soirely/domain';
import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { offButton } from '../offButton.ts';
import { offField } from '../offField.ts';
import { BoardPage, HaveAccount, OrLine, Providers, SignedInAs } from './BoardPage.tsx';
import { NEW_ORG } from './createOrg.ts';
import { NO_TEXT, US_NUMBER, closedCountry, codeCase, isCodeCase } from './numberNoText.ts';
import { useWhatsAppFails } from './useWhatsAppFails.ts';
import './numberNoText.css';
import en from '../i18n/locales/en.json';
import { ExternalMark } from './ExternalMark.tsx';
import { legalPath } from './legal.ts';
import { ManagedBanner } from './managed.tsx';
import { CUBAN_BROWSER, notAvailableLine, startingCountry } from './notAvailable.ts';
import { NotAvailableLine } from '../components/NotAvailableLine.tsx';
import { TermsLine } from './TermsLine.tsx';
import { CLOSED_PATH } from './signUpClosed.ts';
import { FieldError } from '../components/FieldError.tsx';
import { Notice as Refusal } from '../components/Notice.tsx';
import {
  type TermsAsk,
  type TermsMode,
  TERMS_REFUSED,
  linedAtOpening,
  refusesFirst,
} from './termsAtFounding.ts';
import {
  type Answer,
  Answers,
  CodeForm,
  Heading,
  Loading,
  Notice,
  Organisation,
  PasswordField,
  Unreachable,
  Verified,
  fieldClass,
  useBusy,
} from './parts.tsx';
import {
  type AccountLines,
  BREACHED,
  COUNTRIES,
  LOCK_MS,
  SAMPLE,
  accountLines,
  at,
  codeChoice,
  fullNumber,
  numberLine,
  sampleFields,
  timeOfDay,
  way,
} from './rules.ts';

/** What one page hands the next: who is signing up, and the number being checked. */
export type Flow = {
  name: string;
  email: string;
  phone: string;
  /** Use a different number: the number opens in the form to be edited. */
  edits?: boolean;
  /** Where the sign-up ends: a managed account with nothing to join has no organisation (sc-563). */
  landing?: string;
};

const SAMPLE_FLOW: Flow = {
  name: SAMPLE.name,
  email: SAMPLE.email,
  phone: fullNumber(SAMPLE.number, SAMPLE.country),
};

export function NewAccountBoard() {
  const [params] = useSearchParams();
  const location = useLocation();
  const flow: Flow = { ...SAMPLE_FLOW, ...(location.state as Partial<Flow> | null) };
  const page = params.get('page') ?? 'register';
  const state = params.get('state') ?? '';
  const key = `${page}:${state}:${location.key}`;
  const signedIn = page !== 'register';

  if (state === 'loading') return <Loading key={key} />;
  if (state === 'offline') return <Unreachable key={key} to={at(page)} signedIn={signedIn} />;

  switch (page) {
    case 'email':
      return <EmailCode key={key} state={state} flow={flow} />;
    case 'details':
      return <Details key={key} state={state} flow={flow} />;
    case 'phone':
      return <PhoneCode key={key} state={state} flow={flow} />;
    case 'change':
      return <ChangeNumber key={key} flow={flow} />;
    default:
      return <CreateAccount key={key} state={state} flow={flow} />;
  }
}

/* Create your account */

const OPENING: Record<string, { password: string; filled: boolean }> = {
  blank: { password: '', filled: false },
  short: { password: 'nine char', filled: true },
  breached: { password: SAMPLE.breachedPassword, filled: true },
  limited: { password: SAMPLE.password, filled: true },
  'timed-out': { password: '', filled: true },
  'timed-out-new-tab': { password: '', filled: true },
  closed: { password: SAMPLE.password, filled: true },
};

const TIMED_OUT =
  'Your sign-up timed out, so we did not keep the password. Enter it again to get a new code.';

function CreateAccount({ state, flow }: { state: string; flow: Flow }) {
  const navigate = useNavigate();
  const opening = OPENING[state];
  const came = useLocation().state != null;
  const filled = opening == null ? came : opening.filled;
  const [name, setName] = useState(filled && state !== 'timed-out-new-tab' ? flow.name : '');
  const [email, setEmail] = useState(filled ? flow.email : '');
  const [password, setPassword] = useState(opening?.password ?? '');
  const [lines, setLines] = useState<AccountLines>(() =>
    state === 'blank' || state === 'short' ? accountLines(name, email, password) : {},
  );
  const [breached, setBreached] = useState(state === 'breached');
  const [liftsAt, setLiftsAt] = useState<number | null>(() =>
    state === 'limited' ? Date.now() + LOCK_MS : null,
  );
  const [timedOut, setTimedOut] = useState(state.startsWith('timed-out'));
  const [revealed, setRevealed] = useState(false);
  const [busy, after] = useBusy();
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const locked = liftsAt != null;
  // Sign-up closed while the form was open (sc-202137): the refusal takes the form's place, so Back does not return to it.
  const refusedClosed = () => void navigate(CLOSED_PATH, { replace: true });

  useEffect(() => {
    if (state === 'blank') nameField.current?.focus();
    if (state === 'short' || state === 'breached' || state.startsWith('timed-out')) {
      passwordField.current?.focus();
    }
  }, [state]);

  useEffect(() => {
    if (liftsAt == null) return;

    const lift = window.setTimeout(() => setLiftsAt(null), Math.max(0, liftsAt - Date.now()));

    return () => window.clearTimeout(lift);
  }, [liftsAt]);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy || locked) return;

    setTimedOut(false);
    const found = accountLines(name, email, password);
    setLines(found);
    setBreached(false);
    const first = [
      [found.name, nameField],
      [found.email, emailField],
      [found.password, passwordField],
    ].find(([line]) => line != null);
    if (first != null) {
      (first[1] as typeof nameField).current?.focus();
      return;
    }

    setRevealed(false);
    after(() => {
      if (state === 'closed') return refusedClosed();
      if (password === SAMPLE.breachedPassword) {
        setBreached(true);
        passwordField.current?.focus();
        return;
      }

      void navigate(at('email'), { state: { name, email } satisfies Partial<Flow> });
    });
  }

  function edited(field: keyof AccountLines, now: AccountLines): void {
    if (lines[field] == null) return;

    setLines((was) => ({ ...was, [field]: now[field] }));
  }

  const passwordLine = lines.password ?? (breached ? BREACHED : null);
  const until = liftsAt == null ? null : timeOfDay(liftsAt);

  return (
    <BoardPage end={<HaveAccount />}>
      <Heading title="Create your account">
        {breached ? (
          <Notice title="Creating your account did not work" alert />
        ) : timedOut ? (
          <Notice title={TIMED_OUT} late />
        ) : (
          <p className="demo-muted">Next, we email you a code to check the address is yours.</p>
        )}
        {until != null && (
          <Notice title="Too many sign-ups from this network" body={`Try again at ${until}.`} />
        )}
      </Heading>

      <form className="demo-form" noValidate onSubmit={submit}>
        <div className="demo-fields">
          <div className={fieldClass(lines.name != null)}>
            <label htmlFor="name">Full name</label>
            <input
              ref={nameField}
              className="demo-input"
              id="name"
              autoComplete="name"
              value={name}
              {...offField(busy)}
              aria-invalid={lines.name != null}
              aria-describedby={lines.name == null ? undefined : 'name-line'}
              onChange={(event) => {
                setName(event.target.value);
                edited('name', accountLines(event.target.value, email, password));
              }}
            />
            {lines.name != null && (
              <p className="demo-line" id="name-line">
                {lines.name}
              </p>
            )}
          </div>

          <div className={fieldClass(lines.email != null)}>
            <label htmlFor="email">Email</label>
            <input
              ref={emailField}
              className="demo-input"
              id="email"
              type="email"
              autoComplete="email"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              {...offField(busy)}
              aria-invalid={lines.email != null}
              aria-describedby={lines.email == null ? undefined : 'email-line'}
              onChange={(event) => {
                setEmail(event.target.value);
                edited('email', accountLines(name, event.target.value, password));
              }}
            />
            {lines.email != null && (
              <p className="demo-line" id="email-line">
                {lines.email}
              </p>
            )}
          </div>

          <PasswordField
            label="Password"
            field={passwordField}
            password={password}
            line={passwordLine}
            busy={busy}
            revealed={revealed}
            onReveal={setRevealed}
            onChange={(typed) => {
              setPassword(typed);
              setBreached(false);
              edited('password', accountLines(name, email, typed));
            }}
          />
        </div>

        <a
          className="link-button demo-form-privacy"
          href={legalPath('privacy')}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={en.legal.privacyNewTab}
        >
          {en.legal.privacy}
          <ExternalMark />
        </a>

        <button
          className="button button-primary demo-wide"
          type="submit"
          aria-busy={busy}
          {...offButton(locked)}
        >
          {until != null ? `Try again at ${until}` : busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <OrLine />
      <Providers
        busy={busy}
        onChoose={(provider) =>
          after(() =>
            state === 'closed'
              ? refusedClosed()
              : void navigate(way('details', provider === 'Apple' ? 'apple' : 'google')),
          )
        }
      />
    </BoardPage>
  );
}

function EmailCode({ state, flow }: { state: string; flow: Flow }) {
  const navigate = useNavigate();
  const [verified, setVerified] = useState(state === 'verified');
  const again = { to: at('register'), state: { name: flow.name, email: flow.email } };
  const runOut =
    state === 'run-out'
      ? () => void navigate(at('register', 'timed-out'), { state: again.state })
      : undefined;

  if (verified) {
    return (
      <BoardPage end={<SignedInAs email={flow.email} />}>
        <Verified
          step={1}
          title="Email verified"
          body={`${flow.email} is confirmed. Next, a few details so your team knows who is who.`}
          action="Continue"
          onContinue={() => void navigate(at('details'), { state: flow })}
        />
      </BoardPage>
    );
  }

  return (
    <BoardPage end={<SignedInAs email={flow.email} />} back={again}>
      <Heading step={1} title="Check your email">
        <p className="demo-muted">
          We sent a code to {flow.email}. Enter it here to show the address is yours.
        </p>
      </Heading>
      <CodeForm
        opening={state}
        label="Code from the email"
        submit="Verify email"
        from="the email"
        wrong="That code does not match. Check the newest email from Soirely and try again."
        expired="Codes only work for a while. Send a new one and use the code in the newest email."
        onVerified={() => setVerified(true)}
        onRunOut={runOut}
      />
      <p className="demo-aside">
        <span>Not your address?</span>
        <Link className="link-button demo-link" to={again.to} state={again.state}>
          Register again with the right one
        </Link>
      </p>
    </BoardPage>
  );
}

function PhoneCode({ state, flow }: { state: string; flow: Flow }) {
  const navigate = useNavigate();
  const [start] = useState(() => codeCase(state, flow.phone));
  const { phone } = start;
  const byText = start.sent === 'text';
  const [verified, setVerified] = useState(state === 'verified');
  const [texted, setTexted] = useState(state === 'texted');
  const [refused, setRefused] = useState(start.refused);
  const { failed, sentAgain } = useWhatsAppFails(start.fails);
  const [busy, after] = useBusy();
  const field = useRef<HTMLInputElement>(null);
  const offersText = !byText && !texted && !failed && start.text !== 'closed' && refused !== 'text';

  useEffect(() => {
    if (isCodeCase(state)) field.current?.focus();
  }, [state]);

  function textInstead(): void {
    if (busy) return;

    after(() => {
      if (start.text === 'open') {
        setTexted(true);
        return;
      }

      setRefused('text');
      field.current?.focus();
    });
  }

  function sendNew(): boolean {
    if ((byText || texted) && start.text !== 'open') {
      setRefused('resend');
      return false;
    }

    sentAgain();
    return true;
  }

  if (verified) {
    return (
      <BoardPage end={<SignedInAs email={flow.email} />}>
        <Verified
          step={2}
          title="Number verified"
          body={`Soirely can reach you on ${phone} if something goes wrong on the day.`}
          action="Continue to Soirely"
          onContinue={() => void navigate(flow.landing ?? '/demo/today')}
        />
      </BoardPage>
    );
  }

  return (
    <BoardPage end={<SignedInAs email={flow.email} />}>
      <Heading step={2} title="Check your messages">
        <div role="status">
          {failed ? (
            <FieldError id="code-failed" quiet message={NO_TEXT.failed(phone)} />
          ) : (
            <p className="demo-muted">
              {texted
                ? `We texted the same code to ${phone}. The one on WhatsApp works too.`
                : byText
                  ? `We texted a code to ${phone}.`
                  : `We sent a code to your WhatsApp on ${phone}.`}
            </p>
          )}
        </div>
      </Heading>
      <CodeForm
        opening={state}
        field={field}
        label={byText ? 'Code from the text' : 'Code from WhatsApp'}
        submit="Verify number"
        pastes
        from={byText ? 'the text' : 'WhatsApp'}
        wrong={`That code does not match. Check the newest ${byText ? 'text' : 'WhatsApp message'} from Soirely and try again.`}
        expired="Codes only work for a while. Send a new one and use the code in the newest message."
        onVerified={() => setVerified(true)}
        wait={start.refused === 'resend' ? 0 : undefined}
        onSendNew={sendNew}
        deadNote={refused === 'resend' ? NO_TEXT.spent : null}
        resendNote={
          <>
            {offersText && (
              <button
                className="link-button demo-link"
                type="button"
                aria-busy={busy}
                onClick={textInstead}
              >
                Text it to me instead
              </button>
            )}
            <div className="code-refused" role="status">
              {refused != null && <FieldError id="code-refused" quiet message={NO_TEXT[refused]} />}
            </div>
          </>
        }
      />
      <div className="demo-asides">
        <p className="demo-aside">
          <span>{failed ? 'Have another number?' : 'Wrong number?'}</span>
          <Link
            className="link-button demo-link"
            to={at('change')}
            state={{ ...flow, phone, edits: failed } satisfies Flow}
          >
            {failed ? NO_TEXT.useAnother : 'Change it'}
          </Link>
        </p>
        <p className="demo-aside">
          <span>{failed ? 'No other number?' : 'Can’t get texts on this number?'}</span>
          <Link className="link-button demo-link" to={flow.landing ?? '/demo/today'}>
            {NO_TEXT.carryOn}
          </Link>
        </p>
      </div>
    </BoardPage>
  );
}

/* A few details, and changing the number */

function NumberRow({
  code,
  onCode,
  number,
  onNumber,
  line,
  help,
  optional = false,
  numberField,
  onCarryOn,
}: {
  code: string;
  onCode: (code: string) => void;
  number: string;
  onNumber: (number: string) => void;
  line: string | null;
  help: string;
  optional?: boolean;
  numberField: RefObject<HTMLInputElement | null>;
  /** The way on beside a number no code can reach. */
  onCarryOn?: (() => void) | undefined;
}) {
  return (
    <div className="demo-number">
      <div className="demo-number-row">
        <div className="demo-field demo-number-code">
          <label htmlFor="phone-code">Code</label>
          <select
            className="demo-input demo-select"
            id="phone-code"
            value={code}
            onChange={(event) => onCode(event.target.value)}
          >
            {COUNTRIES.map((country) => (
              <option key={country.code} value={country.code}>
                {codeChoice(country.code)}
              </option>
            ))}
          </select>
        </div>
        <div className={fieldClass(line != null)}>
          <div className="demo-label-row">
            <label htmlFor="phone-number">Mobile number</label>
            {optional && <span className="demo-optional">Optional</span>}
          </div>
          <input
            ref={numberField}
            className="demo-input"
            id="phone-number"
            type="tel"
            autoComplete="tel-national"
            value={number}
            aria-invalid={line != null}
            aria-describedby={line == null ? 'phone-help' : 'phone-line'}
            onChange={(event) => onNumber(event.target.value)}
          />
        </div>
      </div>
      {line == null ? (
        <p className="demo-help" id="phone-help">
          {help}
        </p>
      ) : (
        <div className="number-no-text">
          <p className="demo-line" id="phone-line">
            {line}
          </p>
          {onCarryOn != null && (
            <button className="link-button demo-link" type="button" onClick={onCarryOn}>
              {NO_TEXT.carryOn}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** How the account came without an email code, said under the title. */
export type Arrival = 'Google' | 'Apple';

/** What the page offers before the organisation fields: the company at the address's domain, or an invitation. */
export type Offer = 'company' | 'invitation';

/** The page's own states for sc-150522, a name typed and the Terms not published yet, and sc-158263's press that did not accept the Terms in force. */
const TERMS_STATES: Record<string, { organisation: string; terms: TermsMode; ask?: TermsAsk }> = {
  'terms-typed': { organisation: NEW_ORG.name, terms: 'line' },
  'terms-unpublished': { organisation: NEW_ORG.name, terms: 'unpublished' },
  'terms-changed': { organisation: NEW_ORG.name, terms: 'line', ask: 'changed' },
  'terms-missing': { organisation: NEW_ORG.name, terms: 'line', ask: 'missing' },
  'terms-refused': { organisation: NEW_ORG.name, terms: 'line', ask: 'refused' },
};

/** sc-150613's states, on Cuba since sc-158854: opened in a Spanish (Cuba) browser, Save and continue pressed there, and pressed with a blank organisation name and a short number too (three lines at once, frame 19). */
const NOT_AVAILABLE_STATES: Record<string, { saved: boolean; three?: boolean }> = {
  'country-not-available': { saved: false },
  'country-not-available-saved': { saved: true },
  'country-not-available-three': { saved: true, three: true },
};

const DETAILS_NO_TEXT = 'detailsNoText';
const SHORT_NUMBER = '7400 12';
const SHORT_ANYWHERE = '7400';

const DOMAIN = SAMPLE.email.split('@')[1] ?? '';

/** sc-68's "You are not in an organisation", where a managed sign-up with nothing to join ends. */
const NO_ORGANISATION = '/demo/today?orgs=none&state=managed';

export function Details({
  state,
  flow,
  arrival,
  offer: offered,
  managed = false,
  accepted = false,
}: {
  state: string;
  flow: Flow;
  arrival?: Arrival;
  offer?: Offer;
  /** The address's organisation manages it (sc-563): nothing offers to start another. */
  managed?: boolean;
  /** The waiting invitation already accepted on this page: saving founds nothing (sc-150522). */
  accepted?: boolean;
}) {
  const navigate = useNavigate();
  const refusedAtOpening = state === 'refused';
  const [offer, setOffer] = useState<Offer | 'declined' | null>(offered ?? null);
  const [pressed, setPressed] = useState<Answer | null>(null);
  const opening = TERMS_STATES[state];
  const refusedHere = NOT_AVAILABLE_STATES[state];
  const three = refusedHere?.three === true;
  const cannotText = state === DETAILS_NO_TEXT;
  const [name, setName] = useState(flow.name);
  const [organisation, setOrganisation] = useState(
    opening?.organisation ??
      (cannotText || (refusedHere?.saved === true && !three) ? SAMPLE.organisation : ''),
  );
  const termsAsk = opening?.ask ?? null;
  const [lined, setLined] = useState(linedAtOpening(termsAsk));
  const [refused, setRefused] = useState(termsAsk === 'refused');
  const refuses = useRef(refusesFirst(termsAsk));
  const terms = opening?.terms ?? 'line';
  const [startedOn] = useState(() =>
    startingCountry(refusedHere == null ? navigator.languages : CUBAN_BROWSER, SAMPLE.country),
  );
  const [country, setCountry] = useState<string>(startedOn);
  const [chosen, setChosen] = useState(false);
  const [phone, setPhone] = useState(() =>
    cannotText ? pickPhoneCountry('US') : followCountry({ code: '', picked: false }, startedOn),
  );
  const [number, setNumber] = useState(
    cannotText ? US_NUMBER : refusedAtOpening ? SHORT_NUMBER : three ? SHORT_ANYWHERE : '',
  );
  const [noText, setNoText] = useState(() => (cannotText ? noTextLine(US_NUMBER, 'US') : null));
  const [lines, setLines] = useState(() =>
    refusedAtOpening
      ? detailsLines(name, '', SHORT_NUMBER, SAMPLE.country)
      : three
        ? detailsLines(flow.name, '', SHORT_ANYWHERE, startedOn)
        : {},
  );
  const [busy, after] = useBusy();
  const founds = !managed && !accepted && offer !== 'company';
  const termsShown = founds && terms === 'line' && lined;
  const nameField = useRef<HTMLInputElement>(null);
  const organisationField = useRef<HTMLInputElement>(null);
  const countryField = useRef<HTMLSelectElement>(null);
  const numberField = useRef<HTMLInputElement>(null);
  const countryLine = founds ? notAvailableLine(country) : null;

  useEffect(() => {
    if (cannotText) numberField.current?.focus();
    if (refusedAtOpening) organisationField.current?.focus();
    if (three) organisationField.current?.focus();
    else if (refusedHere?.saved === true) countryField.current?.focus();
    if (arrival != null && nameField.current?.value === '') nameField.current.focus();
  }, [cannotText, refusedAtOpening, arrival, refusedHere, three]);

  function ask(): void {
    if (busy) return;

    if (name.trim() === '') {
      setLines({ name: 'Enter your full name.' });
      nameField.current?.focus();
      return;
    }

    after(() => void navigate(way('waiting')));
  }

  function answer(chosen: Answer): void {
    if (busy) return;
    setPressed(chosen);
    after(() => {
      setPressed(null);
      if (chosen === 'accept') {
        void navigate(way('invitation', 'joined'));
        return;
      }

      setOffer('declined');
    });
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    save(number);
  }

  function save(sent: string): void {
    if (busy || offer === 'company') return;
    setRefused(false);

    const found = detailsLines(name, founds ? organisation : null, sent, phone.code);
    setLines(found);
    const first =
      found.name != null
        ? nameField
        : found.organisation != null
          ? organisationField
          : countryLine != null
            ? countryField
            : found.number != null
              ? numberField
              : null;
    if (first != null) {
      first.current?.focus();
      return;
    }

    const landing = managed ? NO_ORGANISATION : undefined;
    after(() => {
      if (founds && terms === 'line' && refuses.current) {
        refuses.current = false;
        setLined(true);
        setRefused(true);
        return;
      }
      if (sent.trim() === '') {
        void navigate(landing ?? '/demo/today');
        return;
      }

      const refusal = noTextLine(sent, phone.code);
      setNoText(refusal);
      if (refusal != null) {
        numberField.current?.focus();
        return;
      }

      void navigate(at('phone'), {
        state: { ...flow, name, phone: fullNumber(sent, phone.code), landing },
      });
    });
  }

  return (
    <BoardPage end={<SignedInAs email={flow.email} />}>
      <Heading step={2} title="A few details">
        <p className="demo-muted">So the people you work with know who is who.</p>
        {arrival != null && (
          <Notice
            title={`Signed in with ${arrival}`}
            body={`${arrival} has already confirmed ${flow.email}, so there is no email code to enter.`}
          />
        )}
      </Heading>
      <form className="demo-form" noValidate onSubmit={submit}>
        <div className="demo-fields">
          <div className={fieldClass(lines.name != null)}>
            <label htmlFor="name">Full name</label>
            <input
              ref={nameField}
              className="demo-input"
              id="name"
              autoComplete="name"
              value={name}
              {...offField(busy)}
              aria-invalid={lines.name != null}
              aria-describedby={lines.name == null ? undefined : 'name-line'}
              onChange={(event) => setName(event.target.value)}
            />
            {lines.name != null && (
              <p className="demo-line" id="name-line">
                {lines.name}
              </p>
            )}
          </div>

          {offer === 'company' ? (
            <DomainOffer
              busy={busy}
              managed={managed}
              onAsk={ask}
              onStartOwn={() => setOffer(null)}
            />
          ) : (
            <>
              {accepted && <AcceptedInvitation />}
              {offer === 'invitation' && !accepted && (
                <WaitingInvitation
                  pressed={pressed}
                  held={busy && pressed == null}
                  onAnswer={answer}
                />
              )}
              {offer === 'declined' && (
                <p className="demo-muted" role="status">
                  You declined. {SAMPLE.inviter} will see that you said no.
                </p>
              )}

              {managed ? (
                <ManagedBanner level={3} way={false} />
              ) : accepted ? null : (
                <>
                  <div className={fieldClass(lines.organisation != null)}>
                    <label htmlFor="organisation">Organisation name</label>
                    <input
                      ref={organisationField}
                      className="demo-input"
                      id="organisation"
                      autoComplete="organization"
                      value={organisation}
                      {...offField(busy)}
                      aria-invalid={lines.organisation != null}
                      aria-describedby={
                        lines.organisation == null ? 'organisation-help' : 'organisation-line'
                      }
                      onChange={(event) => setOrganisation(event.target.value)}
                    />
                    {lines.organisation == null ? (
                      <p className="demo-help" id="organisation-help">
                        Your events belong to it. You can rename it later.
                      </p>
                    ) : (
                      <p className="demo-line" id="organisation-line">
                        {lines.organisation}
                      </p>
                    )}
                  </div>

                  <div className={fieldClass(countryLine != null)}>
                    <label htmlFor="country">Country</label>
                    <select
                      ref={countryField}
                      className="demo-input demo-select"
                      id="country"
                      value={country}
                      aria-invalid={countryLine != null}
                      aria-describedby={countryLine == null ? undefined : 'country-line'}
                      onChange={(event) => {
                        setCountry(event.target.value);
                        setChosen(true);
                        setPhone((was) => followCountry(was, event.target.value));
                        if (!phone.picked) setNoText(null);
                      }}
                    >
                      {COUNTRIES.map((each) => (
                        <option key={each.code} value={each.code}>
                          {each.name}
                        </option>
                      ))}
                    </select>
                    {countryLine != null && (
                      <NotAvailableLine id="country-line" line={countryLine} announce={chosen} />
                    )}
                  </div>
                </>
              )}

              <NumberRow
                code={phone.code}
                onCode={(code) => {
                  setPhone(pickPhoneCountry(code));
                  setNoText(null);
                }}
                number={number}
                onNumber={(typed) => {
                  setNumber(typed);
                  setNoText(null);
                }}
                line={lines.number ?? noText}
                onCarryOn={lines.number == null && noText != null ? () => save('') : undefined}
                help="How you are reached on the day if something goes wrong. If you add one, we text it a code to check it."
                optional
                numberField={numberField}
              />
              {offered === 'company' && (
                <button
                  className="link-button demo-link"
                  type="button"
                  onClick={() => setOffer('company')}
                >
                  Ask to join an organisation at {DOMAIN} instead
                </button>
              )}
            </>
          )}
        </div>

        {offer !== 'company' && (
          <div className="tf-close">
            {refused && <Refusal kind="attention">{TERMS_REFUSED}</Refusal>}
            {termsShown && <TermsLine id="terms-line" />}
            <button
              className="button button-primary demo-wide"
              type="submit"
              aria-busy={busy && pressed == null}
              aria-describedby={termsShown ? 'terms-line' : undefined}
              {...offButton(pressed != null)}
            >
              {busy && pressed == null ? 'Saving…' : 'Save and continue'}
            </button>
          </div>
        )}
      </form>
    </BoardPage>
  );
}

function DomainOffer({
  busy,
  managed,
  onAsk,
  onStartOwn,
}: {
  busy: boolean;
  managed: boolean;
  onAsk: () => void;
  onStartOwn: () => void;
}) {
  return (
    <section className="demo-offer" aria-labelledby="offer-heading">
      <div className="demo-offer-intro">
        <h2 id="offer-heading">Your organisation</h2>
        {!managed && (
          <p className="demo-muted">
            Your address is at {DOMAIN}. Ask to join your company’s organisation, or start your own.
          </p>
        )}
      </div>
      <div className="demo-offer-row">
        <Organisation
          title={`${SAMPLE.organisation} uses Soirely`}
          line="Somebody there approves you before you see anything."
        />
        <button
          className="button button-primary demo-offer-ask"
          type="button"
          aria-label={`Ask to join ${SAMPLE.organisation}`}
          aria-busy={busy}
          onClick={onAsk}
        >
          {busy ? 'Asking…' : 'Ask to join'}
        </button>
      </div>
      {managed ? (
        <ManagedBanner level={3} way={false} />
      ) : (
        <button
          className="button demo-wide"
          type="button"
          {...offButton(busy)}
          onClick={onStartOwn}
        >
          Start my own organisation
        </button>
      )}
    </section>
  );
}

function WaitingInvitation({
  pressed,
  held,
  onAnswer,
}: {
  pressed: Answer | null;
  held: boolean;
  onAnswer: (answer: Answer) => void;
}) {
  return (
    <section className="demo-offer" aria-labelledby="invitations-heading">
      <div className="demo-offer-intro">
        <h2 id="invitations-heading">Invitations</h2>
        <p className="demo-muted">
          You have an invitation waiting. Accept it to join that organisation, or start your own
          below.
        </p>
      </div>
      <div className="demo-invitation">
        <Organisation
          invited
          line={`Invitation from ${SAMPLE.inviter} · ${SAMPLE.role}`}
          until={`Works until ${SAMPLE.invitedUntil}`}
        />
        <Answers pressed={pressed} held={held} onAnswer={onAnswer} sized />
      </div>
      <OrLine words="Or start your own organisation" />
    </section>
  );
}

/** The invitation accepted on the page, as the product's `InvitationRows` leaves it: the row kept, You joined under it, and Save and continue goes there; no organisation to name. */
function AcceptedInvitation() {
  return (
    <section className="demo-offer" aria-labelledby="invitations-heading">
      <div className="demo-offer-intro">
        <h2 id="invitations-heading">Invitations</h2>
        <p className="demo-muted">You do not need to start an organisation now.</p>
      </div>
      <div className="demo-invitation">
        <Organisation
          invited
          line={`Invitation from ${SAMPLE.inviter} · ${SAMPLE.role}`}
          until={`Works until ${SAMPLE.invitedUntil}`}
        />
        <div className="invitation-row-said">
          <span className="mark mark-done" aria-hidden="true">
            ✓
          </span>
          <div className="invitation-row-joined-saying">
            <p className="invitation-row-joined">
              {`You joined ${SAMPLE.organisation} as ${SAMPLE.role}.`}
            </p>
            <p className="invitation-row-next">Save and continue takes you there.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function noTextLine(typed: string, code: string): string | null {
  const country = closedCountry(typed, code);

  return country == null ? null : NO_TEXT.signUp(country);
}

function detailsLines(
  name: string,
  organisation: string | null,
  number: string,
  code: string,
): { name?: string; organisation?: string; number?: string } {
  const numberProblem = numberLine(number, code, true);

  return {
    ...(name.trim() === '' && { name: 'Enter your full name.' }),
    ...(organisation?.trim() === '' && {
      organisation: 'Add your organisation’s name to carry on.',
    }),
    ...(numberProblem != null && { number: numberProblem }),
  };
}

function ChangeNumber({ flow }: { flow: Flow }) {
  const navigate = useNavigate();
  const [draft] = useState(() => (flow.edits === true ? sampleFields(flow.phone) : null));
  const [code, setCode] = useState<string>(draft?.country ?? SAMPLE.country);
  const [number, setNumber] = useState(draft?.number ?? '');
  const [line, setLine] = useState<string | null>(null);
  const [noText, setNoText] = useState<string | null>(null);
  const [busy, after] = useBusy();
  const numberField = useRef<HTMLInputElement>(null);
  const toCode = { to: at('phone'), state: { ...flow, edits: false } };

  useEffect(() => {
    if (draft != null) numberField.current?.focus();
  }, [draft]);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;

    const refused = numberLine(number, code, false);
    setLine(refused);
    if (refused != null) {
      numberField.current?.focus();
      return;
    }

    after(() => {
      const refusal = noTextLine(number, code);
      setNoText(refusal);
      if (refusal != null) {
        numberField.current?.focus();
        return;
      }

      void navigate(at('phone'), { state: { ...toCode.state, phone: fullNumber(number, code) } });
    });
  }

  return (
    <BoardPage end={<SignedInAs email={flow.email} />} back={toCode}>
      <Heading title="Change your mobile number">
        <p className="demo-muted">Now: {flow.phone} · not verified yet</p>
        <p className="demo-muted demo-tight">
          Your current number keeps working until the new one is verified.
        </p>
      </Heading>
      <form className="demo-form" noValidate onSubmit={submit}>
        <NumberRow
          code={code}
          onCode={(picked) => {
            setCode(picked);
            setNoText(null);
          }}
          number={number}
          onNumber={(typed) => {
            setNumber(typed);
            setNoText(null);
          }}
          line={line ?? noText}
          onCarryOn={
            line == null && noText != null
              ? () => void navigate(flow.landing ?? '/demo/today')
              : undefined
          }
          help="Choose the country code, then type the number any way you like."
          numberField={numberField}
        />
        <button className="button button-primary demo-wide" type="submit" aria-busy={busy}>
          {busy ? 'Texting a code…' : 'Text a code to this number'}
        </button>
      </form>
      <Link className="link-button demo-link" to={toCode.to} state={toCode.state}>
        Keep my current number
      </Link>
    </BoardPage>
  );
}

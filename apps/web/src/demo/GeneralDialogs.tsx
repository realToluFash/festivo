import { flushSync } from 'react-dom';
import {
  type OrganisationDetails,
  type OrganisationField,
  organisationChanges,
} from '@soirely/domain';
import { useRef, useState } from 'react';

import { Picker } from '../components/GeneralParts.tsx';
import {
  type Candidate,
  DETAILS_WORDS as W,
  DOMAIN_WORDS as D,
  DOMAINS_MOST,
  type Domain,
  type GeneralStart,
  MALFORMED_CONTACT,
  MISTYPED,
  OWNERSHIP_WORDS as O,
  PICKERS,
  type Picked,
  RETRY_MS,
  SEND_MS,
  TRY_AGAIN,
  TRANSFER_WORDS,
  type TransferProblems,
  type TransferWords,
  SHOWN_IN,
  changeCount,
  choicesOf,
  choiceName,
  deleteBody,
  detailProblems,
  discardTitle,
  domainProblem,
  domainRefusal,
  nameMatches,
  savedWords,
  transferProblems,
  transferRefusal,
} from './general.ts';
import { Glyph } from '../components/Glyph.tsx';
import { ORGANISATION as ORG } from './members.ts';
import { SAMPLE } from './rules.ts';
import { WRONG_PASSWORD } from './security.ts';
import {
  Ask,
  Chevron,
  Choices,
  Dialog,
  Field,
  Head,
  Mark,
  Note,
  RowWords,
  TextAction,
} from '../components/SettingsParts.tsx';
import { useRefusalInView } from '../stepFocus.ts';
import { useLater } from '../useLater.ts';
import { ZonePicker } from './ZonePicker.tsx';
import { changeLine } from './notAvailable.ts';
import { NotAvailableLine } from '../components/NotAvailableLine.tsx';

function focusSoon(find: () => HTMLElement | null | undefined, tries = 5): void {
  window.requestAnimationFrame(() => {
    const to = find();
    if (to == null) return;
    if (to.closest('[inert]') == null) to.focus();
    else if (tries > 0) focusSoon(find, tries - 1);
  });
}

function without<K extends string>(
  problems: Partial<Record<K, string>>,
  field: K,
): Partial<Record<K, string>> {
  const { [field]: _gone, ...rest } = problems;
  return rest as Partial<Record<K, string>>;
}

const DEFAULTS: readonly Picked[] = ['currency', 'timezone'];

/** The details on a dialog of their own; a picker's list opens over it, in the same 540, and comes back on a pick. */
export function DetailsDialog({
  saved,
  opening,
  onClose,
  onSaved,
}: {
  saved: OrganisationDetails;
  opening: GeneralStart | null;
  onClose: () => void;
  onSaved: (details: OrganisationDetails, words: string) => void;
}) {
  const later = useLater();
  const contactWrong = opening?.contactWrong ?? false;
  const [values, setValues] = useState<OrganisationDetails>(() => ({
    ...saved,
    countryCode: opening?.country?.chosen ?? saved.countryCode,
    contactAddress: contactWrong ? MALFORMED_CONTACT : saved.contactAddress,
  }));
  const [countryChosen, setCountryChosen] = useState(false);
  const countryLine = changeLine(saved.countryCode, values.countryCode);
  const [errors, setErrors] = useState<Partial<Record<OrganisationField, string>>>(() =>
    contactWrong ? { contactAddress: W.contactInvalid } : {},
  );
  const [picking, setPicking] = useState<Picked | null>(opening?.picking ?? null);
  const [zoneStart, setZoneStart] = useState(opening?.zone ?? null);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const contactRef = useRef<HTMLInputElement>(null);
  const countryRef = useRef<HTMLButtonElement>(null);
  const none = useRef<HTMLElement>(null);
  const rows = useRef<Partial<Record<Picked, HTMLButtonElement | null>>>({});
  const changes = changeCount(saved, values);

  function typed(field: 'name' | 'contactAddress', value: string): void {
    setValues((now) => ({ ...now, [field]: value }));
    setErrors((now) => without(now, field));
  }

  function save(): void {
    if (saving) return;
    const found = detailProblems(values);
    setErrors(found);
    if (found.name != null) return nameRef.current?.focus();
    if (countryLine != null) return countryRef.current?.focus();
    if (found.contactAddress != null) return contactRef.current?.focus();

    setSaving(true);
    later(SEND_MS, () =>
      onSaved(
        { ...saved, ...organisationChanges(saved, values) },
        savedWords(values.locale, saved.locale),
      ),
    );
  }

  function back(field: Picked, code?: string): void {
    setPicking(null);
    setZoneStart(null);
    if (code != null) setValues((now) => ({ ...now, [field]: code }));
    if (code != null && field === 'countryCode') setCountryChosen(true);
    focusSoon(() => rows.current[field]);
  }

  const pickerRow = (field: Picked, line: string | null = null) => {
    const chosen = choiceName(field, values[field]);

    return (
      <button
        ref={(row) => {
          rows.current[field] = row;
          if (field === 'countryCode') countryRef.current = row;
        }}
        type="button"
        className={line == null ? 'desk-row is-plain' : 'desk-row is-plain is-wrong'}
        aria-label={`${W[field]}, ${chosen}`}
        aria-describedby={line == null ? undefined : 'country-not-available'}
        onClick={() => setPicking(field)}
      >
        <RowWords title={chosen} lines={[W[field]]} />
        <Chevron />
      </button>
    );
  };

  return (
    <>
      <Dialog
        title={W.editTitle}
        verb={saving ? W.saving : W.save}
        on={changes > 0 && !saving}
        first={contactWrong ? contactRef : opening?.country?.pressed === true ? countryRef : none}
        onDismiss={() => (changes > 0 ? setAsking(true) : onClose())}
        onConfirm={save}
      >
        <div className="desk-fields">
          <Field
            label={W.name}
            value={values.name}
            autoComplete="organization"
            inputRef={nameRef}
            error={errors.name ?? null}
            onChange={(value) => typed('name', value)}
          />
          <div>
            {pickerRow('countryCode', countryLine)}
            {countryLine != null && (
              <NotAvailableLine
                id="country-not-available"
                line={countryLine}
                announce={countryChosen}
              />
            )}
          </div>
          <Field
            label={W.contactAddress}
            value={values.contactAddress}
            inputMode="email"
            autoComplete="email"
            inputRef={contactRef}
            error={errors.contactAddress ?? null}
            onChange={(value) => typed('contactAddress', value)}
          />
        </div>
        <div className="desk-group-in">
          <Head title={W.defaults} level={3} />
          <ul className="desk-rows">
            {DEFAULTS.map((field) => (
              <li key={field}>{pickerRow(field)}</li>
            ))}
          </ul>
          <p className="desk-note">{W.defaultsNote}</p>
        </div>
        <div className="desk-group-in">
          <Head title={W.invitations} level={3} />
          {pickerRow('locale')}
          <p className="desk-note">{W.languageHint}</p>
        </div>
      </Dialog>
      {picking === 'timezone' && (
        <ZonePicker
          back={W.editTitle}
          value={values.timezone}
          language={zoneStart?.language}
          startTyped={zoneStart?.typed}
          onBack={() => back('timezone')}
          onChoose={(code) => back('timezone', code)}
        />
      )}
      {picking != null && picking !== 'timezone' && (
        <Picker
          back={W.editTitle}
          title={W[picking]}
          search={PICKERS[picking].search}
          choices={choicesOf(picking)}
          locale={SHOWN_IN}
          value={values[picking]}
          onBack={() => back(picking)}
          onChoose={(code) => back(picking, code)}
        />
      )}
      {asking && (
        <Ask
          title={discardTitle(changes)}
          line={W.discardLine}
          keep="Keep editing"
          go="Discard"
          onKeep={() => setAsking(false)}
          onGo={onClose}
        />
      )}
    </>
  );
}

export function AddDomainDialog({
  listed,
  onClose,
  onAdded,
}: {
  listed: readonly Domain[];
  onClose: () => void;
  onAdded: (typed: string) => void;
}) {
  const later = useLater();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  function add(): void {
    if (busy) return;
    const problem = domainProblem(typed);
    setError(problem);
    if (problem != null) return input.current?.focus();

    setBusy(true);
    later(SEND_MS, () => {
      setBusy(false);
      const refusal = domainRefusal(typed, listed);
      if (refusal == null) return onAdded(typed);
      setError(refusal);
      input.current?.focus();
    });
  }

  return (
    <>
      <Dialog
        title={D.addTitle}
        verb={D.addVerb}
        on={typed.trim() !== '' && !busy}
        first={input}
        onDismiss={() => (typed.trim() === '' ? onClose() : setAsking(true))}
        onConfirm={add}
      >
        <div className="desk-fields">
          <Field
            label={D.field}
            value={typed}
            help={D.help(SAMPLE.email, DOMAINS_MOST)}
            error={error}
            inputRef={input}
            autoComplete="off"
            onChange={(value) => {
              setTyped(value);
              if (error != null && domainProblem(value) == null) setError(null);
            }}
          />
        </div>
      </Dialog>
      {asking && (
        <Ask
          title="Discard your change?"
          line="No domain is added."
          keep="Keep editing"
          go="Discard"
          onKeep={() => setAsking(false)}
          onGo={onClose}
        />
      )}
    </>
  );
}

/** Who becomes the owner, then the password and, as the owner has two-factor, a code; who is emailed last. */
export function TransferDialog({
  picked,
  wrong = false,
  candidates,
  words: W = TRANSFER_WORDS,
  onClose,
  onDone,
}: {
  picked: boolean;
  /** Opens on an owner picked and a wrong password sent. */
  wrong?: boolean;
  candidates: readonly Candidate[];
  words?: TransferWords;
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const later = useLater();
  const [opening] = useState(() => ({
    owner: picked || wrong ? (candidates[0]?.name ?? null) : null,
    password: picked ? SAMPLE.password : wrong ? WRONG_PASSWORD : '',
    code: picked ? SAMPLE.authenticator : '',
  }));
  const [owner, setOwner] = useState(opening.owner);
  const [password, setPassword] = useState(opening.password);
  const [code, setCode] = useState(opening.code);
  const [codeAsked, setCodeAsked] = useState(picked);
  const [problems, setProblems] = useState<TransferProblems>(() =>
    wrong ? { password: W.passwordWrong } : {},
  );
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  useRefusalInView(passwordRef, problems.password);
  const changes = [
    owner !== opening.owner,
    password !== opening.password,
    code !== opening.code,
  ].filter(Boolean).length;

  function land(found: TransferProblems): void {
    setProblems(found);
    if (found.owner != null) group.current?.querySelector('input')?.focus();
    else if (found.password != null) passwordRef.current?.focus();
    else if (found.code != null) codeRef.current?.focus();
  }

  function transfer(): void {
    if (busy) return;
    const found = transferProblems(owner, password, codeAsked ? code : null, W);
    land(found);
    if (owner == null || Object.keys(found).length > 0) return;

    setBusy(true);
    later(SEND_MS, () => {
      setBusy(false);
      const refused = transferRefusal(password, codeAsked ? code : null, W);
      if (refused === 'codeAsked') {
        flushSync(() => setCodeAsked(true));
        return codeRef.current?.focus();
      }
      if (Object.keys(refused).length === 0) return onDone(owner);
      land(refused);
    });
  }

  return (
    <>
      <Dialog
        title={W.transfer}
        verb={W.transferVerb}
        on={!busy}
        first={wrong ? passwordRef : undefined}
        onDismiss={() => (changes > 0 ? setAsking(true) : onClose())}
        onConfirm={transfer}
      >
        <Note>{W.transferBody}</Note>
        <div ref={group} className="desk-group-in">
          <Head title={W.newOwner} level={3} />
          {problems.owner != null && (
            <p className="desk-error" role="alert">
              <Glyph name="alert" size={15} weight={2.2} />
              {problems.owner}
            </p>
          )}
          <Choices
            legend={W.newOwner}
            hideLegend
            choices={candidates.map((one) => ({ name: one.name, line: W.role(one.role) }))}
            picked={owner ?? ''}
            onPick={(name) => {
              setOwner(name);
              setProblems((now) => without(now, 'owner'));
            }}
          />
        </div>
        <div className="desk-fields">
          <Field
            label={W.password}
            value={password}
            secret
            autoComplete="current-password"
            help={W.passwordWhy}
            error={problems.password ?? null}
            inputRef={passwordRef}
            onChange={(value) => {
              setPassword(value);
              setProblems((now) => without(now, 'password'));
            }}
          />
          {codeAsked && (
            <Field
              label={W.code}
              value={code}
              autoComplete="one-time-code"
              help={W.codeHelp}
              error={problems.code ?? null}
              inputRef={codeRef}
              onChange={(value) => {
                setCode(value);
                setProblems((now) => without(now, 'code'));
              }}
            />
          )}
        </div>
        <Note>{W.bothEmailed(owner ?? W.theNewOwner)}</Note>
      </Dialog>
      {asking && (
        <Ask
          title={W.discardTitle(changes)}
          line={W.discardLine}
          keep={W.keepEditing}
          go={W.discard}
          onKeep={() => setAsking(false)}
          onGo={onClose}
        />
      )}
    </>
  );
}

export function DeleteDialog({
  locale,
  mistyped,
  counted,
  onlyOwner = false,
  organisation = ORG,
  counts: held,
  onClose,
  onDeleted,
}: {
  locale: string;
  mistyped: boolean;
  counted: boolean;
  /** sc-206806: with no other owner, deleting their own account afterwards ends support's restore. */
  onlyOwner?: boolean;
  /** Another organisation than the demo's own, from Delete your account. */
  organisation?: string;
  counts?: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const later = useLater();
  const [now] = useState(() => new Date());
  const [typed, setTyped] = useState(mistyped ? MISTYPED : '');
  const [mismatch, setMismatch] = useState<string | null>(mistyped ? O.deleteMismatch : null);
  const [counts, setCounts] = useState<'counted' | 'counting' | 'uncounted'>(
    counted ? 'counted' : 'uncounted',
  );
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const matches = nameMatches(typed, organisation);
  const named = (words: string) => words.replaceAll(ORG, organisation);

  return (
    <Dialog
      title={named(O.deleteTitle)}
      verb={O.deleteVerb}
      red
      on={matches && !busy}
      first={input}
      onDismiss={onClose}
      onConfirm={() => {
        if (busy || !matches) return;
        setBusy(true);
        onDeleted();
      }}
    >
      <div className="desk-group-in">
        <Head title={O.deleteWarningTitle} level={3} />
        {counts === 'counted' && (
          <p className="desk-line is-ink">{deleteBody(now, locale, held)}</p>
        )}
        {counts === 'counting' && (
          <p className="desk-line" role="status">
            {O.deleteCounting}
          </p>
        )}
        {counts === 'uncounted' && (
          <div className="desk-red" role="alert">
            <p className="desk-line is-ink">{O.deleteUncounted}</p>
            <TextAction
              label={TRY_AGAIN}
              onClick={() => {
                setCounts('counting');
                later(RETRY_MS, () => setCounts('counted'));
              }}
            />
          </div>
        )}
        {onlyOwner && (
          <p className="desk-line is-ink">
            {O.restoreNeeds} <strong>{O.restoreOnly}</strong>
          </p>
        )}
      </div>
      <div className="general-typed">
        <Field
          label={named(O.deleteType)}
          value={typed}
          {...(matches ? {} : { help: O.deleteExactly })}
          error={mismatch}
          inputRef={input}
          autoComplete="off"
          onChange={(value) => {
            setTyped(value);
            if (nameMatches(value, organisation)) setMismatch(null);
          }}
        />
        <div role="status">
          {matches && (
            <p className="desk-help general-matches">
              <Mark kind="yes" />
              {O.deleteMatches}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}

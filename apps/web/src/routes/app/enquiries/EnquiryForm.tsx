import {
  ApiError,
  ENQUIRY_REACHES,
  ENQUIRY_SOURCES,
  type Enquiry,
  type EnquiryPerson,
  type Membership,
} from '@soirely/api-client';
import {
  CURRENCY_CODES,
  ENQUIRY_NOTE_MOST,
  EVENT_TYPES,
  type EnquiryField,
  type EnquiryProblem,
  callingCode,
  countryChoices,
  enquiryFieldOf,
  enquiryLength,
  enquiryPhone,
  enquiryProblems,
  enquiryToday,
  neverReached,
} from '@soirely/domain';
import {
  type FormEvent,
  type InputHTMLAttributes,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../../api.ts';
import { EditText, Quiet } from '../../../components/EventPageParts.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { TextAction } from '../../../components/SettingsParts.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { offField } from '../../../offField.ts';
import { codeChoice } from '../../../phoneProblem.ts';
import { useSession } from '../../../session.ts';
import {
  type FormTyped,
  type Said,
  type Shown,
  counts,
  sameClientWords,
  shownOf,
} from './enquiryForm.ts';
import { problemWords } from './enquiryWords.ts';

type Dupes = Record<'phone' | 'email', Said | null>;

const NO_DUPES: Dupes = { phone: null, email: null };

/** New enquiry and Edit (sc-31226). Save stays enabled; pressed with a wrong value it sends nothing, says what is wrong on each field and moves focus to the first. */
export function EnquiryForm({
  organisation,
  start,
  was,
  manages,
  onSave,
  onCancel,
}: {
  organisation: Membership;
  start: FormTyped;
  was: Enquiry | null;
  manages: boolean;
  onSave: (typed: FormTyped) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const locale = currentLocale();
  const savedDate = was?.date ?? null;
  const except = was?.id ?? null;
  const editing = was != null;
  const [typed, setTyped] = useState(start);
  const [tried, setTried] = useState(false);
  const [shown, setShown] = useState<Shown>({});
  const [dupes, setDupes] = useState<Dupes>(NO_DUPES);
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [target, setTarget] = useState<{ field: EnquiryField } | null>(null);
  const [assignees, setAssignees] = useState<EnquiryPerson[] | null>(null);
  const id = useId();
  const refs: Record<EnquiryField, RefObject<HTMLElement | null>> = {
    clientName: useRef<HTMLInputElement>(null),
    phone: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    mind: useRef<HTMLTextAreaElement>(null),
    date: useRef<HTMLInputElement>(null),
    guests: useRef<HTMLInputElement>(null),
    where: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null),
    currency: useRef<HTMLSelectElement>(null),
  };
  const refsNow = useRef(refs);
  const today = enquiryToday(session.timezone);

  useEffect(() => {
    if (target != null) refsNow.current[target.field].current?.focus();
  }, [target]);

  useEffect(() => {
    if (!manages) return undefined;
    let current = true;
    api.enquiryAssignees(organisation.id).then(
      (people) => {
        if (!current) return;
        setAssignees(people);
        const you = people.find((one) => one.you)?.membershipId ?? null;
        if (!editing && you != null)
          setTyped((now) => (now.assignedTo == null ? { ...now, assignedTo: you } : now));
      },
      () => current && setAssignees([]),
    );

    return () => {
      current = false;
    };
  }, [manages, editing, organisation.id]);

  const words = (problem: EnquiryProblem) => problemWords(problem, typed, locale, t);
  const problemsNow = (after: FormTyped) =>
    shownOf(enquiryProblems(after, today, savedDate), (problem) =>
      problemWords(problem, after, locale, t),
    );

  function change(next: Partial<FormTyped>): void {
    if (saving) return;
    const after = { ...typed, ...next };
    setTyped(after);
    setShown((now) => {
      const all = problemsNow(after);
      const kept: Shown = {};
      for (const field of Object.keys(now) as EnquiryField[]) {
        const problem = all[field];
        if (problem != null) kept[field] = problem;
      }

      return kept;
    });
  }

  function askSameClient(by: 'phone' | 'email'): void {
    const phone = by === 'phone' ? enquiryPhone(typed.phone, typed.country) : null;
    const email = by === 'email' ? typed.email.trim() : '';
    if (by === 'phone' ? phone == null : email === '') {
      setDupes((now) => ({ ...now, [by]: null }));
      return;
    }
    api
      .sameClient(organisation.id, {
        phoneNumber: phone,
        phoneCountryCode: phone == null ? null : typed.country,
        email: by === 'email' ? email : null,
        except,
      })
      .then(
        (match) =>
          setDupes((now) => ({
            ...now,
            [by]: match == null ? null : sameClientWords(match, t),
          })),
        () => undefined,
      );
  }

  function leave(fields: readonly EnquiryField[], by?: 'phone' | 'email'): void {
    if (by != null) askSameClient(by);
    if (!tried) return;
    const all = problemsNow(typed);
    setShown((now) => {
      const next = { ...now };
      for (const field of fields) {
        const problem = all[field];
        if (problem == null) delete next[field];
        else next[field] = problem;
      }

      return next;
    });
  }

  async function save(submit?: FormEvent): Promise<void> {
    submit?.preventDefault();
    if (saving) return;
    setTried(true);
    const problems = enquiryProblems(typed, today, savedDate);
    setShown(shownOf(problems, words));
    const first = problems[0]?.field ?? null;
    if (first != null) {
      setTarget({ field: first });
      return;
    }
    setOffline(false);
    setFailed(false);
    setSaving(true);
    try {
      await onSave(typed);
    } catch (error) {
      setSaving(false);
      if (neverReached(error)) {
        setOffline(true);
        return;
      }
      if (error instanceof ApiError && error.status === 422) {
        const refused: Shown = {};
        for (const violation of error.problem.violations ?? []) {
          const field = enquiryFieldOf(violation.propertyPath);
          if (field != null) refused[field] ??= violation.message;
        }
        const firstRefused = (Object.keys(refusedOrder(refused)) as EnquiryField[])[0];
        if (firstRefused != null) {
          setShown(refused);
          setTarget({ field: firstRefused });
          return;
        }
      }
      setFailed(true);
    }
  }

  const off = offField(saving);
  const contactWrong = shown.phone != null && typed.phone.trim() === '';
  const emailId = `${id}-email`;
  const told = (...ids: (string | false | null | undefined)[]) =>
    ids.filter(Boolean).join(' ') || undefined;

  return (
    <form
      className="ev-new-form enq-form"
      noValidate
      aria-busy={saving}
      onSubmit={(event) => void save(event)}
    >
      {(offline || failed) && (
        <div className="notice notice-attention" role="alert">
          <span className="mark mark-attention" aria-hidden="true">
            !
          </span>
          <div className="notice-body">
            <p>{offline ? t('enquiries.form.noConnection') : t('enquiries.form.failed')}</p>
            <button type="button" className="button" onClick={() => void save()}>
              {t('enquiries.tryAgain')}
            </button>
          </div>
        </div>
      )}
      <div className="ev-new-fields">
        <EditText
          id={`${id}-client`}
          label={t('enquiries.form.name')}
          value={typed.clientName}
          error={shown.clientName ?? null}
          inputRef={refs.clientName as RefObject<HTMLInputElement | null>}
          input={{
            ...off,
            autoComplete: 'off',
            spellCheck: false,
            onBlur: () => leave(['clientName']),
          }}
          onChange={(clientName) => change({ clientName })}
        />
        <PhoneField
          id={`${id}-phone`}
          typed={typed}
          error={contactWrong ? null : (shown.phone ?? null)}
          wrong={contactWrong}
          describedBy={told(contactWrong && `${emailId}-error`, `${emailId}-help`)}
          busy={saving}
          inputRef={refs.phone as RefObject<HTMLInputElement | null>}
          onChange={change}
          onLeave={() => leave(['phone'], 'phone')}
        />
        {dupes.phone != null && <Duplicate said={dupes.phone} />}
        <EditText
          id={emailId}
          label={t('enquiries.form.email')}
          value={typed.email}
          help={t('enquiries.form.contactHint')}
          error={shown.email ?? (contactWrong ? (shown.phone ?? null) : null)}
          inputRef={refs.email as RefObject<HTMLInputElement | null>}
          input={{
            ...off,
            type: 'email',
            autoComplete: 'off',
            spellCheck: false,
            onBlur: () => leave(['email', 'phone'], 'email'),
          }}
          onChange={(email) => change({ email })}
        />
        {dupes.email != null && <Duplicate said={dupes.email} />}
        {!editing && (
          <MindField
            id={`${id}-mind`}
            value={typed.mind}
            error={shown.mind ?? null}
            busy={saving}
            areaRef={refs.mind as RefObject<HTMLTextAreaElement | null>}
            onChange={(mind) => change({ mind })}
            onLeave={() => leave(['mind'])}
          />
        )}
      </div>

      <section className="desk-block ev-new-block enq-about" aria-labelledby={`${id}-about`}>
        <div className="enq-divider">
          <h2 id={`${id}-about`}>{t('enquiries.form.aboutHeading')}</h2>
          <p className="desk-help">{t('enquiries.form.aboutLine')}</p>
        </div>
        <div className="ev-new-fields">
          <Chips
            legend={t('enquiries.form.bestWay')}
            choices={ENQUIRY_REACHES.map((one) => [one, t(`enquiries.bestWays.${one}`)] as const)}
            picked={typed.bestWay}
            busy={saving}
            onPick={(bestWay) => change({ bestWay })}
          />
          <PlainSelect
            id={`${id}-type`}
            label={t('enquiries.form.type')}
            optional
            value={typed.eventType}
            choices={[
              ['', t('enquiries.form.notGiven')],
              ...EVENT_TYPES.map((one) => [one, t(`eventTypes.${one}`)] as const),
            ]}
            busy={saving}
            onChange={(eventType) => change({ eventType })}
          />
          <OneField
            id={`${id}-date`}
            label={t('enquiries.form.date')}
            error={shown.date ?? null}
            inputRef={refs.date as RefObject<HTMLInputElement | null>}
            input={{
              type: 'date',
              value: typed.date,
              ...off,
              onChange: (event) => change({ date: event.target.value }),
              onBlur: () => leave(['date']),
            }}
          />
          <OneField
            id={`${id}-guests`}
            label={t('enquiries.form.guests')}
            error={shown.guests ?? null}
            inputRef={refs.guests as RefObject<HTMLInputElement | null>}
            input={{
              type: 'text',
              inputMode: 'numeric',
              value: typed.guests,
              ...off,
              onChange: (event) => change({ guests: event.target.value }),
              onBlur: () => leave(['guests']),
            }}
          />
          <EditText
            id={`${id}-where`}
            label={t('enquiries.form.where')}
            optional
            value={typed.where}
            help={t('enquiries.form.whereHint')}
            error={shown.where ?? null}
            inputRef={refs.where as RefObject<HTMLInputElement | null>}
            input={{ ...off, onBlur: () => leave(['where']) }}
            onChange={(where) => change({ where })}
          />
          <BudgetField
            id={`${id}-budget`}
            typed={typed}
            error={shown.amount ?? shown.currency ?? null}
            amountWrong={shown.amount != null}
            currencyWrong={shown.currency != null}
            busy={saving}
            amountRef={refs.amount as RefObject<HTMLInputElement | null>}
            currencyRef={refs.currency as RefObject<HTMLSelectElement | null>}
            onChange={change}
            onLeave={() => leave(['amount', 'currency'])}
          />
          <Chips
            legend={t('enquiries.form.foundVia')}
            choices={ENQUIRY_SOURCES.map((one) => [one, t(`enquiries.sources.${one}`)] as const)}
            picked={typed.foundVia}
            busy={saving}
            onPick={(foundVia) => change({ foundVia })}
          />
          {manages && !editing && (
            <AssignedSelect
              id={`${id}-assigned`}
              value={typed.assignedTo}
              people={assignees}
              busy={saving}
              onChange={(assignedTo) => change({ assignedTo })}
            />
          )}
        </div>
      </section>

      <div className="enq-foot">
        <button type="submit" className="button button-primary" aria-disabled={saving || undefined}>
          {saving
            ? t('enquiries.form.saving')
            : editing
              ? t('enquiries.form.saveChanges')
              : t('enquiries.form.save')}
        </button>
        {!saving && <TextAction label={t('enquiries.form.cancel')} onClick={onCancel} />}
      </div>
    </form>
  );
}

/** The refused fields in focus order. */
function refusedOrder(refused: Shown): Shown {
  const order: EnquiryField[] = [
    'clientName',
    'phone',
    'email',
    'mind',
    'date',
    'guests',
    'where',
    'amount',
    'currency',
  ];
  const ordered: Shown = {};
  for (const field of order) if (refused[field] != null) ordered[field] = refused[field];

  return ordered;
}

/** Assigned to: the organisation's active members, the viewer first as "{name} (you)". */
export function AssignedSelect({
  id,
  value,
  people,
  busy = false,
  unseenLabel = false,
  onChange,
}: {
  id: string;
  value: string | null;
  people: readonly EnquiryPerson[] | null;
  busy?: boolean;
  unseenLabel?: boolean;
  onChange: (membershipId: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <PlainSelect
      id={id}
      label={t('enquiries.form.assignedTo')}
      value={value ?? ''}
      placeholder={value == null ? t('enquiries.notAssigned') : undefined}
      choices={(people ?? []).map((one) => [
        one.membershipId,
        one.you ? t('enquiries.form.you', { name: one.name }) : one.name,
      ])}
      busy={busy || people == null}
      unseenLabel={unseenLabel}
      onChange={onChange}
    />
  );
}

function Duplicate({ said: words }: { said: Said }) {
  const { t } = useTranslation();

  return (
    <Quiet
      action={
        words.to != null && (
          <Link className="desk-text" to={words.to}>
            {t('enquiries.form.openIt')}
          </Link>
        )
      }
    >
      {words.line}
    </Quiet>
  );
}

function FieldWords({ id, error }: { id: string; error: string | null }) {
  return (
    error != null && (
      <p id={`${id}-error`} className="desk-error">
        <Glyph name="alert" size={15} weight={2.2} />
        {error}
      </p>
    )
  );
}

function Optional() {
  const { t } = useTranslation();

  return <span className="ev-optional">{t('enquiries.form.optional')}</span>;
}

function PhoneField({
  id,
  typed,
  error,
  wrong,
  describedBy,
  busy,
  inputRef,
  onChange,
  onLeave,
}: {
  id: string;
  typed: FormTyped;
  error: string | null;
  wrong: boolean;
  describedBy: string | undefined;
  busy: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (next: Partial<FormTyped>) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );
  const bad = error != null || wrong;

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {t('enquiries.form.phone')}
      </label>
      <div className="enq-phone">
        <label htmlFor={`${id}-code`} className="desk-unseen">
          {t('enquiries.form.code')}
        </label>
        <div className="desk-box ev-select enq-code">
          <select
            id={`${id}-code`}
            value={typed.country}
            aria-disabled={busy || undefined}
            onChange={(event) => !busy && onChange({ country: event.target.value })}
            onBlur={onLeave}
          >
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {codeChoice(code, name)}
              </option>
            ))}
          </select>
          <Glyph name="chevdown" size={18} weight={2.3} />
        </div>
        <div className={bad ? 'desk-box is-wrong' : 'desk-box'}>
          <input
            ref={inputRef}
            id={id}
            type="tel"
            autoComplete="off"
            value={typed.phone}
            {...offField(busy)}
            aria-invalid={bad}
            aria-describedby={[error == null ? null : `${id}-error`, describedBy]
              .filter(Boolean)
              .join(' ')}
            onChange={(event) => onChange({ phone: event.target.value })}
            onBlur={onLeave}
          />
        </div>
      </div>
      <FieldWords id={id} error={error} />
    </div>
  );
}

export function NoteCounter({ id, length }: { id: string; length: number }) {
  const { t } = useTranslation();

  return (
    <p id={id} className={length > ENQUIRY_NOTE_MOST ? 'desk-help is-over' : 'desk-help'}>
      {t('enquiries.form.counter', { length, most: ENQUIRY_NOTE_MOST })}
    </p>
  );
}

function MindField({
  id,
  value,
  error,
  busy,
  areaRef,
  onChange,
  onLeave,
}: {
  id: string;
  value: string;
  error: string | null;
  busy: boolean;
  areaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const length = enquiryLength(value);
  const counting = counts(length);

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {t('enquiries.form.mind')}
        <Optional />
      </label>
      <div className={error == null ? 'desk-box ev-note-box' : 'desk-box ev-note-box is-wrong'}>
        <textarea
          ref={areaRef}
          id={id}
          rows={4}
          value={value}
          {...offField(busy)}
          aria-invalid={error != null}
          aria-describedby={[
            error == null ? null : `${id}-error`,
            counting ? `${id}-count` : null,
            `${id}-help`,
          ]
            .filter(Boolean)
            .join(' ')}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onLeave}
        />
      </div>
      <FieldWords id={id} error={error} />
      <div className="enq-help-row">
        <p id={`${id}-help`} className="desk-help">
          {t('enquiries.form.mindHint')}
        </p>
        {counting && <NoteCounter id={`${id}-count`} length={length} />}
      </div>
    </div>
  );
}

function OneField({
  id,
  label,
  error,
  inputRef,
  input,
}: {
  id: string;
  label: string;
  error: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
  input: InputHTMLAttributes<HTMLInputElement>;
}) {
  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
        <Optional />
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          ref={inputRef}
          id={id}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          {...input}
        />
      </div>
      <FieldWords id={id} error={error} />
    </div>
  );
}

function PlainSelect({
  id,
  label,
  optional = false,
  value,
  placeholder,
  choices,
  busy = false,
  unseenLabel = false,
  onChange,
}: {
  id: string;
  label: string;
  unseenLabel?: boolean;
  optional?: boolean;
  value: string;
  placeholder?: string | undefined;
  choices: readonly (readonly [string, string])[];
  busy?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="desk-field">
      <label htmlFor={id} className={unseenLabel ? 'desk-unseen' : 'desk-label'}>
        {label}
        {optional && <Optional />}
      </label>
      <div className="desk-box ev-select">
        <select
          id={id}
          value={value}
          aria-disabled={busy || undefined}
          className={value === '' ? 'is-empty' : undefined}
          onChange={(event) => !busy && onChange(event.target.value)}
        >
          {placeholder != null && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {choices.map(([one, words]) => (
            <option key={one} value={one}>
              {words}
            </option>
          ))}
        </select>
        <Glyph name="chevdown" size={18} weight={2.3} />
      </div>
    </div>
  );
}

function Chips<T extends string>({
  legend,
  choices,
  picked,
  busy,
  onPick,
}: {
  legend: string;
  choices: readonly (readonly [T, string])[];
  picked: T | null;
  busy: boolean;
  onPick: (one: T | null) => void;
}) {
  return (
    <fieldset className="enq-chips-set">
      <legend className="desk-label">
        {legend}
        <Optional />
      </legend>
      <div className="enq-chips">
        {choices.map(([one, words]) => (
          <button
            key={one}
            type="button"
            className="enq-chip"
            aria-pressed={one === picked}
            aria-disabled={busy || undefined}
            onClick={() => !busy && onPick(one === picked ? null : one)}
          >
            {one === picked && <Glyph name="tick" size={14} weight={2.6} />}
            {words}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function BudgetField({
  id,
  typed,
  error,
  amountWrong,
  currencyWrong,
  busy,
  amountRef,
  currencyRef,
  onChange,
  onLeave,
}: {
  id: string;
  typed: FormTyped;
  error: string | null;
  amountWrong: boolean;
  currencyWrong: boolean;
  busy: boolean;
  amountRef: RefObject<HTMLInputElement | null>;
  currencyRef: RefObject<HTMLSelectElement | null>;
  onChange: (next: Partial<FormTyped>) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const currencies = useMemo(() => [...CURRENCY_CODES].sort((a, b) => a.localeCompare(b)), []);
  const said = error == null ? undefined : `${id}-error`;

  return (
    <fieldset className="enq-budget">
      <legend className="desk-label">
        {t('enquiries.form.budget')}
        <Optional />
      </legend>
      <div className="enq-pair">
        <label htmlFor={`${id}-amount`} className="desk-unseen">
          {t('enquiries.form.amount')}
        </label>
        <div className={amountWrong ? 'desk-box is-wrong' : 'desk-box'}>
          <input
            ref={amountRef}
            id={`${id}-amount`}
            type="text"
            inputMode="decimal"
            className="enq-amount"
            value={typed.amount}
            {...offField(busy)}
            aria-invalid={amountWrong}
            aria-describedby={amountWrong ? said : undefined}
            onChange={(event) => onChange({ amount: event.target.value })}
            onBlur={onLeave}
          />
        </div>
        <label htmlFor={`${id}-currency`} className="desk-unseen">
          {t('enquiries.form.currency')}
        </label>
        <div
          className={
            currencyWrong
              ? 'desk-box ev-select enq-currency is-wrong'
              : 'desk-box ev-select enq-currency'
          }
        >
          <select
            ref={currencyRef}
            id={`${id}-currency`}
            value={typed.currency}
            aria-disabled={busy || undefined}
            aria-invalid={currencyWrong}
            aria-describedby={currencyWrong ? said : undefined}
            onChange={(event) => !busy && onChange({ currency: event.target.value })}
            onBlur={onLeave}
          >
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <Glyph name="chevdown" size={18} weight={2.3} />
        </div>
      </div>
      <FieldWords id={id} error={error} />
    </fieldset>
  );
}

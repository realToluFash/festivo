import {
  GREET_AS_MAXIMUM,
  LOCALES,
  MOST_COMPANIONS,
  callingCode,
  countryChoices,
  greetAsLength,
  namedCount,
  ownLanguageName,
  placesTo,
} from '@soirely/domain';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import '../../../components/GeneralParts.css';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import { codeChoice } from '../../../phoneProblem.ts';

export function CompanionField({
  at,
  name,
  host,
  label,
  placeholder,
  error,
  arrived = false,
  refusal,
  onChange,
  onRemove,
}: {
  at: number;
  name: string;
  host: string;
  label: string;
  placeholder: string;
  error: string | undefined;
  arrived?: boolean;
  /** sc-5223's refusal of this Remove, shown under it. */
  refusal?: string | undefined;
  onChange: (name: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const remove =
    name.trim() !== ''
      ? t('guestList.removeNamed', { name: name.trim() })
      : host === ''
        ? t('guestList.removeNamed', { name: label })
        : at === 0
          ? t('guestList.removeCompanionOf', { host })
          : t('guestList.removeCompanionOfNth', { host, nth: at + 1 });
  const told = [arrived ? `${id}-stays` : null, error == null ? null : `${id}-error`]
    .filter((one) => one != null)
    .join(' ');

  return (
    <div className="gs-companion-field">
      <div className="gs-companion">
        <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            type="text"
            value={name}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            data-focus={`companion-${at}`}
            aria-label={label}
            aria-invalid={error != null}
            aria-describedby={told === '' ? undefined : told}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
        {!arrived && (
          <button
            type="button"
            className="desk-text gs-remove"
            aria-label={remove}
            data-focus={`remove-${at}`}
            aria-describedby={refusal == null ? undefined : `${id}-refusal`}
            onClick={onRemove}
          >
            {t('guestList.remove')}
          </button>
        )}
      </div>
      {arrived && (
        <p id={`${id}-stays`} className="gs-stays">
          <Glyph name="tick" size={16} weight={2.6} />
          {t('guestList.companionStays', { name: name.trim() === '' ? placeholder : name.trim() })}
        </p>
      )}
      {error != null && <FieldWrong id={`${id}-error`}>{error}</FieldWrong>}
      {refusal != null && <FieldWrong id={`${id}-refusal`}>{refusal}</FieldWrong>}
    </div>
  );
}

/** sc-3779's Places for companions, at the top of Companions: minus takes unnamed, unarrived places only, and a step that would drop a name or an arrival is refused until the next change. */
export function PlacesStepper({
  host,
  names,
  arrived = [],
  refusal,
  refuses,
  quiet = 0,
  onPress,
  onStep,
}: {
  host: string;
  names: readonly string[];
  arrived?: readonly boolean[];
  /** sc-5223's refusal of the last step, shown under the stepper. */
  refusal?: string | undefined;
  /** A step sc-5223 refuses; the caller shows `refusal`. */
  refuses?: (kept: number[], added: number) => boolean;
  /** Every step, before it is weighed: the caller clears `refusal`, so only the latest refusal shows. */
  onPress?: () => void;
  /** Bumped when another control is pressed, which takes away the stepper's own refusal. */
  quiet?: number;
  onStep: (kept: number[], added: number) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const count = names.length;
  const shape = names.join('\u0000') + String(count);
  const [named, setNamed] = useState<{
    held: number;
    arrived: boolean;
    shape: string;
    quiet: number;
  } | null>(null);
  const refused = named != null && named.shape === shape && named.quiet === quiet ? named : null;

  function toPlaces(places: number): void {
    const step = placesTo(names, places, arrived);

    onPress?.();
    if (places <= 0 && refuses?.([], 0) === true) {
      setNamed(null);
      document.getElementById(`${id}-places`)?.focus();
      return;
    }
    if ('refused' in step) {
      setNamed({ held: step.refused, arrived: step.arrived, shape, quiet });
      document.getElementById(`${id}-places`)?.focus();
      return;
    }
    setNamed(null);
    if (refuses?.(step.kept, step.added) === true) {
      document.getElementById(`${id}-places`)?.focus();
      return;
    }
    onStep(step.kept, step.added);
  }
  const wrong = refused != null || refusal != null;
  const told = [
    `${id}-named`,
    refused == null ? null : `${id}-refused`,
    refusal == null ? null : `${id}-household`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="gs-places">
      <label htmlFor={`${id}-places`} className="desk-label gs-label">
        {t('guestList.placesFor')}
      </label>
      <div className="gs-places-row">
        <div className={wrong ? 'gs-stepper is-wrong' : 'gs-stepper'}>
          <button
            type="button"
            className="gs-step"
            aria-label={t('guestList.fewerPlaces')}
            {...offButton(count === 0, { dim: true })}
            onClick={() => toPlaces(count - 1)}
          >
            <span aria-hidden="true">−</span>
          </button>
          <input
            id={`${id}-places`}
            type="number"
            inputMode="numeric"
            min={0}
            max={MOST_COMPANIONS}
            value={count}
            data-focus="places"
            aria-invalid={wrong}
            aria-describedby={told}
            onChange={(event) => {
              const typed = Number.parseInt(event.target.value, 10);

              if (!Number.isNaN(typed)) toPlaces(typed);
            }}
          />
          <button
            type="button"
            className="gs-step"
            aria-label={t('guestList.morePlaces')}
            {...offButton(count >= MOST_COMPANIONS, { dim: true })}
            onClick={() => toPlaces(count + 1)}
          >
            <Glyph name="plus" size={17} weight={2.3} />
          </button>
        </div>
        <p className="gs-count" id={`${id}-named`}>
          {t('guestList.namedOf', { named: namedCount(names), places: count })}
        </p>
      </div>
      {refused != null && (
        <p id={`${id}-refused`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {t(refused.arrived ? 'guestList.placesRefusedArrived' : 'guestList.placesRefused', {
            name: host === '' ? t('guestList.thisGuest') : host,
            named: refused.held,
          })}
        </p>
      )}
      {refusal != null && <FieldWrong id={`${id}-household`}>{refusal}</FieldWrong>}
    </div>
  );
}

/** sc-5223's Invited as a household, under Places for companions: shown while there are places, its refusal under it. */
export function HouseholdSwitch({
  on,
  refusal,
  onPress,
}: {
  on: boolean;
  refusal?: string | undefined;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const told = [`${id}-help`, refusal == null ? null : `${id}-refusal`].filter(Boolean).join(' ');

  return (
    <div className="gs-household">
      <div className="gs-household-row">
        <label htmlFor={id} className="desk-label gs-label">
          {t('guestList.invitedAsHousehold')}
        </label>
        <button
          id={id}
          type="button"
          role="switch"
          className={
            refusal == null
              ? 'general-switch gs-household-switch'
              : 'general-switch gs-household-switch is-wrong'
          }
          aria-checked={on}
          aria-invalid={refusal != null}
          aria-describedby={told}
          data-focus="household"
          onClick={onPress}
        >
          <span className="general-track" aria-hidden="true">
            <span className="general-knob" />
          </span>
          <span className="general-word" aria-hidden="true">
            {on ? t('guestList.householdOn') : t('guestList.householdOff')}
          </span>
        </button>
      </div>
      <p id={`${id}-help`} className="gs-count">
        {t('guestList.householdHelp')}
      </p>
      {refusal != null && <FieldWrong id={`${id}-refusal`}>{refusal}</FieldWrong>}
    </div>
  );
}

export function FieldWrong({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="desk-error">
      <Glyph name="alert" size={15} weight={2.2} />
      {children}
    </p>
  );
}

export function GuestField({
  label,
  value,
  optional = false,
  error,
  help,
  counter,
  focusKey,
  type = 'text',
  onChange,
}: {
  label: string;
  value: string;
  optional?: boolean;
  error: string | undefined;
  help?: string;
  counter?: string;
  focusKey: string;
  type?: 'text' | 'email';
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const told = [
    help == null ? null : `${id}-help`,
    counter == null ? null : `${id}-counter`,
    error == null ? null : `${id}-error`,
  ]
    .filter((one) => one != null)
    .join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label gs-label">
        {label}
        {optional && <span className="gs-optional">{t('eventForm.optional')}</span>}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          id={id}
          type={type}
          value={value}
          autoComplete="off"
          spellCheck={false}
          data-focus={focusKey}
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error != null && <FieldWrong id={`${id}-error`}>{error}</FieldWrong>}
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {counter != null && (
        <p id={`${id}-counter`} className="desk-help">
          {counter}
        </p>
      )}
    </div>
  );
}

/** Greet as (sc-3960), under Full name: counted after trimming, as the API counts it, with no maxlength to cut a paste short. */
export function GreetAsField({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (greetAs: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <GuestField
      label={t('guestList.greetAs')}
      value={value}
      optional
      error={error}
      help={t('guestList.greetAsHint')}
      counter={t('guestList.greetAsCounter', {
        count: greetAsLength(value),
        max: GREET_AS_MAXIMUM,
      })}
      focusKey="greetAs"
      onChange={onChange}
    />
  );
}

/** The guest's own choice, under the host's Language: the info mark and the words, never colour alone (sc-3790). */
export function ChoseNote({ chose, id }: { chose: string; id?: string }) {
  const { t } = useTranslation();

  return (
    <p id={id} className="gs-chose">
      <Glyph name="info" size={16} weight={2.2} />
      <span>{t('guestList.languageChose', { language: ownLanguageName(chose) ?? chose })}</span>
    </p>
  );
}

/** sc-3790: Language after the contact fields, optional, Not set first, each language in its own name and lang. */
export function LanguageField({
  value,
  chose,
  onChange,
}: {
  value: string | null;
  chose: string | null;
  onChange: (language: string | null) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const told = [chose == null ? null : `${id}-chose`, `${id}-help`].filter(Boolean).join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label gs-label">
        {t('language.label')}
        <span className="gs-optional">{t('eventForm.optional')}</span>
      </label>
      <div className="desk-box gs-select">
        <span aria-hidden="true">{ownLanguageName(value) ?? t('guestList.languageNotSet')}</span>
        <Glyph name="chevdown" size={15} weight={2.4} />
        <select
          id={id}
          value={value ?? ''}
          data-focus="language"
          aria-describedby={told}
          onChange={(event) =>
            onChange(LOCALES.find((one) => one.code === event.target.value)?.code ?? null)
          }
        >
          <option value="">{t('guestList.languageNotSet')}</option>
          {LOCALES.map((one) => (
            <option key={one.code} value={one.code} lang={one.code}>
              {one.nativeName}
            </option>
          ))}
        </select>
      </div>
      {chose != null && <ChoseNote chose={chose} id={`${id}-chose`} />}
      <p id={`${id}-help`} className="desk-help">
        {t('guestList.languageHint')}
      </p>
    </div>
  );
}

/** The account's Mobile number: the code and the number side by side, only countries that can be dialled. */
export function PhoneField({
  country,
  number,
  error,
  help,
  onCountry,
  onNumber,
}: {
  country: string;
  number: string;
  error: string | undefined;
  help?: string;
  onCountry: (code: string) => void;
  onNumber: (number: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const told = [help == null ? null : `${id}-help`, error == null ? null : `${id}-error`]
    .filter(Boolean)
    .join(' ');
  const locale = currentLocale();
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label gs-label">
        {t('verifyPhone.numberLabel')}
        <span className="gs-optional">{t('eventForm.optional')}</span>
      </label>
      <div className="gs-phone">
        <div className="desk-box gs-country">
          <span aria-hidden="true">{`${country} ${callingCode(country) ?? ''}`.trim()}</span>
          <Glyph name="chevdown" size={15} weight={2.4} />
          <select
            aria-label={t('guestList.country')}
            value={country}
            data-focus="country"
            onChange={(event) => onCountry(event.target.value)}
          >
            <option value="" disabled hidden />
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {codeChoice(code, name)}
              </option>
            ))}
          </select>
        </div>
        <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
          <input
            id={id}
            type="tel"
            value={number}
            autoComplete="off"
            data-focus="mobile"
            aria-invalid={error != null}
            aria-describedby={told === '' ? undefined : told}
            onChange={(event) => onNumber(event.target.value)}
          />
        </div>
      </div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {error != null && <FieldWrong id={`${id}-error`}>{error}</FieldWrong>}
    </div>
  );
}

import { callingCode, countryChoices } from '@soirely/domain';
import { type ReactNode, type RefObject, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { currentLocale } from '../i18n/index.ts';
import { offField } from '../offField.ts';
import { codeChoice } from '../phoneProblem.ts';
import { FieldError } from './FieldError.tsx';

/** The code and the number side by side, as Verify phone draws them; only countries that can be dialled. */
export function PhoneEntry({
  label,
  country,
  number,
  error,
  disabled,
  help,
  inputRef,
  countryRef,
  closed = false,
  onCarryOn,
  onCountry,
  onNumber,
}: {
  label: ReactNode;
  country: string;
  number: string;
  error: string | null;
  disabled: boolean;
  help: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  countryRef?: RefObject<HTMLSelectElement | null>;
  /** No code can reach the number: the refusal takes the help line's place until it is edited (sc-201615). */
  closed?: boolean;
  /** Carry on without it, under that refusal. */
  onCarryOn?: (() => void) | undefined;
  onCountry: (code: string) => void;
  onNumber: (typed: string) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );

  return (
    <div className="field">
      <div className="phone-entry">
        <div className="field phone-country">
          <label htmlFor="phone-country">{t('verifyPhone.countryLabel')}</label>
          <select
            ref={countryRef}
            className="input"
            id="phone-country"
            value={country}
            disabled={disabled}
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

        <div className={error == null ? 'field phone-number' : 'field field-wrong phone-number'}>
          <label htmlFor="phone-number">{label}</label>
          <input
            ref={inputRef}
            className={error == null ? 'input' : 'input input-wrong'}
            id="phone-number"
            type="tel"
            autoComplete="tel-national"
            value={number}
            {...offField(disabled)}
            aria-invalid={error != null}
            aria-describedby={
              error == null ? 'phone-help' : closed ? 'phone-error' : 'phone-error phone-help'
            }
            onChange={(event) => onNumber(event.target.value)}
          />
        </div>
      </div>

      {error != null && <FieldError id="phone-error" message={error} />}

      {!closed && (
        <p className="field-help" id="phone-help">
          {help}
        </p>
      )}
      {closed && onCarryOn != null && (
        <button className="link-button phone-carry-on" type="button" onClick={onCarryOn}>
          {t('verifyPhone.carryOnWithout')}
        </button>
      )}
    </div>
  );
}

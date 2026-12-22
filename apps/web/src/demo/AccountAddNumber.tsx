import {
  callingCode,
  countryChoices,
  phoneLengthProblem,
  refusedPhoneField,
} from '@soirely/domain';
import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type Opening, useTriedOnArrival } from '../components/AccountDialogs.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Ask, Dialog } from '../components/SettingsParts.tsx';
import { currentLocale } from '../i18n/index.ts';
import { codeChoice, phoneProblemMessage } from '../phoneProblem.ts';

/** Why a number was not added; `closed` when no code can reach its country. */
export interface NotAdded {
  words: string;
  closed: boolean;
}

/** The product's AddPhoneDialog, where a closed country's refusal takes the help line's place and an unverified number opens to be edited (sc-201615). */
export function AddNumberDialog({
  startCountry,
  edits,
  start,
  onClose,
  onAdd,
}: {
  startCountry: string;
  /** The number it opens on is the account's own, so leaving it as it is changes nothing. */
  edits: boolean;
  start: Opening;
  onClose: () => void;
  onAdd: (country: string, number: string) => Promise<NotAdded | null>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const locale = currentLocale();
  const input = useRef<HTMLInputElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );
  const [country, setCountry] = useState(startCountry);
  const [typed, setTyped] = useState(start.typed ?? '');
  const [error, setError] = useState<NotAdded | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(start.discarding ?? false);
  const changed = typed !== (edits ? start.typed : '') || country !== startCountry;
  const helps = error?.closed !== true;
  const told = [helps ? `${id}-help` : null, error == null ? null : `${id}-error`]
    .filter(Boolean)
    .join(' ');

  async function add(): Promise<void> {
    if (busy) return;
    const found = phoneLengthProblem(typed, country);
    const problem = phoneProblemMessage(found, country, t);
    if (problem != null) {
      setError({ words: problem, closed: false });
      return (refusedPhoneField(found) === 'country' ? select : input).current?.focus();
    }
    setBusy(true);
    const refused = await onAdd(country, typed);
    if (refused == null) return;
    setBusy(false);
    setError(refused);
    input.current?.focus();
  }

  useTriedOnArrival(start.tried, () => void add());

  return (
    <>
      <Dialog
        title={t('contacts.addPhone')}
        verb={t('account.add')}
        on={!busy}
        locked={busy}
        busy={busy ? t('contacts.adding') : undefined}
        first={input}
        onDismiss={() => (changed ? setAsking(true) : onClose())}
        onConfirm={() => void add()}
      >
        <div className="desk-fields">
          <div className="desk-field">
            <label htmlFor={`${id}-number`} className="desk-label">
              {t('contacts.phoneLabel')}
            </label>
            <div className="account-phone">
              <div className="desk-box account-country">
                <span aria-hidden="true">
                  {country === '' ? '' : `${country} ${callingCode(country) ?? ''}`}
                </span>
                <Glyph name="chevdown" size={16} weight={2.4} />
                <select
                  ref={select}
                  aria-label={t('verifyPhone.countryLabel')}
                  value={country}
                  onChange={(event) => {
                    setCountry(event.target.value);
                    setError(null);
                  }}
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
                  ref={input}
                  id={`${id}-number`}
                  type="tel"
                  value={typed}
                  autoComplete="tel-national"
                  aria-invalid={error != null}
                  aria-describedby={told}
                  onChange={(event) => {
                    setTyped(event.target.value);
                    setError(null);
                  }}
                />
              </div>
            </div>
            {error != null && (
              <p id={`${id}-error`} className="desk-error">
                <Glyph name="alert" size={15} weight={2.2} />
                {error.words}
              </p>
            )}
            {helps && (
              <p id={`${id}-help`} className="desk-help">
                {t('contacts.phoneHelp')}
              </p>
            )}
          </div>
        </div>
      </Dialog>
      {asking && (
        <Ask
          title={t('account.discardTitle')}
          line={t('account.nothingAdded')}
          keep={t('account.keepEditing')}
          go={t('account.discard')}
          onKeep={() => setAsking(false)}
          onGo={onClose}
        />
      )}
    </>
  );
}

import { type AddressFix, type AddressUpdate, fixedGuestOf } from '@soirely/domain';
import { type FormEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Field } from '../../../components/SettingsParts.tsx';
import { offButton } from '../../../offButton.ts';
import { DeliveryMark } from './DeliveryMark.tsx';

const UPDATE_KEY = {
  emailChanged: 'eventMessages.who.emailChangedSince',
  emailAdded: 'eventMessages.who.emailAddedSince',
  phoneAdded: 'eventMessages.who.phoneAddedSince',
} as const satisfies Record<AddressUpdate, string>;

/** Updated · not sent yet (sc-3966): the row's own line under its channel lines, one line for each address changed or added since. */
export function UpdatedLine({ updated }: { updated: readonly AddressUpdate[] }) {
  const { t } = useTranslation();

  return (
    <p className="mg-person-updated">
      <DeliveryMark kind="notsent" />
      <span className="mg-person-updated-words">
        <strong>{t('eventMessages.who.updatedNotSent')}</strong>
        {updated.map((one) => (
          <span key={one}>{t(UPDATE_KEY[one])}</span>
        ))}
      </span>
    </p>
  );
}

/** Fix email address, Add an email address or Add a phone number, in the row: the guest is edited in place (sc-3773) and nothing is sent. */
export function FixForm({
  eventId,
  guestId,
  name,
  fix,
  was,
  onSaved,
  onCancel,
}: {
  eventId: string;
  guestId: string;
  name: string;
  fix: AddressFix;
  /** The address the email went to, under Fix email address: whether it bounced, for the help line. */
  was: { address: string; bounced: boolean } | null;
  /** With the address saved, for the line if Soirely can't email it. */
  onSaved: (address: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState(fix === 'fixEmail' ? (was?.address ?? '') : '');
  const [wrong, setWrong] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const phone = fix === 'addPhone';

  useEffect(() => {
    field.current?.focus();
  }, []);

  function save(event: FormEvent): void {
    event.preventDefault();
    if (saving) return;
    setFailed(false);
    setSaving(true);
    api
      .guest(eventId, guestId)
      .then(({ guest, tag }) => {
        const edit = fixedGuestOf(guest, fix, typed);

        if (edit == null) {
          setWrong(t(phone ? 'eventMessages.who.phoneShape' : 'eventMessages.who.emailShape'));
          field.current?.focus();
          return;
        }
        return api.updateGuest(eventId, guestId, edit, tag).then(() => onSaved(typed.trim()));
      })
      .catch(() => setFailed(true))
      .finally(() => setSaving(false));
  }

  function typing(value: string): void {
    setTyped(value);
    setWrong(null);
  }

  return (
    <form className="mg-fix" onSubmit={save} noValidate>
      {phone ? (
        <PhoneField value={typed} inputRef={field} onChange={typing} error={wrong} />
      ) : (
        <Field
          label={t('eventMessages.emailAddress')}
          value={typed}
          inputRef={field}
          onChange={typing}
          inputMode="email"
          autoComplete="off"
          {...(fix === 'fixEmail' && was != null
            ? {
                help: t(
                  was.bounced ? 'eventMessages.who.wasBounced' : 'eventMessages.who.wasAddress',
                  { address: was.address },
                ),
              }
            : {})}
          error={wrong}
        />
      )}
      <div role="alert">
        {failed && (
          <p className="desk-error">
            <Glyph name="alert" size={15} weight={2.3} />
            {t('eventMessages.who.fixNotSaved', { name })}
          </p>
        )}
      </div>
      <div className="mg-acts">
        <button
          type="submit"
          className="button button-primary mg-save"
          aria-busy={saving}
          {...offButton(saving)}
        >
          {t('eventMessages.save')}
        </button>
        <button type="button" className="desk-text" onClick={onCancel}>
          {t('eventMessages.cancel')}
        </button>
      </div>
    </form>
  );
}

function PhoneField({
  value,
  inputRef,
  error,
  onChange,
}: {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {t('eventMessages.mobileNumber')}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          ref={inputRef}
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={value}
          spellCheck={false}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

/** After a fix, for a member with messages.manage: Send to {name} again on the channel fixed, or Not now. */
export function AgainOffer({
  name,
  whyOff,
  sending,
  refused,
  onAgain,
  onNotNow,
}: {
  name: string;
  whyOff: string | undefined;
  sending: boolean;
  refused: boolean;
  onAgain: () => void;
  onNotNow: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <button
        type="button"
        className="button button-primary mg-again"
        data-focus="again"
        aria-describedby={whyOff}
        aria-busy={sending}
        onClick={onAgain}
        {...offButton(whyOff != null || sending)}
      >
        <Glyph name="send" size={17} weight={2.4} />
        {t('eventMessages.who.sendAgain', { name })}
      </button>
      <div role="alert">
        {refused && (
          <p className="desk-error">
            <Glyph name="alert" size={15} weight={2.3} />
            {t('eventMessages.who.textNotSent', { name })}
          </p>
        )}
      </div>
      <div className="mg-acts">
        <button type="button" className="desk-text" onClick={onNotNow}>
          {t('eventMessages.who.notNow')}
        </button>
      </div>
    </>
  );
}

import {
  ApiError,
  type TaggedGuest,
  WHATSAPP_CONSENT_HOWS,
  type WhatsAppConsentHow,
} from '@soirely/api-client';
import { formatPhone } from '@soirely/domain';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { offButton } from '../../../offButton.ts';

/** The guest agreed to WhatsApp, in place of the details as every change at a desk is; How? starts with nothing picked and nothing is recorded until Save. */
export function AgreeForm({
  eventId,
  tagged,
  focus,
  onCancel,
  onGone,
  onStale,
  onSaved,
}: {
  eventId: string;
  tagged: TaggedGuest;
  focus: (...keys: string[]) => void;
  onCancel: () => void;
  onGone: () => void;
  /** The number stopped WhatsApp since the guest was read, so Try again could never work. */
  onStale: () => void;
  onSaved: (tagged: TaggedGuest) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { guest } = tagged;
  const [how, setHow] = useState<WhatsAppConsentHow | null>(null);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const blank = tried && how == null;

  function save(): void {
    if (busy) return;
    if (how == null) {
      setTried(true);
      focus(`agree-${WHATSAPP_CONSENT_HOWS[0]}`);
      return;
    }
    setFailed(false);
    setBusy(true);
    api.recordWhatsAppConsent(eventId, guest.id, how).then(
      (saved) => {
        setBusy(false);
        onSaved(saved);
      },
      (error: unknown) => {
        setBusy(false);
        if (error instanceof ApiError && error.status === 404) onGone();
        else if (error instanceof ApiError && error.is('whatsapp_opted_out')) onStale();
        else setFailed(true);
      },
    );
  }

  return (
    <div className="gs-form">
      <div className="gs-col-head">
        <h2 className="gs-col-title" tabIndex={-1} data-focus="form-heading">
          {t('guestList.whatsAppAgreedTitle')}
        </h2>
        <div className="gs-col-actions">
          <button type="button" className="desk-text" onClick={onCancel}>
            {t('guestList.cancel')}
          </button>
          <button
            type="button"
            className="desk-text"
            aria-busy={busy || undefined}
            {...offButton(busy, { dim: false })}
            onClick={save}
          >
            {busy ? t('guestList.saving') : t('guestList.save')}
          </button>
        </div>
      </div>
      {failed && (
        <p className="desk-error gs-refused" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('guestList.notSaved')}
        </p>
      )}
      <p className="desk-line">
        {t('guestList.whatsAppFor', {
          name: guest.fullName,
          number: guest.mobile == null ? '' : formatPhone(guest.mobile),
        })}
      </p>
      <fieldset
        className="gs-fieldset"
        role="radiogroup"
        aria-invalid={blank || undefined}
        aria-describedby={blank ? `${id}-error` : undefined}
      >
        <legend className="gs-legend">{t('guestList.whatsAppHow')}</legend>
        <div className="gs-chips">
          {WHATSAPP_CONSENT_HOWS.map((one) => (
            <label
              key={one}
              className={['gs-chip', how === one && 'is-on', blank && 'is-wrong']
                .filter(Boolean)
                .join(' ')}
            >
              <input
                type="radio"
                className="gs-chip-input"
                name={`${id}-how`}
                checked={how === one}
                data-focus={`agree-${one}`}
                onChange={() => setHow(one)}
              />
              {how === one && <Glyph name="tick" size={15} weight={2.8} />}
              {t(`guestList.whatsAppHowChip.${one}`)}
            </label>
          ))}
        </div>
        {blank && (
          <p id={`${id}-error`} className="desk-error">
            <Glyph name="alert" size={15} weight={2.2} />
            {t('guestList.whatsAppHowBlank')}
          </p>
        )}
      </fieldset>
    </div>
  );
}

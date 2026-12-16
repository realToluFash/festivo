import type { TaggedEvent } from '@soirely/api-client';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Alert, Lead } from '../../../components/EventPageParts.tsx';
import { Switch } from '../../../components/GeneralParts.tsx';
import { Head, RowWords } from '../../../components/SettingsParts.tsx';
import { offButton } from '../../../offButton.ts';
import './guestsPage.css';

export function GuestsPage({
  eventId,
  enabled,
  manage,
  onSaved,
}: {
  eventId: string;
  enabled: boolean;
  manage: boolean;
  onSaved: (saved: TaggedEvent) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [pending, setPending] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const shown = pending ?? enabled;
  const busy = pending != null;
  const words = { on: t('notificationSettings.on'), off: t('notificationSettings.off') };
  const label = t('guestPageWriting.switch');
  const note = !manage;
  const description = note ? `${id}-line ${id}-note` : `${id}-line`;

  async function change(next: boolean) {
    if (busy || !manage) return;
    setPending(next);
    setFailed(false);
    try {
      const result = await api.setGuestPageWriting(eventId, next);
      onSaved(result);
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="desk-block" aria-labelledby={id}>
      <Head title={<span id={id}>{t('guestPageWriting.heading')}</span>} />
      <div className="gp-writing-preview">
        <div className="desk-row">
          <Lead name="eye" />
          <RowWords
            title={t('guestPageWriting.preview')}
            lines={[t('guestPageWriting.previewLine')]}
          />
        </div>
      </div>
      <div className="desk-row">
        <Lead name="messages" />
        <RowWords title={label} lines={[t('guestPageWriting.switchLine')]} />
        {manage ? (
          <Switch
            on={shown}
            label={label}
            words={words}
            told={description}
            busy={busy}
            onChange={(next) => void change(next)}
          />
        ) : (
          <button
            type="button"
            role="switch"
            className="general-switch gp-writing-fixed"
            aria-checked={shown}
            aria-label={label}
            aria-describedby={description}
            {...offButton(true, { dim: false })}
          >
            <span className="general-track" aria-hidden="true">
              <span className="general-knob" />
            </span>
            <span className="general-word" aria-hidden="true">
              {shown ? words.on : words.off}
            </span>
          </button>
        )}
      </div>
      <span id={`${id}-line`} className="desk-unseen">
        {t('guestPageWriting.switchLine')}
      </span>
      {note && (
        <p id={`${id}-note`} className="desk-line">
          {t('guestPageWriting.readOnly')}
        </p>
      )}
      {failed && <Alert>{t('guestPageWriting.notSaved')}</Alert>}
    </section>
  );
}

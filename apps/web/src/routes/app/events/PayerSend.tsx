import { ApiError, type Payer, type PayerSending, type PayerSent } from '@soirely/api-client';
import { sendingLine, sendingOf, sendsFirst } from '@soirely/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Mark } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { offButton } from '../../../offButton.ts';
import { payersWords } from './payersArea.ts';
import './payerSend.css';

type Said =
  { kind: 'busy' } | { kind: 'copied' } | { kind: 'refused'; url: string } | { kind: 'failed' };

/** Send to a payer, in their pane at a desk (sc-1300), as the web's demo draws it: the link's state, and one action that makes their link or shares it again. */
export function PayerSend({
  eventId,
  eventName,
  timeZone,
  payer,
  sending,
  onSent,
  onGone,
}: {
  eventId: string;
  eventName: string;
  timeZone: string;
  payer: Payer;
  sending: PayerSending;
  onSent: (sending: PayerSending) => void;
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const [said, setSaid] = useState<Said | null>(null);
  const busy = said?.kind === 'busy';
  const first = sendsFirst(sending);
  const line = sendingLine(payersWords(t), sending, timeZone, dateLocale());

  async function copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      setSaid({ kind: 'copied' });
    } catch {
      setSaid({ kind: 'refused', url });
    }
  }

  async function shared(sent: PayerSent): Promise<void> {
    const message = { text: t('payers.message', { event: eventName }), url: sent.url };

    if (typeof navigator.share !== 'function' || !(navigator.canShare?.(message) ?? true)) {
      await copy(sent.url);

      return;
    }

    try {
      await navigator.share(message);
      setSaid(null);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') setSaid(null);
      // Safari refuses share() once the press's activation has lapsed over a slow send, and would refuse the copy too: it gets the selected link.
      else if (error instanceof DOMException && error.name === 'NotAllowedError')
        setSaid({ kind: 'refused', url: sent.url });
      else await copy(sent.url);
    }
  }

  async function send(): Promise<void> {
    if (busy) return;
    setSaid({ kind: 'busy' });
    let sent: PayerSent;

    try {
      sent = await api.sendToPayer(eventId, payer.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setSaid(null);
        onGone();

        return;
      }
      setSaid({ kind: 'failed' });

      return;
    }

    onSent(sendingOf(sent.link));
    await shared(sent);
  }

  return (
    <div className="py-send-foot">
      <div className="py-said" role="status">
        {said?.kind === 'copied' && (
          <p className="py-copied">
            <Glyph name="tick" size={15} weight={2.6} />
            {t('shareLinks.copied')}
          </p>
        )}
      </div>
      {said?.kind === 'failed' && (
        <p className="desk-error py-alert" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {t('payers.notCreated')}
        </p>
      )}
      {said?.kind === 'refused' && <LinkField url={said.url} />}
      {said?.kind !== 'failed' && said?.kind !== 'refused' && line != null && (
        <p className="py-link">
          <span className="py-link-mark">
            <LinkMark sending={sending} />
          </span>
          {line}
        </p>
      )}
      <button
        type="button"
        className={busy ? 'py-send is-busy' : 'py-send'}
        aria-label={busy || first ? undefined : t('payers.sendAgainTo', { name: payer.name })}
        aria-busy={busy || undefined}
        {...offButton(busy, { dim: false })}
        onClick={() => void send()}
      >
        {busy
          ? t('payers.sending')
          : first
            ? t('payers.sendTo', { name: payer.name })
            : t('payers.sendAgain')}
      </button>
    </div>
  );
}

function LinkMark({ sending }: { sending: PayerSending }) {
  if (sending.state === 'sent') return <span className="py-link-open" aria-hidden="true" />;

  return <Mark kind={sending.state === 'opened' ? 'yes' : 'ended'} />;
}

function LinkField({ url }: { url: string }) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {t('shareLinks.theLink')}
      </label>
      <div className="desk-box">
        <input
          ref={input}
          id={id}
          type="text"
          value={url}
          readOnly
          spellCheck={false}
          aria-describedby={`${id}-line`}
          onFocus={(event) => event.currentTarget.select()}
        />
      </div>
      <p id={`${id}-line`} className="py-refused-line">
        {t('shareLinks.copyRefused')}
      </p>
    </div>
  );
}

import type { Plan, PlanEnquiryAnswer } from '@soirely/api-client';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { AskAlert } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { alreadySent } from './planChange.ts';

/** Talk to us (sc-3935): the button, then the answer in its place, as a polite status that takes focus. */
export function TalkToUs({
  organisationId,
  plan,
  line,
  className,
  arrow = false,
}: {
  organisationId: string;
  plan: Plan;
  /** What is sent, said before it is. */
  line?: string;
  className: string;
  arrow?: boolean;
}) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<PlanEnquiryAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (answer != null) said.current?.focus();
  }, [answer]);

  if (answer != null) {
    return (
      <div className="cp-said-region" role="status">
        <p ref={said} className="cp-said" tabIndex={-1}>
          <Glyph
            name={answer.sent ? 'tick' : 'clock'}
            size={18}
            weight={2.2}
            className="cp-said-icon"
          />
          {answer.sent
            ? t('planAndBilling.compare.thanks')
            : alreadySent(answer.sentAt, new Date(), t, dateLocale())}
        </p>
      </div>
    );
  }

  const send = () => {
    if (sending) return;
    setSending(true);
    setFailed(false);
    api
      .planEnquiry(organisationId, plan)
      .then(setAnswer, () => setFailed(true))
      .finally(() => setSending(false));
  };

  return (
    <>
      {line != null && <p className="cp-talk-line">{line}</p>}
      {failed && <AskAlert>{t('planAndBilling.compare.notSent')}</AskAlert>}
      <button
        type="button"
        className={sending ? `${className} is-busy` : className}
        aria-busy={sending || undefined}
        aria-disabled={sending || undefined}
        onClick={send}
      >
        {sending && <span className="pending-spinner" aria-hidden="true" />}
        {sending ? t('planAndBilling.compare.sending') : t('planAndBilling.compare.talk')}
        {arrow && <Glyph name="arrow" size={16} weight={2.4} />}
      </button>
    </>
  );
}

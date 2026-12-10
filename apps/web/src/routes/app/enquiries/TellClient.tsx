import type { Consultation, ConsultationTold, Enquiry, TellWay } from '@soirely/api-client';
import {
  EVERY_WAY,
  LOCALES,
  TELL_LANGUAGES,
  type TellLanguage,
  type TellReach,
  tellHref,
  tellLanguage,
  tellMessage,
  tellWays,
} from '@soirely/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { focusWhenFree } from '../../../layers.ts';
import { useServerNow } from '../../../serverNow.ts';
import { dayWords, timesWords } from './consultationWords.ts';
import './tellClient.css';

function reachOf(enquiry: Enquiry): TellReach {
  return { phone: enquiry.phone?.number ?? null, email: enquiry.email, best: enquiry.bestWay };
}

/** After Cancel consultation's confirm the page is still inert under it, so the focus is tried again once that lifts. */
function useTitleFocus(scrolls: boolean) {
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (scrolls) title.current?.scrollIntoView?.({ block: 'start' });
    title.current?.focus();
    focusWhenFree(() => title.current);
  }, [scrolls]);

  return title;
}

/** Straight after Book, a change or a cancel: what was saved, and Tell {client} next. Done and Close both keep the save. */
export function TellOffer({
  consultation,
  saved,
  client,
  zone,
  docked,
  onTell,
  onDone,
}: {
  consultation: Consultation;
  saved: ConsultationTold;
  client: string;
  zone: string;
  docked: boolean;
  onTell: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const title = useTitleFocus(!docked);
  const locale = dateLocale();
  const told = consultation.told ?? saved;
  const savedWords: Record<ConsultationTold, string> = {
    booked: t('enquiries.consultations.booked'),
    changed: t('enquiries.consultations.changed'),
    cancelled: t('enquiries.consultations.cancelledSaid'),
  };

  return (
    <aside className="enq-panel con-panel tc-panel" aria-labelledby={`${id}-title`}>
      <div className="con-panel-top">
        <h2 id={`${id}-title`} ref={title} tabIndex={-1} className="enq-panel-title tc-saved">
          <span className="tc-saved-mark" aria-hidden="true">
            <Glyph name="tick" size={16} weight={2.8} />
          </span>
          {savedWords[saved]}
        </h2>
        <button
          type="button"
          className="con-close"
          aria-label={t('enquiries.tell.close')}
          onClick={onDone}
        >
          <Glyph name="clear" size={18} weight={2.4} />
        </button>
      </div>
      <div className="con-panel-body">
        <p className={told === 'cancelled' ? 'tc-summary is-struck' : 'tc-summary'}>
          {`${dayWords(consultation, locale)} · ${timesWords(consultation, zone, locale)} · ${t(`enquiries.consultations.how.${consultation.how}`)}`}
        </p>
        <p className="tc-next">{t(`enquiries.tell.offerLine.${told}`, { client })}</p>
        <div className="tc-offer-acts">
          <button type="button" className="button button-primary tc-wide" onClick={onTell}>
            {t('enquiries.tell.tell', { client })}
          </button>
          <button type="button" className="link-button tc-done" onClick={onDone}>
            {t('enquiries.tell.done')}
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Tell {client} (sc-37133): the message as it will be written, its language, and the planner's own ways to send it. Soirely sends nothing. */
export function TellPanel({
  organisationId,
  enquiry,
  consultation,
  organisationName,
  docked,
  onClose,
}: {
  organisationId: string;
  enquiry: Enquiry;
  consultation: Consultation;
  organisationName: string;
  docked: boolean;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const title = useTitleFocus(!docked);
  const now = useServerNow();
  const [language, setLanguage] = useState<TellLanguage>(() => tellLanguage(i18n.language));
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const client = enquiry.clientName ?? '';
  const told = consultation.told;

  if (told == null) return null;

  const words = tellMessage(consultation, told, client, organisationName, language, now);
  const fixed = i18n.getFixedT(language);
  const message = {
    body: fixed(words.body, words.values),
    subject: fixed(words.subject, words.values),
  };
  const reach = reachOf(enquiry);

  function pressed(way: TellWay): void {
    if (told == null) return;
    api
      .tellConsultation(organisationId, enquiry.id, consultation.id, { way, told })
      .catch(() => undefined);
  }

  async function copy(): Promise<void> {
    pressed('copy');
    setCopied('no');
    try {
      await navigator.clipboard.writeText(message.body);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <aside className="enq-panel con-panel tc-panel" aria-labelledby={`${id}-title`}>
      <div className="con-panel-top">
        <h2 id={`${id}-title`} ref={title} tabIndex={-1} className="enq-panel-title">
          {t('enquiries.tell.title', { client })}
        </h2>
        <button
          type="button"
          className="con-close"
          aria-label={t('enquiries.tell.close')}
          onClick={onClose}
        >
          <Glyph name="clear" size={18} weight={2.4} />
        </button>
      </div>
      <div className="con-panel-body">
        <div className="desk-field">
          <label htmlFor={`${id}-language`} className="desk-label">
            {t('enquiries.tell.language')}
          </label>
          <div className="desk-box ev-select">
            <select
              id={`${id}-language`}
              value={language}
              onChange={(event) => {
                setLanguage(tellLanguage(event.target.value));
                setCopied('no');
              }}
            >
              {TELL_LANGUAGES.map((one) => (
                <option key={one} value={one} lang={one}>
                  {LOCALES.find((locale) => locale.code === one)?.nativeName ?? one}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="desk-field">
          <p className="tc-label">{t('enquiries.tell.message')}</p>
          <p className="tc-preview" lang={language}>
            {message.body}
          </p>
        </div>
        <ul className="tc-ways">
          {tellWays(reach, EVERY_WAY).map((way) => {
            const href = tellHref(way, reach, message);
            const label = t(`enquiries.tell.ways.${way}`);
            const named = t(`enquiries.tell.waysTo.${way}`, { client });

            return (
              <li key={way} className="tc-way">
                {href == null ? (
                  <button
                    type="button"
                    className="button tc-pill"
                    aria-label={named}
                    onClick={() => void copy()}
                  >
                    <Glyph name="copy" size={17} weight={2.2} />
                    {label}
                  </button>
                ) : (
                  <a
                    href={href}
                    className="button tc-pill"
                    aria-label={named}
                    onClick={() => pressed(way)}
                  >
                    {label}
                    <Outward />
                  </a>
                )}
                {way === 'email' && (
                  <p className="tc-subject">
                    {t('enquiries.tell.subjectLine', { subject: message.subject })}
                  </p>
                )}
                {way === 'copy' && (
                  <p role="status" className="tc-copied">
                    {copied === 'yes' && (
                      <>
                        <Glyph name="tick" size={16} weight={2.8} />
                        {t('enquiries.tell.copied')}
                      </>
                    )}
                    {copied === 'failed' && (
                      <>
                        <Glyph name="warn" size={16} weight={2.4} />
                        {t('enquiries.tell.notCopied')}
                      </>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}

/** sc-3627's outward mark, on the two ways that leave Soirely. */
function Outward() {
  return (
    <svg
      className="tc-outward"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

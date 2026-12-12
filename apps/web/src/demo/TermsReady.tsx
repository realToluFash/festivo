import { formattingLocale, initials, newOrganisationLimit, timezoneLabel } from '@soirely/domain';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { ActionPair } from '../components/ActionPair.tsx';
import {
  type Walk,
  STEPS,
  answered,
  cardLine,
  countriesOf,
  shrinks,
} from '../components/createWalk.ts';
import { Glyph } from '../components/Glyph.tsx';
import { Notice } from '../components/Notice.tsx';
import { Ask } from '../components/SettingsParts.tsx';
import { keepFocusIn } from '../dialogFocus.ts';
import { currentLocale } from '../i18n/index.ts';
import { LayersContext, useLayer } from '../layers.ts';
import { CREATING_MS, SAMPLE_CURRENCIES, sampleSend } from './createOrg.ts';
import { SAMPLE } from './rules.ts';
import { TermsLine } from './TermsLine.tsx';
import {
  type TermsAsk,
  type TermsMode,
  TERMS_REFUSED,
  linedAtOpening,
  refusesFirst,
} from './termsAtFounding.ts';
import '../components/createWalk.css';

/** Step 3 of the walk as the product draws it, with sc-150522's line over Create organisation; the product's walk has no place for it yet, so the demo draws this step alone. */
export function TermsReady({
  start,
  terms,
  ask = null,
  onClose,
  onCreated,
  onBack = onClose,
  asksDiscard = false,
}: {
  start: Walk;
  terms: TermsMode;
  /** sc-158263: a press that did not accept the Terms in force is refused once, then founds. */
  ask?: TermsAsk | null;
  onClose: () => void;
  onCreated: () => void;
  /** Where Back goes; sc-150522's demo closes the walk, sc-150613's goes back to its own step 2. */
  onBack?: () => void;
  /** Cancel asks "Discard" first, as the product's walk does; sc-150613's step 3 is one walk with its steps 1 and 2. */
  asksDiscard?: boolean;
}) {
  const { host } = useContext(LayersContext);

  return host == null
    ? null
    : createPortal(
        <Panel
          start={start}
          terms={terms}
          ask={ask}
          onClose={onClose}
          onCreated={onCreated}
          onBack={onBack}
          asksDiscard={asksDiscard}
        />,
        host,
      );
}

function Panel({
  start,
  terms,
  ask,
  onClose,
  onCreated,
  onBack,
  asksDiscard,
}: {
  start: Walk;
  terms: TermsMode;
  ask: TermsAsk | null;
  onClose: () => void;
  onCreated: () => void;
  onBack: () => void;
  asksDiscard: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const language = currentLocale();
  const countries = useMemo(() => countriesOf(language, SAMPLE_CURRENCIES, t), [language, t]);
  const locale = formattingLocale(language, navigator.language);
  const [walk, setWalk] = useState(start);
  const [tries, setTries] = useState(0);
  const [asking, setAsking] = useState(false);
  const covered = useLayer();
  const panel = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const create = useRef<HTMLButtonElement>(null);
  const picked = countries.find((one) => one.code === walk.country) ?? null;
  const lineId = `${id}-terms`;
  const [lined, setLined] = useState(linedAtOpening(ask));
  const [refused, setRefused] = useState(ask === 'refused');
  const refuses = useRef(refusesFirst(ask));
  const shown = terms === 'line' && lined;
  const email = SAMPLE.email;

  const made = useRef(onCreated);
  const live = useRef(false);
  const sending = useRef(false);

  useLayoutEffect(() => {
    made.current = onCreated;
  });

  const send = useRef((from: Walk): void => {
    if (sending.current) return;
    sending.current = true;

    if (refuses.current) {
      refuses.current = false;
      window.setTimeout(() => {
        sending.current = false;
        if (!live.current) return;
        setWalk({ ...from, creating: false });
        setLined(true);
        setRefused(true);
        setTries((now) => now + 1);
      }, CREATING_MS);
      return;
    }

    void sampleSend(from).then((answer) => {
      sending.current = false;
      if (!live.current) return;
      if (answer.kind === 'created') {
        made.current();
        return;
      }

      setWalk(answered(from, answer));
      setTries((now) => now + 1);
    });
  });

  function createIt(): void {
    if (walk.creating) return;

    const from = { ...walk, creating: true };
    setWalk({ ...from, answer: null });
    setRefused(false);
    panel.current?.focus();
    send.current(from);
  }

  const opened = useRef(start);
  const toldAtOpening = useRef(ask === 'refused');

  useLayoutEffect(() => {
    live.current = true;
    if (opened.current.creating) send.current(opened.current);
    else if (opened.current.answer != null || toldAtOpening.current) create.current?.focus();
    else question.current?.focus();

    return () => {
      live.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (tries > 0) create.current?.focus();
  }, [tries]);

  useLayoutEffect(() => {
    if (covered) return;

    const keys = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape' && !walk.creating) {
        event.preventDefault();
        cancel();
      }
      if (event.key === 'Tab' && panel.current != null) keepFocusIn(panel.current, event);
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  });

  function cancel(): void {
    if (asksDiscard) setAsking(true);
    else onClose();
  }

  const limited = newOrganisationLimit(walk.lifts, locale, t).body;
  const name = walk.name.trim();

  return (
    <>
      <button
        type="button"
        className="dialog-scrim"
        tabIndex={-1}
        aria-label={t('createOrganisation.cancel')}
        disabled={walk.creating}
        onClick={cancel}
      />
      <div
        ref={panel}
        className="cw-panel tf-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t('createOrganisation.title')}
        aria-describedby={`${id}-step`}
        tabIndex={-1}
      >
        <div className="cw-side">
          <div className="cw-top">
            <div className="cw-progress" aria-hidden="true">
              <span className="cw-bars">
                {([1, 2, 3] as const).map((bar) => (
                  <span key={bar} className="cw-bar is-on" />
                ))}
              </span>
              <span id={`${id}-step`}>
                {t('createOrganisation.stepOf', { step: 3, steps: STEPS })}
              </span>
            </div>
            {!walk.creating && (
              <button type="button" className="cw-cancel" onClick={cancel}>
                {t('createOrganisation.cancel')}
              </button>
            )}
          </div>
          <div className="cw-body">
            <h1 ref={question} className="cw-question" tabIndex={-1}>
              {t('createOrganisation.readyTitle')}
            </h1>
            {walk.answer === 'limited' && (
              <Notice key={tries} kind="attention">
                <span className="cw-notice-title">{t('createOrganisation.limitedTitle')}</span>
                {limited != null && <span className="cw-notice-line">{limited}</span>}
              </Notice>
            )}
            {walk.answer === 'failed' && (
              <Notice key={tries} kind="broken">
                {t('createOrganisation.failed')}
              </Notice>
            )}
            <p className="visually-hidden">{cardLine(walk, countries, email, t)}</p>
            <p className="cw-intro">{t('createOrganisation.intro')}</p>
            <p className="cw-defaults">{t('createOrganisation.defaults', { email })}</p>
          </div>
          <div className={shown ? 'cw-foot tf-foot' : 'cw-foot'}>
            {refused && (
              <Notice key={tries} kind="attention">
                {TERMS_REFUSED}
              </Notice>
            )}
            {shown && <TermsLine name={walk.name} id={lineId} />}
            {walk.creating ? (
              <button ref={create} type="button" className="cw-button" disabled aria-busy="true">
                <span className="cw-ring" aria-hidden="true" />
                {t('createOrganisation.creating')}
              </button>
            ) : (
              <ActionPair
                className="cw-pair"
                dismiss={
                  <button type="button" className="cw-button is-quiet" onClick={onBack}>
                    {t('createOrganisation.back')}
                  </button>
                }
                confirm={
                  <button
                    ref={create}
                    type="button"
                    className="cw-button"
                    aria-describedby={shown ? lineId : undefined}
                    onClick={createIt}
                  >
                    {t('createOrganisation.create')}
                  </button>
                }
              />
            )}
          </div>
        </div>
        <div className="cw-card" aria-hidden="true">
          <span className="cw-tile">
            {name === '' ? <Glyph name="plus" size={29} weight={2.4} /> : initials(name)}
          </span>
          {name !== '' && <p className={shrinks(name) ? 'cw-name is-long' : 'cw-name'}>{name}</p>}
          <p className="cw-role">{t('switcher.yourRole', { role: t('roles.owner') })}</p>
          {picked != null && (
            <dl className="cw-facts">
              <Fact label={t('createOrganisation.country')} value={picked.name} />
              {picked.currency != null && (
                <Fact
                  label={t('orgGeneral.currency')}
                  value={picked.currency.words}
                  none={picked.currency.none}
                />
              )}
              <Fact
                label={t('orgGeneral.timezone')}
                value={timezoneLabel(walk.device.zone)}
                tag={t('createOrganisation.fromDevice')}
              />
              <Fact label={t('orgGeneral.contact')} value={email} />
            </dl>
          )}
        </div>
      </div>
      {asking && (
        <Ask
          title={t('createOrganisation.discardTitle')}
          line={t('createOrganisation.discardBody')}
          keep={t('createOrganisation.keepEditing')}
          go={t('createOrganisation.discard')}
          onKeep={() => {
            setAsking(false);
            question.current?.focus();
          }}
          onGo={onClose}
        />
      )}
    </>
  );
}

function Fact({
  label,
  value,
  tag,
  none = false,
}: {
  label: string;
  value: string;
  tag?: string;
  none?: boolean;
}) {
  return (
    <div className="cw-fact">
      <dt>
        {label}
        {tag != null && <span className="cw-tag">{tag}</span>}
      </dt>
      <dd className={none ? 'is-none' : undefined}>{value}</dd>
    </div>
  );
}

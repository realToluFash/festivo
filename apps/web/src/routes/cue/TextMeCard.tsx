import type { CueTextChannel, CueTexts } from '@soirely/api-client';
import { callingCode, codeDigits, countryChoices, phoneLengthProblem } from '@soirely/domain';
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { retryAfter } from '../../codeCheck.ts';
import { type CodeStatus, codeRefusal, openingStatus } from '../../codeScreen.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { PrivacyLink } from '../../components/PrivacyLink.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { offButton } from '../../offButton.ts';
import { offField } from '../../offField.ts';
import { phoneProblemMessage } from '../../phoneProblem.ts';
import { useResendCountdown } from '../../resendCountdown.ts';
import {
  type Refusal,
  type TextLine,
  creditChanges,
  noTexts,
  numberRefusal,
  refusalOf,
  textLine,
  unanswered,
} from './textMe.ts';
import './textMe.css';

type Press = 'offline' | 'noAnswer';

const PRESS_LIMIT_MS = 15_000;
type Focus = 'number' | 'code' | 'change' | 'textMe' | 'keep';

interface Local {
  entering: boolean;
  changing: boolean;
  country: string;
  typed: string;
  numberLine: string | null;
  refusal: Refusal | null;
  press: Press | null;
  stopped: boolean;
  left: boolean;
  kept: 'stays' | 'stopped' | null;
  refusedAt: number | null;
  sent: boolean;
  said: string;
}

/** Text me 10 minutes before I'm on (sc-14611), under You're on; the server holds the number, the card only what is typed. */
export function TextMeCard({
  token,
  texts,
  at,
  askedAt,
  offline,
  onChanged,
}: {
  token: string;
  texts: CueTexts;
  at: string;
  /** When this device asked for `texts`: a refusal here stands until an answer asked for after it. */
  askedAt: number;
  offline: boolean;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [local, setLocal] = useState<Local>(() => ({
    entering: false,
    changing: false,
    country: texts.country ?? '',
    typed: '',
    numberLine: null,
    refusal: null,
    press: null,
    stopped: false,
    left: false,
    kept: null,
    refusedAt: null,
    sent: false,
    said: '',
  }));
  const [busy, setBusy] = useState(false);
  const focusNext = useRef<Focus | null>(null);
  const [whatsAppFirst, setWhatsAppFirst] = useState<boolean | null>(null);
  const textMe = useRef<HTMLButtonElement>(null);
  const refs = {
    number: useRef<HTMLInputElement>(null),
    code: useRef<HTMLInputElement>(null),
    change: useRef<HTMLButtonElement>(null),
    textMe,
    keep: useRef<HTMLButtonElement>(null),
  };
  const set = (next: Partial<Local>) => setLocal((was) => ({ ...was, ...next }));
  const host = texts.host ?? '';
  const line = textLine(texts.cues, at);
  const isOn = texts.on != null;
  const [wasOn, setWasOn] = useState(isOn);
  const left = wasOn && !isOn ? local.kept === 'stays' : local.left;
  const cantSend =
    (texts.refused === 'credits' && !left) ||
    (local.refusedAt != null && askedAt < local.refusedAt);
  const [couldNotSend, setCouldNotSend] = useState(cantSend);
  const cardFocused = useRef(false);
  const [seen, setSeen] = useState(texts);
  const [creditsSaid, setCreditsSaid] = useState('');

  // The page can turn texts off without a press here: a STOP sent from the number (sc-206843).
  if (wasOn !== isOn) {
    setWasOn(isOn);
    if (!isOn)
      set({
        stopped: true,
        changing: false,
        left,
        kept: null,
        refusedAt: null,
        press: null,
        said:
          local.kept === 'stopped' && texts.refused === 'credits'
            ? t('cueTexts.cantSend')
            : t('cueTexts.stopped'),
      });
    else if (local.stopped) set({ stopped: false, said: '' });
  }

  // The code's own SMS can be refused for credits after the code step is showing; a number still being typed stays.
  if (couldNotSend !== cantSend) {
    setCouldNotSend(cantSend);
    if (cantSend && !isOn && (!local.entering || local.sent))
      set({ entering: false, sent: false, said: t('cueTexts.cantSend') });
    else if (!cantSend)
      setLocal((was) => (was.said === t('cueTexts.cantSend') ? { ...was, said: '' } : was));
  }

  // The right code for a new number sets aside every text's credits: Texts on says so, with no line for the credits.
  if (seen !== texts) {
    setSeen(texts);
    const changes = seen.on == null || texts.on == null ? [] : creditChanges(seen.cues, texts.cues);
    const moved =
      changes.every(({ waits }) => !waits) &&
      (busy || local.said === t('cueTexts.onSaid', { number: texts.on?.number ?? '' }));
    if (changes.length > 0 && !moved) {
      const said = changes
        .map(({ title, waits }) => t(waits ? 'cueTexts.waiting' : 'cueTexts.funded', { title }))
        .join(' ');
      setCreditsSaid(said);
      set({ said });
    } else if (seen.cues.some(({ id }) => !texts.cues.some((one) => one.id === id)))
      setLocal((was) => (was.said === creditsSaid ? { ...was, said: '' } : was));
  }

  const on = texts.on;
  const code = cantSend || left ? null : texts.code;
  const changing = local.changing || (code?.changing ?? false);

  // A press is answered for the card as it is by then: a STOP during the wait leaves no number to keep.
  const latest = useRef({ on, changing });
  useEffect(() => {
    latest.current = { on, changing };
  }, [on, changing]);

  useEffect(() => {
    const target = focusNext.current == null ? null : refs[focusNext.current].current;
    if (target == null) return;

    focusNext.current = null;
    target.focus();
  });

  // The button in focus may have gone with the texts, which leaves the focus nowhere.
  useEffect(() => {
    if (!isOn && cardFocused.current && document.activeElement === document.body)
      textMe.current?.focus();
  }, [isOn]);

  useEffect(() => {
    if (!local.entering || local.country === '') return;

    let live = true;
    api
      .cueTextsWhatsAppFirst(token, local.country)
      .then((first) => live && setWhatsAppFirst(first))
      .catch(() => live && setWhatsAppFirst(null));

    return () => {
      live = false;
    };
  }, [local.entering, local.country, token]);

  if (line.kind === 'gone') return null;

  async function press(
    request: (signal: AbortSignal) => Promise<void>,
    refused: (refusal: Refusal | null, error: unknown) => void,
  ) {
    if (busy) return;
    if (offline) return set({ press: 'offline' });

    const ask = new AbortController();
    const limit = setTimeout(() => ask.abort(), PRESS_LIMIT_MS);
    setBusy(true);
    try {
      await request(ask.signal);
      set({ press: null });
    } catch (error) {
      refused(refusalOf(error), error);
    } finally {
      clearTimeout(limit);
      setBusy(false);
      onChanged();
    }
  }

  function startEntering(again: boolean, stopped = false): void {
    set({
      entering: true,
      changing: again,
      stopped,
      left: false,
      typed: '',
      numberLine: null,
      refusal: null,
      press: null,
      kept: null,
      refusedAt: null,
      sent: false,
      said: '',
    });
    focusNext.current = 'number';
  }

  function leave(): void {
    set({
      entering: false,
      changing: false,
      numberLine: null,
      refusal: null,
      press: null,
      left: on == null && texts.code != null,
      kept: null,
    });
    focusNext.current = on == null ? 'textMe' : 'change';
    if (texts.code != null) keepNumber();
  }

  function keepNumber(): void {
    void api
      .keepCueTextNumber(token)
      .catch(() => {})
      .finally(onChanged);
  }

  function sendCode(): void {
    const problem = phoneLengthProblem(local.typed, local.country);
    if (problem != null) {
      set({
        numberLine: phoneProblemMessage(problem, local.country, t),
        refusal: null,
        press: null,
      });
      focusNext.current = 'number';
      return;
    }

    void press(
      async (signal) => {
        await api.sendCueTextCode(token, local.typed, local.country, currentLocale(), { signal });
        set({
          sent: true,
          refusal: null,
          numberLine: null,
          said: t('cueTexts.codeOnWay'),
        });
        focusNext.current = 'code';
      },
      (refusal, error) => afterRefusal(refusal, error),
    );
  }

  function afterRefusal(refusal: Refusal | null, error: unknown): void {
    if (refusal == null) return set({ press: unanswered(error) ? 'noAnswer' : null });
    if (refusal === 'number') return set({ numberLine: numberRefusal(error), press: null });
    const now = latest.current;
    if (now.on != null && (refusal === 'kept' || (refusal === 'credits' && now.changing))) {
      set({
        entering: false,
        kept: refusal === 'kept' ? 'stays' : 'stopped',
        press: null,
        said: t('cueTexts.kept', { number: now.on.number }),
      });
      focusNext.current = 'keep';
      // Said here, so a later STOP goes to Stopped; with no number on at the server, the refusal stands.
      if (refusal === 'kept') keepNumber();
      return;
    }
    if (refusal === 'credits' || refusal === 'kept')
      return set({
        entering: false,
        changing: false,
        sent: false,
        typed: '',
        refusedAt: Date.now(),
        press: null,
        said: t('cueTexts.cantSend'),
      });
    if (refusal === 'soon') return set({ entering: false, press: null });

    set({ entering: true, sent: false, refusal, numberLine: null, press: null });
    focusNext.current = 'number';
  }

  function stop(): void {
    void press(
      async (signal) => {
        await api.stopCueTexts(token, { signal });
        set({
          stopped: true,
          entering: false,
          changing: false,
          said: t('cueTexts.stopped'),
        });
        focusNext.current = 'textMe';
      },
      (refusal) => set({ press: refusal == null ? 'noAnswer' : null }),
    );
  }

  const pressLine =
    local.press == null ? null : (
      <p className="tm-press" id="tm-press">
        <Glyph name={local.press === 'offline' ? 'wifiOff' : 'refresh'} size={22} weight={2.2} />
        {local.press === 'offline' ? t('cueTexts.offline') : t('cueTexts.noAnswer')}
      </p>
    );
  const { tooClose, noCredits, waiting } = noTexts(texts.cues, at);
  const stoppedLine = local.stopped && (
    <p className="tm-text tm-aside">
      <Glyph name="slash" size={22} weight={2.2} />
      {t('cueTexts.stopped')}
    </p>
  );

  let body: ReactNode;
  let showsUnreachable = false;
  if (local.kept != null)
    body = (
      <>
        <Head icon="phone" title={t('cueTexts.changeNumber')} />
        <Refused message={t('cueTexts.kept', { number: on?.number ?? '' })} />
        <div className="tm-acts">
          <button
            ref={refs.keep}
            className="button button-primary tm-button tm-primary"
            type="button"
            onClick={leave}
          >
            {t('cueTexts.keep', { number: on?.number ?? '' })}
          </button>
        </div>
      </>
    );
  else if (local.entering && !(local.sent && code != null))
    body = (
      <>
        {stoppedLine}
        {changing ? (
          <Head icon="phone" title={t('cueTexts.changeNumber')} />
        ) : (
          <Head icon="phone" title={t('cueTexts.offer')} />
        )}
        <NumberForm
          local={local}
          set={set}
          busy={busy}
          host={host}
          whatsAppFirst={whatsAppFirst}
          field={refs.number}
          onSend={sendCode}
          onLeave={leave}
          keepLabel={changing && on != null ? t('cueTexts.keep', { number: on.number }) : null}
          pressLine={pressLine}
        />
      </>
    );
  else if (code?.unreachable === true) {
    showsUnreachable = true;
    body = (
      <>
        {stoppedLine}
        <Head icon="phone" title={changing ? t('cueTexts.changeNumber') : t('cueTexts.offer')} />
        <Refused message={t('cueTexts.unreachable', { number: code.number })} alert />
        <div className="tm-acts">
          <button
            className="button button-primary tm-button tm-primary"
            type="button"
            onClick={() => startEntering(changing, local.stopped)}
          >
            {t('verifyPhone.changeIt')}
          </button>
        </div>
      </>
    );
  } else if (code != null)
    body = (
      <>
        {stoppedLine}
        <Head icon="phone" title={changing ? t('cueTexts.changeNumber') : t('cueTexts.offer')} />
        <CodeStep
          key={code.expiresAt}
          code={code}
          changing={changing}
          field={refs.code}
          busy={busy}
          pressLine={pressLine}
          onVerify={(typed, refused) =>
            press(
              async (signal) => {
                await api.verifyCueTextCode(token, typed, { signal });
                set({
                  stopped: false,
                  changing: false,
                  entering: false,
                  sent: false,
                  said: t('cueTexts.onSaid', { number: code?.number ?? '' }),
                });
                focusNext.current = 'change';
              },
              (refusal, error) => {
                if (
                  refusal === 'credits' ||
                  refusal === 'kept' ||
                  refusal === 'soon' ||
                  refusal === 'country'
                )
                  return afterRefusal(refusal, error);
                if (unanswered(error)) return set({ press: 'noAnswer' });

                refused(error);
              },
            )
          }
          onResend={(resent, wait) =>
            press(
              async (signal) => {
                await api.resendCueTextCode(token, { signal });
                resent();
              },
              (refusal, error) => {
                if (refusal == null && !unanswered(error)) return wait(error);
                afterRefusal(refusal, error);
              },
            )
          }
          onChange={() => startEntering(changing, local.stopped)}
        />
      </>
    );
  else if (on != null)
    body = (
      <>
        <div className="tm-head">
          <span className="tm-badge">
            <Glyph name="tick" size={20} weight={3} />
          </span>
          <h2 id="tm-h" className="tm-title">
            {t('cueTexts.textsOn')}
          </h2>
        </div>
        <p className="tm-text">{t('cueTexts.onLine', { number: on.number })}</p>
        {[
          ...tooClose.map((one) => t('cueTexts.tooClose', { title: one.title, count: one.n })),
          ...noCredits.map((title) => t('cueTexts.noCredits', { title })),
        ].map((said) => (
          <Aside key={said} said={said} />
        ))}
        {waiting.map(({ id, title }) => (
          <Aside key={id} said={t('cueTexts.waiting', { title })} />
        ))}
        <div className="tm-acts">
          <button
            ref={refs.change}
            className="button button-secondary tm-button"
            type="button"
            onClick={() => startEntering(true)}
          >
            {t('cueTexts.changeNumber')}
          </button>
          <button
            className="button button-secondary tm-button"
            type="button"
            aria-busy={busy}
            aria-describedby={local.press == null ? undefined : 'tm-press'}
            {...offButton(busy)}
            onClick={stop}
          >
            {busy ? t('cueTexts.stopping') : t('cueTexts.stopTexts')}
          </button>
        </div>
        {pressLine}
      </>
    );
  else
    body = (
      <>
        {line.kind === 'soon' && !cantSend ? (
          <Head icon="clock" title={t('cueTexts.soon', { count: line.n })} />
        ) : (
          <>
            {stoppedLine}
            <Head icon="phone" title={t('cueTexts.offer')} />
          </>
        )}
        {cantSend && (
          <p className="tm-text tm-aside">
            <span className="mark mark-attention tm-mark" aria-hidden="true">
              !
            </span>
            {t('cueTexts.cantSend')}
          </p>
        )}
        {!cantSend && line.kind === 'offer' && (
          <>
            <button
              ref={refs.textMe}
              className="button button-primary tm-button tm-primary"
              type="button"
              onClick={() => startEntering(false)}
            >
              {t('cueTexts.textMe')}
            </button>
            <PrivacyLink className="is-card" />
          </>
        )}
      </>
    );

  return (
    <section
      className="tm-card"
      aria-labelledby="tm-h"
      onFocus={() => {
        cardFocused.current = true;
      }}
      onBlur={() => {
        cardFocused.current = false;
      }}
    >
      <p className="tm-said" role="status">
        {showsUnreachable && local.said !== t('cueTexts.stopped') ? '' : local.said}
      </p>
      {body}
    </section>
  );
}

function Aside({ said }: { said: string }) {
  return (
    <p className="tm-text tm-aside" dir="auto">
      <Glyph name="clock" size={22} weight={2.2} />
      {said}
    </p>
  );
}

function Head({ icon, title }: { icon: 'phone' | 'clock'; title: string }) {
  return (
    <div className="tm-head">
      <Glyph name={icon} size={26} weight={2.2} />
      <h2 id="tm-h" className="tm-title">
        {title}
      </h2>
    </div>
  );
}

function Refused({
  message,
  alert = false,
  id,
}: {
  message: string;
  alert?: boolean;
  id?: string;
}) {
  return (
    <div className="field-error tm-refusal" id={id} role={alert ? 'alert' : undefined}>
      <span className="mark mark-broken" aria-hidden="true">
        ✕
      </span>
      <p>{message}</p>
    </div>
  );
}

function NumberForm({
  local,
  set,
  busy,
  host,
  whatsAppFirst,
  field,
  onSend,
  onLeave,
  keepLabel,
  pressLine,
}: {
  local: Local;
  set: (next: Partial<Local>) => void;
  busy: boolean;
  host: string;
  whatsAppFirst: boolean | null;
  field: RefObject<HTMLInputElement | null>;
  onSend: () => void;
  onLeave: () => void;
  keepLabel: string | null;
  pressLine: ReactNode;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const countries = useMemo(
    () => countryChoices(locale).filter(({ code }) => callingCode(code) != null),
    [locale],
  );
  const refusal =
    local.refusal === 'suppressed'
      ? t('cueTexts.suppressed', { host })
      : local.refusal === 'country'
        ? t('cueTexts.noCountryPrice')
        : local.refusal === 'today'
          ? t('cueTexts.today')
          : local.refusal === 'link'
            ? t('cueTexts.link', { host })
            : null;
  const wrong = local.numberLine ?? refusal;
  const channel: CueTextChannel | null =
    whatsAppFirst == null ? null : whatsAppFirst ? 'whatsapp' : 'sms';

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSend();
  }

  return (
    <form className="tm-form" noValidate onSubmit={submit}>
      <div className={wrong == null ? 'field' : 'field field-wrong'}>
        <label htmlFor="tm-number">{t('cueTexts.number')}</label>
        <div className="tm-number-row">
          <select
            className="input tm-country"
            aria-label={t('cueTexts.country')}
            value={local.country}
            disabled={busy}
            onChange={(event) =>
              set({ country: event.target.value, numberLine: null, refusal: null, press: null })
            }
          >
            <option value="" disabled hidden />
            {countries.map(({ code, name }) => (
              <option key={code} value={code} aria-label={name}>
                {`${code} ${callingCode(code) ?? ''}`}
              </option>
            ))}
          </select>
          <input
            ref={field}
            className={wrong == null ? 'input tm-number' : 'input input-wrong tm-number'}
            id="tm-number"
            type="tel"
            autoComplete="tel-national"
            value={local.typed}
            {...offField(busy)}
            aria-invalid={wrong != null}
            aria-describedby={wrong == null ? 'tm-channel' : 'tm-number-line tm-channel'}
            onChange={(event) => set({ typed: event.target.value, press: null })}
          />
        </div>
        {wrong != null && <Refused id="tm-number-line" message={wrong} alert />}
        {channel != null && (
          <p className="tm-text tm-help" id="tm-channel">
            <Glyph name={channel === 'whatsapp' ? 'whatsApp' : 'sms'} size={22} />
            {channel === 'whatsapp'
              ? t('cueTexts.channelWhatsApp', { host })
              : t('cueTexts.channelSms', { host })}
          </p>
        )}
      </div>
      <div className="tm-acts is-stacked">
        <button
          className="button button-primary tm-button tm-primary"
          type="submit"
          aria-busy={busy}
          aria-describedby={local.press == null ? undefined : 'tm-press'}
        >
          {busy ? t('cueTexts.sending') : t('cueTexts.sendCode')}
        </button>
        <PrivacyLink className="is-card" />
        <button
          className="button button-secondary tm-button"
          type="button"
          {...offButton(busy)}
          onClick={onLeave}
        >
          {keepLabel ?? t('cueTexts.notNow')}
        </button>
      </div>
      {pressLine}
    </form>
  );
}

function CodeStep({
  code,
  changing,
  field,
  busy,
  pressLine,
  onVerify,
  onResend,
  onChange,
}: {
  code: NonNullable<CueTexts['code']>;
  changing: boolean;
  field: RefObject<HTMLInputElement | null>;
  busy: boolean;
  pressLine: ReactNode;
  onVerify: (typed: string, refused: (error: unknown) => void) => Promise<void>;
  onResend: (resent: () => void, wait: (error: unknown) => void) => Promise<void>;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [status, setStatus] = useState<CodeStatus>(() =>
    openingStatus({ kind: 'entering' }, code.codeState),
  );
  const [blank, setBlank] = useState<string | null>(null);
  const resending = useResendCountdown(
    { resend: 'verifyPhone.resend', resendIn: 'verifyPhone.resendIn' },
    code.cooldownSeconds,
  );
  const whatsApp = code.channel === 'whatsapp';
  const dead = status.kind === 'expired' || status.kind === 'exhausted' ? status.kind : null;
  const waiting = resending.cooldown > 0;
  const wrong =
    status.kind === 'wrong'
      ? t('cueTexts.wrong')
      : status.kind === 'failed'
        ? t('verifyPhone.failedBody')
        : null;
  const fieldLine = blank ?? wrong;

  function verify(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;

    const shortBy =
      typed === ''
        ? t(whatsApp ? 'cueTexts.codeBlankWhatsApp' : 'cueTexts.codeBlankSms', {
            count: code.length,
          })
        : typed.length < code.length
          ? t('cueTexts.codeShort', { count: code.length })
          : null;
    setBlank(shortBy);
    if (shortBy != null) return field.current?.focus();

    setStatus({ kind: 'verifying' });
    void onVerify(typed, (error) => {
      setStatus(codeRefusal(error));
      field.current?.focus();
      field.current?.select();
    }).then(() => setStatus((now) => (now.kind === 'verifying' ? { kind: 'entering' } : now)));
  }

  function resend(): void {
    void resending.once(() =>
      onResend(
        () => {
          setStatus({ kind: 'entering' });
          setTyped('');
        },
        (error) => {
          const seconds = retryAfter(error);
          if (seconds != null) resending.countDown(seconds);
        },
      ),
    );
  }

  return (
    <>
      <p className="tm-text">
        {whatsApp
          ? t('cueTexts.sentWhatsApp', { number: code.number })
          : t('cueTexts.sentSms', { number: code.number })}
      </p>
      {dead != null ? (
        <Refused
          alert
          message={`${t(dead === 'expired' ? 'verifyPhone.expiredTitle' : 'verifyPhone.exhaustedTitle')}. ${t(dead === 'expired' ? 'cueTexts.expired' : 'verifyPhone.exhaustedBody')}`}
        />
      ) : (
        <form className="tm-form" noValidate onSubmit={verify}>
          <div className={fieldLine == null ? 'field' : 'field field-wrong'}>
            <label htmlFor="tm-code">
              {whatsApp ? t('cueTexts.codeLabelWhatsApp') : t('cueTexts.codeLabelSms')}
            </label>
            <input
              ref={field}
              className={fieldLine == null ? 'input tm-code' : 'input input-wrong tm-code'}
              id="tm-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoCapitalize="none"
              autoCorrect="off"
              maxLength={code.length}
              value={typed}
              {...offField(busy)}
              aria-invalid={fieldLine != null}
              aria-describedby={fieldLine == null ? undefined : 'tm-code-line'}
              onChange={(event) => {
                setTyped(codeDigits(event.target.value));
                setBlank(null);
                if (status.kind === 'wrong' || status.kind === 'failed')
                  setStatus({ kind: 'entering' });
              }}
            />
            {fieldLine != null && <Refused id="tm-code-line" message={fieldLine} alert />}
          </div>
          <div className="tm-acts">
            <button
              className="button button-primary tm-button tm-primary"
              type="submit"
              aria-busy={busy}
              aria-describedby={pressLine == null ? undefined : 'tm-press'}
            >
              {busy
                ? t('cueTexts.checking')
                : changing
                  ? t('cueTexts.useNumber')
                  : t('cueTexts.turnOn')}
            </button>
          </div>
          {pressLine}
        </form>
      )}
      {dead != null ? (
        <div className="tm-acts">
          {waiting ? (
            <p>{resending.label}</p>
          ) : (
            <button
              className="button button-primary tm-button tm-primary"
              type="button"
              aria-describedby={pressLine == null ? undefined : 'tm-press'}
              onClick={resend}
            >
              {resending.label}
            </button>
          )}
          {pressLine}
          <p className="tm-said" role="status">
            {resending.status}
          </p>
        </div>
      ) : (
        <div className="tm-resend">
          <p className="tm-resend-line">
            <span>{t('onboarding.noCode')}</span>
            <button
              className="link-button tm-link"
              type="button"
              aria-describedby={pressLine == null ? undefined : 'tm-press'}
              {...resending.button}
              onClick={resend}
            >
              {resending.label}
            </button>
          </p>
          <p className="tm-resend-note">{t('verifyPhone.resendNote')}</p>
          <p className="tm-said" role="status">
            {resending.status}
          </p>
        </div>
      )}
      <p className="tm-text tm-wrong-number">
        <span>{t('verifyPhone.wrongNumber')}</span>
        <button className="link-button tm-link" type="button" onClick={onChange}>
          {t('verifyPhone.changeIt')}
        </button>
      </p>
    </>
  );
}

/** Preview as {owner}: the Off card with Text me doing nothing, so a press there doesn't look broken. */
export function TextMePreview({ line }: { line: TextLine }) {
  const { t } = useTranslation();

  if (line.kind === 'gone') return null;

  return (
    <section className="tm-card" aria-labelledby="tm-h">
      <Head icon="phone" title={t('cueTexts.offer')} />
      <button
        className="button button-primary tm-button tm-primary"
        type="button"
        aria-disabled="true"
        aria-describedby="tm-preview"
      >
        {t('cueTexts.textMe')}
      </button>
      <p className="tm-text tm-help" id="tm-preview">
        {t('cueTexts.preview')}
      </p>
    </section>
  );
}

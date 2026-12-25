import { callingCode } from '@soirely/domain';
import { type FormEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { offButton } from '../offButton.ts';
import { offField } from '../offField.ts';
import type { CueLang } from './cueLinks.ts';
import { AfterResendWait, CodeField, Resend, useBusy } from './parts.tsx';
import { PrivacyLink } from './PrivacyLink.tsx';
import { COUNTRIES, SAMPLE } from './rules.ts';
import { DEAD_TITLE, EXHAUSTED, useCodeCheck } from './useCodeCheck.ts';
import {
  ANSWERS,
  type Answer,
  type Channel,
  type NoText,
  type OnWords,
  TEXT_ME_WORDS as W,
  type TextLine,
  capRefusal,
  channelOf,
  maskedNumber,
  numberCheck,
  waitingSaid,
} from './textMe.ts';
import './textMe.css';
import { type Card, type Press, afterStop } from './useTextMe.ts';

const COUNTRY_CHOICES = COUNTRIES.filter(({ code }) => callingCode(code) != null);

export function TextMeCard({
  card,
  set,
  line,
  offline,
  tooClose,
  waiting,
  words,
  lang,
}: {
  card: Card;
  set: (next: Partial<Card>) => void;
  line: TextLine;
  offline: boolean;
  /** The cues too close for a text, worked out at the moment the code is right. */
  tooClose: () => NoText[];
  /** The cues still ahead whose text waits for credits. */
  waiting: readonly string[];
  words: OnWords;
  lang: CueLang;
}) {
  const [busy, after] = useBusy();
  const numberField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const textMeButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (card.focus == null) return;

    const target = {
      number: numberField,
      code: codeField,
      change: changeButton,
      textMe: textMeButton,
      keep: keepButton,
    }[card.focus];
    target.current?.focus();
    set({ focus: null });
  });

  if (line.kind === 'gone') return null;

  const kept = card.on == null ? '' : maskedNumber(card.on.e164);

  function startEntering(changing: boolean, stoppedInForm = false): void {
    set({
      step: 'entering',
      changing,
      stoppedInForm,
      typed: '',
      numberLine: null,
      refusal: null,
      press: null,
      pending: null,
      focus: 'number',
    });
  }

  function leave(): void {
    set({
      step: card.on != null ? 'on' : card.stoppedInForm ? 'stopped' : 'off',
      changing: false,
      stoppedInForm: false,
      numberLine: null,
      refusal: null,
      press: null,
      pending: null,
      focus: card.on == null ? 'textMe' : 'change',
    });
  }

  function sendCode(again: boolean): void {
    if (busy) return;

    const checked = numberCheck(card.typed, card.country);
    if (checked.line != null) {
      set({ numberLine: checked.line, refusal: null, press: null, focus: 'number' });
      return;
    }
    if (offline) {
      set({ press: 'offline', numberLine: null, refusal: null });
      return;
    }

    after(() => {
      const cap = capRefusal(card.codesToday, card.codesEver);
      const answer =
        checked.e164 == null && card.answer !== 'noAnswer' ? 'unreachable' : card.answer;

      if (answer === 'noAnswer') {
        set({ press: 'noAnswer', refusal: null });
      } else if (cap != null || answer === 'suppressed' || answer === 'country') {
        set({
          step: 'entering',
          refusal: cap ?? (answer === 'country' ? 'country' : 'suppressed'),
          press: null,
          pending: null,
          focus: 'number',
        });
      } else if (answer === 'credits') {
        set(
          card.changing
            ? { step: 'kept', press: null, pending: null, said: W.kept(kept), focus: 'keep' }
            : { step: 'cantSend', press: null, pending: null, typed: '', said: W.cantSend },
        );
      } else {
        const dialled = `${callingCode(card.country) ?? ''}${card.typed.replace(/\D/g, '')}`;
        const pending = { e164: checked.e164 ?? dialled, channel: channelOf(card.country) };
        const counted = { codesToday: card.codesToday + 1, codesEver: card.codesEver + 1 };

        set(
          answer === 'unreachable'
            ? { ...counted, step: 'unreachable', pending, press: null, refusal: null }
            : {
                ...counted,
                step: 'code',
                pending,
                opening: null,
                press: null,
                refusal: null,
                round: card.round + (again ? 1 : 0),
                said: W.sent(pending.channel, maskedNumber(pending.e164)),
                focus: 'code',
              },
        );
      }
    });
  }

  function turnedOn(): void {
    if (card.pending == null) return;

    const number = { ...card.pending, noText: tooClose(), noCredits: [], waiting: [] };
    set({
      step: 'on',
      on: number,
      changing: false,
      stoppedInForm: false,
      pending: null,
      typed: '',
      press: null,
      said: W.onSaid(maskedNumber(number.e164)),
      focus: 'change',
    });
  }

  function creditsShort(): void {
    set(
      card.changing
        ? { step: 'kept', pending: null, press: null, said: W.kept(kept), focus: 'keep' }
        : { step: 'cantSend', pending: null, typed: '', press: null, said: W.cantSend },
    );
  }

  function stop(): void {
    if (busy) return;
    if (offline) {
      set({ press: 'offline' });
      return;
    }

    after(() => {
      if (card.answer === 'noAnswer') {
        set({ press: 'noAnswer' });
        return;
      }

      set({ step: 'stopped', on: null, press: null, said: words.stopped, focus: 'textMe' });
    });
  }

  const pressLine =
    card.press == null ? null : (
      <p className="tm-press" id="tm-press">
        <Glyph name={card.press === 'offline' ? 'wifiOff' : 'refresh'} size={22} weight={2.2} />
        {card.press === 'offline' ? words.offline : words.noAnswer}
      </p>
    );

  return (
    <section className="tm-card" aria-labelledby="tm-h">
      <p className="tm-said" role="status">
        {card.said}
      </p>
      {card.on != null && !card.changing ? (
        <>
          <div className="tm-head">
            <span className="tm-badge">
              <Glyph name="tick" size={20} weight={3} />
            </span>
            <h2 id="tm-h" className="tm-title">
              {words.textsOn}
            </h2>
          </div>
          <p className="tm-text">{words.onLine(kept)}</p>
          {[
            ...card.on.noText.map((one) => words.tooClose(one)),
            ...card.on.noCredits.map(words.noCredits),
            ...waiting.map(words.waiting),
          ].map((said) => (
            <p key={said} className="tm-text tm-aside">
              <Glyph name="clock" size={22} weight={2.2} />
              {said}
            </p>
          ))}
          <div className="tm-acts">
            <button
              ref={changeButton}
              className="button button-secondary tm-button"
              type="button"
              onClick={() => startEntering(true)}
            >
              {words.changeNumber}
            </button>
            <button
              className="button button-secondary tm-button"
              type="button"
              aria-busy={busy}
              aria-describedby={card.press == null ? undefined : 'tm-press'}
              {...offButton(busy)}
              onClick={stop}
            >
              {busy ? words.stopping : words.stopTexts}
            </button>
          </div>
          {pressLine}
        </>
      ) : (
        <>
          <Head card={card} line={line} words={words} />
          {card.step === 'cantSend' && (
            <p className="tm-text tm-aside">
              <span className="mark mark-attention tm-mark" aria-hidden="true">
                !
              </span>
              {W.cantSend}
            </p>
          )}
          {(card.step === 'off' || card.step === 'stopped') && line.kind === 'offer' && (
            <>
              <button
                ref={textMeButton}
                className="button button-primary tm-button tm-primary"
                type="button"
                onClick={() => startEntering(false)}
              >
                {words.textMe}
              </button>
              <PrivacyLink className="is-card" lang={lang} />
            </>
          )}
          {card.step === 'entering' && (
            <NumberForm
              card={card}
              set={set}
              busy={busy}
              field={numberField}
              onSend={() => sendCode(false)}
              onLeave={leave}
              pressLine={pressLine}
              lang={lang}
            />
          )}
          {card.step === 'unreachable' && card.pending != null && (
            <>
              <div className="field-error tm-refusal" role="alert">
                <span className="mark mark-broken" aria-hidden="true">
                  ✕
                </span>
                <p>{W.unreachable(maskedNumber(card.pending.e164, card.country))}</p>
              </div>
              <div className="tm-acts">
                <button
                  className="button button-primary tm-button tm-primary"
                  type="button"
                  onClick={() => startEntering(card.changing, card.stoppedInForm)}
                >
                  {W.changeIt}
                </button>
              </div>
            </>
          )}
          {card.step === 'code' && card.pending != null && (
            <CodeStep
              key={card.round}
              card={card}
              pending={card.pending}
              field={codeField}
              offline={offline}
              pressLine={pressLine}
              onPress={(press) => set({ press })}
              onRight={turnedOn}
              onCredits={creditsShort}
              onResend={() => sendCode(true)}
              onChange={() => startEntering(card.changing, card.stoppedInForm)}
            />
          )}
          {card.step === 'kept' && (
            <>
              <div className="field-error tm-refusal">
                <span className="mark mark-broken" aria-hidden="true">
                  ✕
                </span>
                <p>{W.kept(kept)}</p>
              </div>
              <div className="tm-acts">
                <button
                  ref={keepButton}
                  className="button button-primary tm-button tm-primary"
                  type="button"
                  onClick={leave}
                >
                  {W.keep(kept)}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Head({ card, line, words }: { card: Card; line: TextLine; words: OnWords }) {
  if (card.changing)
    return (
      <div className="tm-head">
        <Glyph name="phone" size={26} weight={2.2} />
        <h2 id="tm-h" className="tm-title">
          {W.changeNumber}
        </h2>
      </div>
    );
  if (line.kind === 'soon' && (card.step === 'off' || card.step === 'stopped'))
    return (
      <div className="tm-head">
        <Glyph name="clock" size={26} weight={2.2} />
        <h2 id="tm-h" className="tm-title">
          {W.soon(line.n)}
        </h2>
      </div>
    );

  return (
    <>
      {(card.step === 'stopped' || card.stoppedInForm) && (
        <p className="tm-text tm-aside">
          <Glyph name="slash" size={22} weight={2.2} />
          {words.stopped}
        </p>
      )}
      <div className="tm-head">
        <Glyph name="phone" size={26} weight={2.2} />
        <h2 id="tm-h" className="tm-title">
          {words.offer}
        </h2>
      </div>
    </>
  );
}

function NumberForm({
  card,
  set,
  busy,
  field,
  onSend,
  onLeave,
  pressLine,
  lang,
}: {
  card: Card;
  set: (next: Partial<Card>) => void;
  busy: boolean;
  field: RefObject<HTMLInputElement | null>;
  onSend: () => void;
  onLeave: () => void;
  pressLine: ReactNode;
  lang: CueLang;
}) {
  const refusal =
    card.refusal == null
      ? null
      : { suppressed: W.suppressed, country: W.noCountryPrice, today: W.today, link: W.link }[
          card.refusal
        ];
  const wrong = card.numberLine ?? refusal;
  const described = [wrong == null ? null : 'tm-number-line', 'tm-channel'].join(' ').trim();

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSend();
  }

  return (
    <form className="tm-form" noValidate onSubmit={submit}>
      <div className="demo-field">
        <label htmlFor="tm-number">{W.number}</label>
        <div className="tm-number-row">
          <select
            className="demo-input tm-country"
            aria-label={W.country}
            value={card.country}
            disabled={busy}
            onChange={(event) =>
              set({ country: event.target.value, numberLine: null, refusal: null, press: null })
            }
          >
            {COUNTRY_CHOICES.map(({ code, name }) => (
              <option key={code} value={code} aria-label={name}>
                {`${code} ${callingCode(code) ?? ''}`}
              </option>
            ))}
          </select>
          <input
            ref={field}
            className="demo-input tm-number"
            id="tm-number"
            type="tel"
            autoComplete="tel"
            value={card.typed}
            {...offField(busy)}
            aria-invalid={wrong != null}
            aria-describedby={described}
            onChange={(event) => set({ typed: event.target.value, press: null })}
          />
        </div>
        {wrong != null && (
          <div className="field-error tm-refusal" id="tm-number-line" role="alert">
            <span className="mark mark-broken" aria-hidden="true">
              ✕
            </span>
            <p>{wrong}</p>
          </div>
        )}
        <p className="tm-text tm-help" id="tm-channel">
          <Glyph name={channelOf(card.country) === 'whatsapp' ? 'whatsApp' : 'sms'} size={22} />
          {W.channel(channelOf(card.country))}
        </p>
      </div>
      <div className="tm-acts is-stacked">
        <button
          className="button button-primary tm-button tm-primary"
          type="submit"
          aria-busy={busy}
          aria-describedby={card.press == null ? undefined : 'tm-press'}
        >
          {busy ? W.sending : W.sendCode}
        </button>
        <PrivacyLink className="is-card" lang={lang} />
        <button
          className="button button-secondary tm-button"
          type="button"
          {...offButton(busy)}
          onClick={onLeave}
        >
          {card.changing ? W.keep(card.on == null ? '' : maskedNumber(card.on.e164)) : W.notNow}
        </button>
      </div>
      {pressLine}
    </form>
  );
}

function CodeStep({
  card,
  pending,
  field,
  offline,
  pressLine,
  onPress,
  onRight,
  onCredits,
  onResend,
  onChange,
}: {
  card: Card;
  pending: { e164: string; channel: Channel };
  field: RefObject<HTMLInputElement | null>;
  offline: boolean;
  pressLine: ReactNode;
  onPress: (press: Press | null) => void;
  onRight: () => void;
  onCredits: () => void;
  onResend: () => void;
  onChange: () => void;
}) {
  const check = useCodeCheck(card.opening ?? '', {
    from: W.codeFrom(pending.channel),
    wrong: W.wrong,
  });
  const { code, line, dead } = check;
  const [busy, after] = useBusy();
  const [sentAt] = useState(() => Date.now());

  function verify(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy) return;

    if (check.refused()) {
      field.current?.focus();
      return;
    }
    if (offline) {
      onPress('offline');
      return;
    }

    after(() => {
      if (card.answer === 'noAnswer') return onPress('noAnswer');
      if (card.answer === 'expired') return check.expire();
      if (!check.right()) {
        if (!check.wrongTry()) return;

        field.current?.focus();
        field.current?.select();
        return;
      }
      if (card.answer === 'credits') return onCredits();

      onRight();
    });
  }

  return (
    <>
      <p className="tm-text">{W.sent(pending.channel, maskedNumber(pending.e164))}</p>
      {dead != null ? (
        <div className="field-error tm-refusal" role="alert">
          <span className="mark mark-broken" aria-hidden="true">
            ✕
          </span>
          <p>{`${DEAD_TITLE[dead]}. ${dead === 'expired' ? W.expired : EXHAUSTED}`}</p>
        </div>
      ) : (
        <form className="tm-form" noValidate onSubmit={verify}>
          <CodeField
            id="tm-code"
            label={W.codeLabel(pending.channel)}
            line={line}
            field={field}
            value={code}
            busy={busy}
            boxed
            onChange={(typed) => {
              check.type(typed);
              onPress(null);
            }}
          />
          <div className="tm-acts">
            <button
              className="button button-primary tm-button tm-primary"
              type="submit"
              aria-busy={busy}
              aria-describedby={card.press == null ? undefined : 'tm-press'}
            >
              {busy ? W.checking : card.changing ? W.useNumber : W.turnOn}
            </button>
          </div>
          {pressLine}
        </form>
      )}
      {dead != null ? (
        <div className="tm-acts">
          <AfterResendWait sentAt={dead === 'exhausted' ? sentAt : null}>
            <button
              className="button button-primary tm-button tm-primary"
              type="button"
              onClick={onResend}
            >
              {W.sendNew}
            </button>
          </AfterResendWait>
        </div>
      ) : (
        <Resend onResend={onResend} />
      )}
      <p className="tm-text tm-wrong-number">
        <span>{W.wrongNumber}</span>
        <button className="link-button tm-link" type="button" onClick={onChange}>
          {W.changeIt}
        </button>
      </p>
    </>
  );
}

/** Preview as {owner}: the Off card with Text me doing nothing, so a press there doesn't look broken. */
export function TextMePreview({ line }: { line: TextLine }) {
  if (line.kind === 'gone') return null;

  return (
    <section className="tm-card" aria-labelledby="tm-h">
      <div className="tm-head">
        <Glyph name="phone" size={26} weight={2.2} />
        <h2 id="tm-h" className="tm-title">
          {W.offer}
        </h2>
      </div>
      <button
        className="button button-primary tm-button tm-primary"
        type="button"
        aria-disabled="true"
        aria-describedby="tm-preview"
      >
        {W.textMe}
      </button>
      <p className="tm-text tm-help" id="tm-preview">
        {W.preview}
      </p>
    </section>
  );
}

/** The demo's own panel: what the server answers next, and what the number and the night do meanwhile. */
export function TextMeDemo({
  card,
  set,
  ahead,
  words,
}: {
  card: Card;
  set: (next: Partial<Card>) => void;
  /** The titles of the owner's cues not yet started. */
  ahead: readonly string[];
  words: OnWords;
}) {
  const on = card.on;
  const texted = ahead.filter((title) => on?.noText.every((one) => one.title !== title));
  const waits = texted.filter((title) => on?.waiting.includes(title));

  function nowWaiting(waiting: readonly string[]): void {
    if (on == null) return;

    set({ on: { ...on, waiting }, said: waitingSaid(on.waiting, waiting, ahead, words) });
  }

  return (
    <div className="tm-demo">
      <label className="tm-demo-answer">
        <span>The server answers the next press:</span>
        <select
          className="demo-input"
          value={card.answer}
          onChange={(event) => set({ answer: event.target.value as Answer })}
        >
          {ANSWERS.map(({ value, name }) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p>{`The right code is ${SAMPLE.code}. Codes for this link: ${card.codesToday} in 24 hours, ${card.codesEver} in all.`}</p>
      <div className="cue-demo-acts">
        {card.on != null && (
          <button
            type="button"
            className="rv-act"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => set(afterStop(card, words.stopped))}
          >
            STOP from the number
          </button>
        )}
        {on != null && !on.noCredits.includes('First dance') && (
          <button
            type="button"
            className="rv-act"
            onClick={() => set({ on: { ...on, noCredits: [...on.noCredits, 'First dance'] } })}
          >
            Move First dance to this owner, with no credits for its text
          </button>
        )}
        {on != null &&
          texted.map((title) => (
            <button
              key={title}
              type="button"
              className="rv-act"
              onClick={() =>
                nowWaiting(
                  waits.includes(title) ? waits.filter((one) => one !== title) : [...waits, title],
                )
              }
            >
              {waits.includes(title)
                ? `Credits return for the ${title} text`
                : `A refund or reversal takes the credits for the ${title} text`}
            </button>
          ))}
        {texted.length - waits.length > 1 && (
          <button type="button" className="rv-act" onClick={() => nowWaiting(texted)}>
            A refund or reversal takes the credits for every text ahead
          </button>
        )}
        {waits.length > 1 && (
          <button type="button" className="rv-act" onClick={() => nowWaiting([])}>
            Credits return for every text ahead
          </button>
        )}
        {card.step === 'cantSend' && (
          <button
            type="button"
            className="rv-act"
            onClick={() => set({ step: 'off', said: '', answer: 'ok' })}
          >
            Credits topped up
          </button>
        )}
      </div>
    </div>
  );
}

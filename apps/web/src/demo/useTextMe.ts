import { useState } from 'react';

import {
  type Answer,
  type CardStart,
  type Channel,
  type CodeOpening,
  type NoText,
  type Refusal,
  type Step,
  TEXT_COUNTRY,
  TEXT_ME_WORDS as W,
  channelOf,
  maskedNumber,
  numberCheck,
} from './textMe.ts';

export interface OnNumber {
  e164: string;
  channel: Channel;
  noText: readonly NoText[];
  noCredits: readonly string[];
  waiting: readonly string[];
}

export type Press = 'offline' | 'noAnswer';
export type Focus = 'number' | 'code' | 'change' | 'textMe' | 'keep' | null;

export interface Card {
  step: Step;
  on: OnNumber | null;
  changing: boolean;
  /** A STOP turned the old number off during Change number, and the change goes on (sc-209657). */
  stoppedInForm: boolean;
  country: string;
  typed: string;
  numberLine: string | null;
  refusal: Refusal | null;
  pending: { e164: string; channel: Channel } | null;
  opening: CodeOpening | null;
  codesToday: number;
  codesEver: number;
  press: Press | null;
  said: string;
  answer: Answer;
  round: number;
  focus: Focus;
}

function cardOf(start: CardStart): Card {
  const country = start.country ?? TEXT_COUNTRY;
  const checked = start.check === true ? numberCheck(start.typed ?? '', country).line : null;

  return {
    step: start.step,
    on: start.on == null ? null : { ...start.on },
    changing: start.changing ?? false,
    stoppedInForm: start.stoppedInForm ?? false,
    country,
    typed: start.typed ?? '',
    numberLine: checked,
    refusal: start.refusal ?? null,
    pending: start.pending == null ? null : { e164: start.pending, channel: channelOf(country) },
    opening: start.opening ?? null,
    codesToday: start.codesToday ?? (start.pending == null ? 0 : 1),
    codesEver: start.codesEver ?? (start.pending == null ? 0 : 1),
    press: start.press ?? null,
    said: '',
    answer: 'ok',
    round: 0,
    focus: null,
  };
}

const IN_FORM: ReadonlySet<Step> = new Set(['entering', 'code', 'unreachable']);

/** A STOP sent from the number: a change under way keeps its step and what was typed, anything else is Stopped. */
export function afterStop(card: Card, said: string): Partial<Card> {
  const stoppedInForm = card.changing && IN_FORM.has(card.step);

  return {
    step: stoppedInForm ? card.step : 'stopped',
    stoppedInForm,
    on: null,
    changing: false,
    press: null,
    said,
  };
}

/** The credits refusal, answered for the card as it now is: a STOP during the wait leaves no number to keep. */
export function afterCredits(now: Card): Partial<Card> {
  if (now.changing && now.on != null)
    return {
      step: 'kept',
      pending: null,
      press: null,
      said: W.kept(maskedNumber(now.on.e164)),
      focus: 'keep',
    };

  return { step: 'cantSend', pending: null, typed: '', press: null, said: W.cantSend };
}

export type SetCard = (next: Partial<Card> | ((now: Card) => Partial<Card>)) => void;

/** The card's state, held by the page so the demo's own panel can answer for the server and the number. */
export function useTextMe(start: CardStart): [Card, SetCard] {
  const [card, setCard] = useState<Card>(() => cardOf(start));

  return [
    card,
    (next) => setCard((was) => ({ ...was, ...(typeof next === 'function' ? next(was) : next) })),
  ];
}

import {
  ApiError,
  type SupportCorrected,
  type SupportCreditLine,
  type SupportCreditLineFacts,
  type SupportCreditRequest,
  type SupportCredits,
} from '@soirely/api-client';
import { moneyLanguage, readWhole } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../api.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { Ask, AskAlert, Dialog, Field } from '../../components/SettingsParts.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { focusLost } from '../../layers.ts';
import { lineWords, signedCredits } from '../app/settings/creditLines.ts';
import { CardOf } from './supportBillingCards.tsx';
import { useCard } from './supportBillingRead.ts';
import { supportDay } from './supportBillingWords.ts';
import '../../components/SettingsParts.css';
import '../../components/desk.css';
import './supportCredits.css';

type Usable = SupportCreditLine & { creditBack: NonNullable<SupportCreditLine['creditBack']> };

type Action = { kind: 'grant' } | { kind: 'creditBack'; line: Usable };

type How = 'approve' | 'decline' | 'withdraw';

type Deciding = { request: SupportCreditRequest; how: How; refused: number | null };

interface CreditForm {
  amount: string;
  reason: string;
}

type CreditErrors = Partial<Record<keyof CreditForm, string>>;

const BLANK: CreditForm = { amount: '', reason: '' };

const k = (key: string) => `support.billing.credits.${key}`;

function credits(count: number, t: TFunction): string {
  return t(k('count'), { count });
}

/** A day's use of one channel, as the console names it: "WhatsApp · 312 messages, 9 Dec 2026". */
function factsName(facts: SupportCreditLineFacts, locale: string, timeZone: string, t: TFunction) {
  return t(k('lineName'), {
    what: t(`planAndBilling.entries.${facts.channel}`, { count: facts.units }),
    day: supportDay(facts.date, locale, timeZone),
  });
}

function lineName(line: SupportCreditLine, locale: string, timeZone: string, t: TFunction) {
  return t(k('lineName'), {
    what: lineWords(line, t),
    day: supportDay(line.at, locale, timeZone),
  });
}

function requestName(request: SupportCreditRequest, t: TFunction): string {
  return t(k(request.kind === 'grant' ? 'grantWhat' : 'creditBackWhat'), {
    count: request.credits,
  });
}

function atLine(iso: string, locale: string, t: TFunction): string {
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(iso));

  return t(k('atLine'), { day: supportDay(iso, locale, 'UTC'), time });
}

/** What the client can say before sending; the API says the same again. */
function checkCredits(
  form: CreditForm,
  left: number | null,
  locale: string,
  t: TFunction,
): CreditErrors {
  const errors: CreditErrors = {};
  const amount = readWhole(form.amount, moneyLanguage(locale));
  if (form.amount.trim() === '') errors.amount = t(k('amountBlank'));
  else if (amount == null || amount < 1) errors.amount = t(k('amountWhole'));
  else if (left === 0) errors.amount = t(k('noneLeft'));
  else if (left != null && amount > left) errors.amount = t(k('amountLeft'), { left });
  if (form.reason.trim() === '') errors.reason = t(k('reasonBlank'));

  return errors;
}

function onlyLeft(left: number, t: TFunction): string {
  return left === 0 ? t(k('noneLeft')) : t(k('onlyLeft'), { count: left });
}

/** A refused approval: earlier credit backs leave its line less than it asks for. */
function leftOf(error: unknown): number | null {
  return error instanceof ApiError && error.status === 409 && typeof error.problem.left === 'number'
    ? error.problem.left
    : null;
}

/** sc-147455: the Credits card, where support grants credits, credits back a line, and decides another agent's request. */
export function CreditsCard({
  organisationId,
  organisation,
}: {
  organisationId: string;
  organisation: string;
}) {
  const { t } = useTranslation();
  const read = useCard(useCallback(() => api.supportCredits(organisationId), [organisationId]));
  const [acting, setActing] = useState<Action | null>(null);
  const [deciding, setDeciding] = useState<Deciding | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const { readAgain } = read;
  const refocus = useRef(false);

  const readAfterDialog = useCallback(() => {
    refocus.current = true;
    readAgain();
  }, [readAgain]);

  useEffect(() => {
    if (read.state.kind !== 'loaded' || !refocus.current) return;
    refocus.current = false;
    if (focusLost()) document.getElementById('sb-credits')?.focus();
  }, [read.state]);

  const done = useCallback(
    (words: string) => {
      setTold(words);
      readAfterDialog();
    },
    [readAfterDialog],
  );

  return (
    <CardOf
      card="credits"
      read={read}
      renderActions={() => (
        <button type="button" className="button" onClick={() => setActing({ kind: 'grant' })}>
          {t(k('grant'))}
        </button>
      )}
    >
      {(value) => (
        <>
          <Credits
            credits={value}
            told={told}
            onCreditBack={(line) => setActing({ kind: 'creditBack', line })}
            onDecide={(request, how) => setDeciding({ request, how, refused: null })}
          />
          {acting != null && (
            <CreditDialog
              organisationId={organisationId}
              credits={value}
              action={acting}
              onDismiss={(refused) => {
                setActing(null);
                if (refused) readAfterDialog();
              }}
              onDone={(answer) => {
                setActing(null);
                done(toldOf(answer, false, value.approvalAbove, t));
              }}
            />
          )}
          {deciding != null && (
            <DecideAsk
              organisationId={organisationId}
              organisation={organisation}
              credits={value}
              deciding={deciding}
              onRefused={(refused) => setDeciding({ ...deciding, refused })}
              onKeep={() => setDeciding(null)}
              onDone={(answer) => {
                setDeciding(null);
                done(toldOf(answer, deciding.how === 'approve', value.approvalAbove, t));
              }}
            />
          )}
        </>
      )}
    </CardOf>
  );
}

function toldOf(
  answer: SupportCorrected,
  approved: boolean,
  above: number | null,
  t: TFunction,
): string {
  const added = credits(answer.credits, t);
  switch (answer.status) {
    case 'applied':
      return approved
        ? t(k('approved'), { credits: added, balance: credits(answer.balance, t) })
        : t(k('applied'), { credits: added, balance: credits(answer.balance, t) });
    case 'awaiting':
      return above == null
        ? t(k('savedAlways'), { credits: added })
        : t(k('saved'), { credits: added, above });
    case 'declined':
      return t(k('declined'));
    case 'withdrawn':
      return t(k('withdrawn'));
  }
}

function Credits({
  credits: card,
  told,
  onCreditBack,
  onDecide,
}: {
  credits: SupportCredits;
  told: string | null;
  onCreditBack: (line: Usable) => void;
  onDecide: (request: SupportCreditRequest, how: How) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const waiting = card.awaiting.reduce((sum, one) => sum + one.credits, 0);

  return (
    <>
      {told != null && (
        <div className="sw-notice is-done" role="status">
          <span className="sw-notice-mark" aria-hidden="true">
            <Glyph name="tick" size={15} weight={3} />
          </span>
          <p className="sw-notice-words">{told}</p>
        </div>
      )}
      <div className="sc-balance">
        <p className="sb-balance">
          <span className="ct-on">{t(k('balance'))}</span>
          <span className="sb-balance-n">{credits(card.balance, t)}</span>
        </p>
        {waiting > 0 && <p className="sc-waiting">{t(k('notInBalance'), { count: waiting })}</p>}
      </div>
      {card.awaiting.length > 0 && (
        <>
          <h3 className="sb-sub">{t(k('awaiting'))}</h3>
          <ul className="sb-rows">
            {card.awaiting.map((one) => (
              <AskedRow
                key={one.id}
                request={one}
                timeZone={card.timeZone}
                onDecide={(how) => onDecide(one, how)}
              />
            ))}
          </ul>
          <h3 className="sb-sub">{t(k('entries'))}</h3>
        </>
      )}
      {card.lines.length === 0 ? (
        <p className="sb-none">{t('support.billing.none.credits')}</p>
      ) : (
        <ul className="sb-rows sc-entries">
          {card.lines.map((line) => (
            <li key={line.key} className="sb-row sc-ledger">
              <span className="sb-when sc-when">{supportDay(line.at, locale, card.timeZone)}</span>
              <span className="sc-words">
                {lineWords(line, t)}
                {line.corrects != null && (
                  <span className="sc-for">
                    {t(k('forLine'), {
                      line: factsName(line.corrects, locale, card.timeZone, t),
                    })}
                  </span>
                )}
              </span>
              <span className="sb-amount sb-credits">{signedCredits(line.credits, locale)}</span>
              {line.creditBack == null ? (
                <span className="sc-no-action" />
              ) : line.creditBack.left === 0 ? (
                <span className="sc-act sc-spent">{t(k('creditedBackInFull'))}</span>
              ) : (
                <button
                  type="button"
                  className="desk-text sc-act"
                  aria-label={t(k('creditBackName'), {
                    line: lineName(line, locale, card.timeZone, t),
                  })}
                  onClick={() => onCreditBack({ ...line, creditBack: line.creditBack! })}
                >
                  {t(k('creditBack'))}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function AskedRow({
  request,
  timeZone,
  onDecide,
}: {
  request: SupportCreditRequest;
  timeZone: string;
  onDecide: (how: How) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const what = requestName(request, t);

  return (
    <li className="sb-row sc-asked">
      <span className="ct-strong sc-what">{what}</span>
      <span className="sc-acts">
        {request.mine ? (
          <button
            type="button"
            className="desk-text"
            aria-label={t(k('withdrawName'), { what })}
            onClick={() => onDecide('withdraw')}
          >
            {t(k('withdraw'))}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="desk-text"
              aria-label={t(k('declineName'), { what })}
              onClick={() => onDecide('decline')}
            >
              {t(k('decline'))}
            </button>
            <button
              type="button"
              className="desk-text"
              aria-label={t(k('approveName'), { what })}
              onClick={() => onDecide('approve')}
            >
              {t(k('approve'))}
            </button>
          </>
        )}
      </span>
      {request.line != null && (
        <span className="sc-line">
          {t(k('forLine'), { line: factsName(request.line, locale, timeZone, t) })}
        </span>
      )}
      <span className="sc-line sc-who">
        {t(k('askedBy'), {
          agent: request.askedBy,
          at: atLine(request.askedAt, locale, t),
          reason: request.reason,
        })}
      </span>
      {request.mine && <span className="sc-line sc-who">{t(k('yours'))}</span>}
    </li>
  );
}

function CreditDialog({
  organisationId,
  credits: card,
  action,
  onDismiss,
  onDone,
}: {
  organisationId: string;
  credits: SupportCredits;
  action: Action;
  onDismiss: (refused: boolean) => void;
  onDone: (answer: SupportCorrected) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const left = action.kind === 'creditBack' ? action.line.creditBack.left : null;
  const above = card.approvalAbove;
  const [form, setForm] = useState<CreditForm>(BLANK);
  const [pressed, setPressed] = useState(false);
  const [errors, setErrors] = useState<CreditErrors>({});
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState(false);
  const [focusFirst, setFocusFirst] = useState(0);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusFirst === 0) return;
    document.querySelector<HTMLElement>('.desk-dialog [aria-invalid="true"]')?.focus();
  }, [focusFirst]);

  const change = (next: CreditForm) => {
    setForm(next);
    if (!pressed) return;
    const now = checkCredits(next, left, locale, t);
    setErrors((shown) => {
      const kept: CreditErrors = {};
      for (const key of Object.keys(now) as (keyof CreditForm)[]) {
        const said = now[key];
        if (shown[key] != null && said != null) kept[key] = said;
      }

      return kept;
    });
  };

  const save = () => {
    if (sending) return;
    const found = checkCredits(form, left, locale, t);
    setPressed(true);
    setErrors(found);
    setFailed(false);
    if (Object.keys(found).length > 0) {
      setFocusFirst((n) => n + 1);
      return;
    }
    setSending(true);
    const amount = String(readWhole(form.amount, moneyLanguage(locale)));
    const reason = form.reason.trim();
    const sent =
      action.kind === 'grant'
        ? api.supportGrantCredits(organisationId, { credits: amount, reason })
        : api.supportCreditBack(organisationId, { line: action.line.key, credits: amount, reason });
    sent.then(onDone, (error: unknown) => {
      setSending(false);
      if (error instanceof ApiError && error.status === 422) {
        const said = error.fieldErrors();
        setErrors({
          ...(said.credits == null ? {} : { amount: said.credits }),
          ...(said.reason == null ? {} : { reason: said.reason }),
        });
        if (said.credits != null) setRefused(true);
        setFocusFirst((n) => n + 1);
        return;
      }
      setFailed(true);
    });
  };

  const grant = action.kind === 'grant';

  return (
    <Dialog
      title={t(k(grant ? 'grantTitle' : 'creditBackTitle'))}
      verb={t(k(grant ? 'grantVerb' : 'creditBackVerb'))}
      busy={sending ? t(k(grant ? 'granting' : 'creditingBack')) : undefined}
      locked={sending}
      first={first}
      onDismiss={() => {
        if (!sending) onDismiss(refused);
      }}
      onConfirm={save}
    >
      {failed && <AskAlert>{t(k('failed'))}</AskAlert>}
      {action.kind === 'creditBack' && (
        <dl className="ct-facts sc-facts">
          <div className="ct-fact">
            <dt>{t(k('line'))}</dt>
            <dd>{lineName(action.line, locale, card.timeZone, t)}</dd>
          </div>
          <div className="ct-fact">
            <dt>{t(k('used'))}</dt>
            <dd className="sc-figure">{credits(action.line.creditBack.used, t)}</dd>
          </div>
          <div className="ct-fact">
            <dt>{t(k('returned'))}</dt>
            <dd className="sc-figure">{credits(action.line.creditBack.returned, t)}</dd>
          </div>
          <div className="ct-fact">
            <dt>{t(k('left'))}</dt>
            <dd className="sc-figure ct-strong">{credits(action.line.creditBack.left, t)}</dd>
          </div>
        </dl>
      )}
      <Field
        label={t(k('amount'))}
        value={form.amount}
        inputRef={first}
        onChange={(amount) => change({ ...form, amount })}
        inputMode="numeric"
        help={amountHelp(left, above, t)}
        error={errors.amount ?? null}
      />
      <Field
        label={t(k('reason'))}
        value={form.reason}
        onChange={(reason) => change({ ...form, reason })}
        help={t(k('reasonHelp'))}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{t(k(grant ? 'grantSeen' : 'backSeen'))}</p>
    </Dialog>
  );
}

function amountHelp(left: number | null, above: number | null, t: TFunction): string {
  if (left == null) return above == null ? t(k('grantHelpAlways')) : t(k('grantHelp'), { above });

  return above == null ? t(k('backHelpAlways'), { left }) : t(k('backHelp'), { left, above });
}

const BUSY = { approve: 'approving', decline: 'declining', withdraw: 'withdrawing' } as const;

function DecideAsk({
  organisationId,
  organisation,
  credits: card,
  deciding,
  onRefused,
  onKeep,
  onDone,
}: {
  organisationId: string;
  organisation: string;
  credits: SupportCredits;
  deciding: Deciding;
  onRefused: (left: number) => void;
  onKeep: () => void;
  onDone: (answer: SupportCorrected) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { request, how, refused } = deciding;
  const needsReason = how === 'decline';

  const go = () => {
    if (sending) return;
    setPressed(true);
    setFailed(false);
    if (needsReason && reason.trim() === '') {
      setError(t(k('reasonBlank')));
      input.current?.focus();
      return;
    }
    setSending(true);
    const sent =
      how === 'approve'
        ? api.supportApproveCredits(organisationId, request.id)
        : how === 'decline'
          ? api.supportDeclineCredits(organisationId, request.id, reason.trim())
          : api.supportWithdrawCredits(organisationId, request.id);
    sent.then(onDone, (problem: unknown) => {
      setSending(false);
      const left = leftOf(problem);
      if (left != null) {
        onRefused(left);
        return;
      }
      if (problem instanceof ApiError && problem.status === 422) {
        setError(problem.fieldErrors().reason ?? t(k('reasonBlank')));
        input.current?.focus();
        return;
      }
      setFailed(true);
    });
  };

  const title = t(k(`${how}Title`), { count: request.credits });
  const line =
    how === 'approve'
      ? t(k('approveLine'), {
          organisation,
          from: card.balance,
          to: card.balance + request.credits,
        })
      : t(k(how === 'decline' ? 'declineLine' : 'withdrawLine'));
  const refusal = refused == null ? (failed ? t(k('failed')) : undefined) : onlyLeft(refused, t);

  return (
    <Ask
      title={title}
      line={line}
      keep={t(k('keepWaiting'))}
      go={t(k(`${how}Go`))}
      red={false}
      busy={sending ? t(k(BUSY[how])) : undefined}
      failed={refusal}
      keepFirst
      first={needsReason ? input : undefined}
      onKeep={onKeep}
      onGo={go}
    >
      <p className="sc-ask-what">
        {requestName(request, t)}
        {request.line != null &&
          ` · ${t(k('forLine'), { line: factsName(request.line, locale, card.timeZone, t) })}`}
      </p>
      <p className="sc-ask-who">
        {t(k('askedBy'), {
          agent: request.askedBy,
          at: atLine(request.askedAt, locale, t),
          reason: request.reason,
        })}
      </p>
      {needsReason && (
        <Field
          label={t(k('reason'))}
          value={reason}
          inputRef={input}
          onChange={(next) => {
            setReason(next);
            if (pressed) setError(next.trim() === '' ? t(k('reasonBlank')) : null);
          }}
          help={t(k('reasonHelp'))}
          error={error}
        />
      )}
    </Ask>
  );
}

import { ApiError, type AgencyQuote, type PlanComparison } from '@soirely/api-client';
import { formatLongDate } from '@soirely/domain';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Ask } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { money } from './planAndBilling.ts';
import { ChangeList } from './PlanAsk.tsx';
import { planName } from './planChange.ts';
import { browserZone, isRenewalConflict } from './renewal.ts';

type QuoteState =
  | { kind: 'loading' | 'unavailable' | 'refused' | 'renewing' }
  | { kind: 'ready'; quote: AgencyQuote; comparison: PlanComparison; previous?: AgencyQuote };

const DAY_MS = 86_400_000;

export function AgencyAsk({
  organisation,
  comparison,
  interval,
  onKeep,
  onRenewing,
  onUpdate,
}: {
  organisation: { id: string; name: string };
  comparison: PlanComparison | null;
  interval: 'month' | 'year';
  onKeep: () => void;
  onRenewing: () => void;
  onUpdate: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const listId = useId();
  const [openedAt] = useState(Date.now);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<QuoteState>({ kind: 'loading' });
  const [sending, setSending] = useState(false);
  const current = planName('solo', t);
  const target = planName('agency', t);
  const title = t('planAndBilling.compare.askMove', { plan: target });
  const keep = t('planAndBilling.compare.keep', { plan: current });
  const go = t('planAndBilling.compare.goMove', { plan: target });
  const details = { organisation: organisation.name, plan: current };

  useEffect(() => {
    let live = true;
    Promise.all([
      api.agencyPreview(organisation.id, interval),
      comparison ?? api.planComparison(organisation.id),
    ]).then(
      ([quote, plans]) => live && setState({ kind: 'ready', quote, comparison: plans }),
      (error: unknown) =>
        live &&
        setState({
          kind: isRenewalConflict(error) ? 'renewing' : 'unavailable',
        }),
    );

    return () => {
      live = false;
    };
  }, [attempt, comparison, interval, organisation.id]);

  if (state.kind === 'renewing') {
    return (
      <Ask
        title={title}
        line={t('planAndBilling.compare.moveLate', details)}
        told
        keep={t('planAndBilling.compare.close')}
        onKeep={onRenewing}
      />
    );
  }

  if (state.kind === 'unavailable' || state.kind === 'refused') {
    const refused = state.kind === 'refused';
    return (
      <Ask
        title={title}
        line={t(
          refused ? 'planAndBilling.compare.moveRefused' : 'planAndBilling.compare.unconfirmed',
          details,
        )}
        told
        keep={refused ? keep : t('planAndBilling.compare.close')}
        go={t(refused ? 'planAndBilling.compare.updateMethod' : 'startFailed.tryAgain')}
        red={false}
        wraps={refused}
        onKeep={onKeep}
        onGo={
          refused
            ? onUpdate
            : () => {
                setState({ kind: 'loading' });
                setAttempt((count) => count + 1);
              }
        }
      />
    );
  }

  const ready = state.kind === 'ready' ? state : null;
  const quote = ready?.quote ?? null;
  const previous = ready?.previous;
  const amount = (minor: number, currency: string) => money(minor, currency, locale);
  const timeZone = browserZone();
  const date = (at: string) => formatLongDate(at, locale, timeZone);

  const confirm = () => {
    if (ready == null || sending) return;
    setSending(true);
    api
      .confirmAgency(organisation.id, interval, ready.quote)
      .then(
        (answer) => {
          if (answer.status === 'changed')
            setState({ ...ready, quote: answer.preview, previous: ready.quote });
          else setState({ kind: 'unavailable' });
        },
        (error: unknown) => {
          if (isRenewalConflict(error)) setState({ kind: 'renewing' });
          else if (error instanceof ApiError && error.is('payment_refused'))
            setState({ kind: 'refused' });
          else setState({ kind: 'unavailable' });
        },
      )
      .finally(() => setSending(false));
  };

  const changed =
    quote != null && previous != null ? quoteChanges(previous, quote, amount, date) : [];
  const tax = quote == null ? 0 : quote.due - quote.dueBeforeTax;
  const plans = ready?.comparison ?? comparison;
  const taxName = plans == null ? '' : t(`planAndBilling.taxNames.${plans.tax.name}`);
  const next =
    quote == null
      ? ''
      : plans?.tax.shown === 'plus'
        ? t('planAndBilling.compare.plusTax', {
            price: amount(quote.nextBeforeTax, quote.currency),
            tax: taxName,
          })
        : amount(quote.next, quote.currency);

  return (
    <Ask
      title={title}
      line={
        previous != null
          ? t('planAndBilling.compare.termsChanged', details)
          : quote == null
            ? t('planAndBilling.compare.previewing')
            : undefined
      }
      told={previous != null}
      keep={keep}
      go={go}
      red={false}
      off={quote == null}
      wraps
      busy={sending ? go : undefined}
      describedBy={listId}
      onKeep={onKeep}
      onGo={confirm}
    >
      <div id={listId} className="cp-ask">
        {previous != null && (
          <>
            <p className="cp-ask-title">{t('planAndBilling.compare.whatChanged')}</p>
            <ul className="cp-lines">
              {changed.map(({ key, was, now }) => (
                <li key={key}>{t(`planAndBilling.compare.changedLine.${key}`, { was, now })}</li>
              ))}
            </ul>
          </>
        )}
        {quote != null && (
          <>
            <p className="cp-due">
              <span>{t('planAndBilling.compare.dueToday')}</span>
              <span className="cp-due-amount">{amount(quote.due, quote.currency)}</span>
            </p>
            <p>
              {t(
                plans?.tax.shown === 'plus'
                  ? 'planAndBilling.compare.taxAdded'
                  : 'planAndBilling.compare.taxIn',
                {
                  price: amount(quote.dueBeforeTax, quote.currency),
                  tax: amount(tax, quote.currency),
                  name: taxName,
                },
              )}
            </p>
            <p>
              {t('planAndBilling.compare.moveDays', {
                count: Math.max(
                  1,
                  Math.ceil((Date.parse(quote.nextPaymentAt) - openedAt) / DAY_MS),
                ),
                plan: target,
              })}
            </p>
            <p>
              {t('planAndBilling.compare.moveNext', {
                date: date(quote.nextPaymentAt),
                price: t(
                  interval === 'month'
                    ? 'planAndBilling.compare.perMonth'
                    : 'planAndBilling.compare.perYear',
                  { price: next },
                ),
              })}
            </p>
          </>
        )}
        {plans != null && (
          <ChangeList organisation={organisation} comparison={plans} plan="agency" />
        )}
      </div>
    </Ask>
  );
}

function quoteChanges(
  before: AgencyQuote,
  after: AgencyQuote,
  amount: (minor: number, currency: string) => string,
  date: (at: string) => string,
) {
  const fields = (quote: AgencyQuote) => ({
    total: amount(quote.due, quote.currency),
    tax: amount(quote.due - quote.dueBeforeTax, quote.currency),
    currency: quote.currency,
    next_date: date(quote.nextPaymentAt),
    next_price: amount(quote.next, quote.currency),
  });
  const was = fields(before);
  const now = fields(after);
  const keys = ['total', 'tax', 'currency', 'next_date', 'next_price'] as const;

  return keys
    .filter((key) => was[key] !== now[key])
    .map((key) => ({ key, was: was[key], now: now[key] }));
}

import type { SharePair, SharedBudget, SharedCover, SharedLine } from '@soirely/api-client';
import { formatTimeOfDay, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { wholeMoney } from '../app/events/budgetArea.ts';

export interface Row {
  title: string;
  line: string | null;
  value: string;
}

export interface Block {
  head: string | null;
  rows: Row[];
  loose: boolean;
}

/** What a share shows, top to bottom (Budget-A-Share 10 to 22): the cover's three lines, the figure and its sentence, then the blocks. */
export interface SharedView {
  title: string;
  name: string;
  label: string | null;
  figure: string;
  sentence: string;
  blocks: Block[];
}

/** Every amount on the page is in whole units (sc-94, "Picked, 7 Nov 2026"). */
function money(share: SharedBudget, amount: string, locale: string): string {
  return wholeMoney(amount, share.event.currency, locale);
}

/** No pair at all is staff pay left out, never 0 (sc-206777). */
function range(t: TFunction, share: SharedBudget, pair: SharePair | null, locale: string): string {
  if (pair == null) return t('sharedBudget.notCounted');
  const low = money(share, pair.confirmed, locale);
  const high = money(share, pair.potential, locale);

  return low === high ? low : t('sharedBudget.range', { low, high });
}

function rangeSentence(t: TFunction, share: SharedBudget, locale: string): string {
  const excludes = share.staffPayExcluded === true ? t('sharedBudget.excludesStaffPay') : null;
  if (share.total == null) return excludes ?? '';
  const low = money(share, share.total.confirmed, locale);
  const high = money(share, share.total.potential, locale);
  const replies =
    low === high
      ? t('sharedBudget.repliesDoNot')
      : t('sharedBudget.between', { low, high, count: share.heads.stillToAnswer });

  return excludes == null ? replies : `${replies} ${excludes}`;
}

function comingLine(t: TFunction, share: SharedBudget, count: number): string {
  const words = t('sharedBudget.coming', { count });

  return share.staffPayExcluded === true ? t('sharedBudget.excludesAfter', { words }) : words;
}

function perHeadValue(
  t: TFunction,
  share: SharedBudget,
  amount: string | null,
  heads: number,
  locale: string,
): string {
  if (amount != null) return money(share, amount, locale);

  return share.total == null && heads > 0 ? t('sharedBudget.notCounted') : '–';
}

/** A date the server wrote as YYYY-MM-DD, as the reader's language writes it. */
export function writtenDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

function lineRow(t: TFunction, share: SharedBudget, line: SharedLine, locale: string): Row {
  const how =
    line.basis === 'per_head'
      ? t('sharedBudget.forEachGuest')
      : line.basis === 'per_day'
        ? t('sharedBudget.forEachDay', { count: share.days })
        : null;

  return {
    title: line.label,
    line: [t(`vendors.categories.${line.category}`), how]
      .filter((part) => part != null)
      .join(' · '),
    value: line.notPriced ? t('sharedBudget.notPriced') : range(t, share, line.cost, locale),
  };
}

function coverLine(t: TFunction, cover: SharedCover, locale: string): string | null {
  if (cover.how == null) return null;
  if (cover.how === 'fixed') return t('sharedBudget.coversFixed');
  if (cover.how === 'rest') return t('sharedBudget.coversRest');
  if (cover.how === 'one' || Number(cover.percent) === 100) return t('sharedBudget.coversAll');
  if (cover.percent == null) return null;
  if (Number(cover.percent) === 50) return t('sharedBudget.coversHalf');

  return t('sharedBudget.coversPercent', {
    percent: numberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
      Number(cover.percent) / 100,
    ),
  });
}

/** Paid and still to pay; with nothing scheduled or paid in the scope yet, one row that says so, never a zero. */
function paymentRows(t: TFunction, share: SharedBudget, locale: string): Row[] {
  const payments = share.payments;
  if (payments == null) return [];
  if (!payments.recorded)
    return [
      {
        title: t('sharedBudget.paid'),
        line: t('sharedBudget.noneScheduled'),
        value: t('sharedBudget.nothingYet'),
      },
    ];

  const next = payments.next;
  const line =
    next == null
      ? null
      : next.vendor == null
        ? t('sharedBudget.next', {
            amount: money(share, next.amount, locale),
            day: writtenDay(next.dueOn, locale),
          })
        : t('sharedBudget.nextTo', {
            amount: money(share, next.amount, locale),
            vendor: next.vendor,
            day: writtenDay(next.dueOn, locale),
          });

  const paid = {
    title: t('sharedBudget.paid'),
    line: null,
    value: money(share, payments.paid, locale),
  };
  if (share.scope !== 'payer')
    return [
      paid,
      {
        title: t('sharedBudget.stillToPay'),
        line,
        value: range(t, share, payments.still, locale),
      },
    ];

  const settled = payments.still != null && Number(payments.still.potential) === 0;

  return [
    paid,
    {
      title: t('sharedBudget.stillToCome'),
      line: share.staffPayExcluded === true ? t('sharedBudget.excludesStaffPay') : line,
      value: settled
        ? t('sharedBudget.nothingStillToCome')
        : range(t, share, payments.still, locale),
    },
  ];
}

export function sharedView(t: TFunction, share: SharedBudget, locale: string): SharedView {
  const event = share.event.name;
  const figure = range(t, share, share.total, locale);
  const sentence = rangeSentence(t, share, locale);
  const payments = paymentRows(t, share, locale);

  if (share.scope === 'payer') {
    return {
      title: t('sharedBudget.yourShareOf', { event }),
      name: share.payer ?? '',
      label: t('sharedBudget.yourShare'),
      figure,
      sentence,
      blocks: [
        ...(payments.length === 0 ? [] : [{ head: null, rows: payments, loose: false }]),
        {
          head: t('sharedBudget.whatItCovers'),
          rows: share.covers.map((cover) => ({
            title: cover.label,
            line: coverLine(t, cover, locale),
            value: cover.notPriced
              ? t('sharedBudget.notPriced')
              : range(t, share, cover.part, locale),
          })),
          loose: false,
        },
      ],
    };
  }

  if (share.scope === 'category') {
    const word = share.category == null ? '' : t(`vendors.categories.${share.category}`);
    const notPriced =
      share.notPriced === 0 ? null : t('sharedBudget.notPricedYet', { count: share.notPriced });

    return {
      title: t('sharedBudget.categoryFor', { category: word, event }),
      name: word,
      label: t('sharedBudget.willCost', { category: word }),
      figure,
      sentence: [sentence, notPriced].filter((part) => part != null).join(' '),
      blocks: [
        {
          head: null,
          rows: share.lines.map((line) => lineRow(t, share, line, locale)),
          loose: true,
        },
        ...(payments.length === 0 ? [] : [{ head: null, rows: payments, loose: false }]),
      ],
    };
  }

  const perHead = share.perHead;
  const heads: Row[] =
    perHead == null
      ? []
      : [
          {
            title: t('sharedBudget.perHeadSettled'),
            line: comingLine(t, share, share.heads.coming),
            value: perHeadValue(t, share, perHead.confirmed, share.heads.coming, locale),
          },
          {
            title: t('sharedBudget.perHeadIfAll'),
            line: comingLine(t, share, share.heads.ifAllCome),
            value: perHeadValue(t, share, perHead.potential, share.heads.ifAllCome, locale),
          },
        ];

  return {
    title: t('sharedBudget.budgetFor', { event }),
    name: t('sharedBudget.thisEventWillCost'),
    label: null,
    figure,
    sentence,
    blocks: [
      { head: null, rows: [...heads, ...payments], loose: false },
      {
        head: t('sharedBudget.whatItIsMadeOf'),
        rows: share.lines.map((line) => lineRow(t, share, line, locale)),
        loose: false,
      },
    ],
  };
}

/** "Shared by … · Updated …", the day and the time in the event's time zone, on the 24-hour clock (sc-30243). */
export function updatedLine(t: TFunction, share: SharedBudget, locale: string): string {
  const at = new Date(share.updatedAt);
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: share.event.timeZone,
  }).format(at);

  return t('sharedBudget.sharedBy', {
    organisation: share.sharedBy,
    day,
    time: formatTimeOfDay(at, locale, share.event.timeZone),
  });
}

/** When a locked link opens again, from its Retry-After in seconds; null when the header gave none it could use. */
export function retryAt(seconds: number, now: number = Date.now()): Date | null {
  return Number.isFinite(seconds) && seconds > 0 ? new Date(now + seconds * 1000) : null;
}

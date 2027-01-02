import { ceilingSentence, minorMoney, numberFormat, wholeMoney } from '@soirely/domain';

import { budgetAsOf } from '../../kit/budgetAge.ts';
import { budgetWords, dayOf, dayWords } from '../../kit/budgetView.ts';
import {
  type CeilingState,
  amountOf,
  categoriesIn,
  categoryState,
  categoryTotals,
  coverPart,
  eventsOf,
  headsOf,
  openedAt,
  payerPaid,
  payersOf,
  perHeadOf,
  planFor,
  shareOf,
  stillToCome,
  totalsOf,
  wholeState,
} from '../budget/BudgetModel.ts';
import {
  AS_OF_TIME,
  type Category,
  type Cover,
  CURRENCY,
  EVENT_NAME,
  type Line,
  NOW_TIME,
  OPENED,
  PAYERS,
  type Payer,
  TODAY,
} from '../budget/BudgetSample.ts';
import { type Book, type Reminder, REMINDERS, REMINDER_SENT } from './budgetPageRules.ts';
import { dueItemOf, isLate } from './budgetPageSums.ts';
import { type Speech, story } from './budgetPageWords.ts';

const decimal = (pence: number) => (pence / 100).toFixed(2);

export const exact = ({ locale }: Speech, pence: number, currency: string = CURRENCY): string =>
  minorMoney(decimal(pence), currency, locale);
export const whole = ({ locale }: Speech, pence: number): string =>
  wholeMoney(decimal(pence), CURRENCY, locale);

interface Range {
  settled: number;
  ifAll: number;
}

export function range(
  speech: Speech,
  { settled, ifAll }: Range,
  money: (speech: Speech, pence: number) => string,
): string {
  const [low, high] = [money(speech, settled), money(speech, ifAll)];

  return low === high ? low : speech.t('eventBudget.range', { low, high });
}

export const rangeLine = ({ t }: Speech, { settled, ifAll }: Range): string =>
  t(settled === ifAll ? 'eventBudget.payers.fixedShare' : 'eventBudget.rangeLine');

export const shortDay = ({ locale }: Speech, day: string): string => dayWords(day, locale);

const MARK_STATE = {
  within: 'within',
  close: 'close',
  overIf: 'over_if_all_come',
  over: 'over',
} as const;

export const stateWord = ({ t }: Speech, state: CeilingState): string =>
  t(`eventBudget.ceiling.state.${MARK_STATE[state]}`);

export interface Row {
  key: string;
  title: string;
  value: string;
  line?: string | undefined;
  more?: string | undefined;
}

export function headlineOf(speech: Speech, { lines, ceilings }: Book) {
  const { t, locale } = speech;
  const totals = totalsOf(lines);
  const heads = headsOf(lines);
  const perHead = perHeadOf(totals, heads);
  const state = wholeState(ceilings, totals);
  const coming = (count: number) => t('eventBudget.coming', { count });

  return {
    notPriced:
      totals.notPriced > 0 ? t('eventBudget.notPricedCount', { count: totals.notPriced }) : null,
    figure: range(speech, totals, whole),
    line: rangeLine(speech, totals),
    perHead: [
      {
        key: 'settled',
        title: t('eventBudget.perHeadSettled'),
        value: exact(speech, perHead.settled),
        line: coming(heads.settled),
      },
      {
        key: 'ifAll',
        title: t('eventBudget.perHeadIfAll'),
        value: exact(speech, perHead.ifAll),
        line: coming(heads.ifAll),
      },
    ] satisfies Row[],
    ceiling:
      state == null || ceilings.whole == null
        ? null
        : {
            state,
            row: t('eventBudget.ceiling.row', { amount: whole(speech, ceilings.whole) }),
            sentence: ceilingSentence(
              budgetWords(t),
              {
                state: MARK_STATE[state],
                amount: decimal(ceilings.whole),
                confirmed: decimal(totals.settled),
                potential: decimal(totals.ifAll),
              },
              CURRENCY,
              locale,
            ),
          },
  };
}

export function planRowsOf(speech: Speech, book: Book): Row[] {
  const { t } = speech;
  const plan = planFor(book);
  const { notPriced } = totalsOf(book.lines);

  return [
    {
      key: 'planned',
      title: t('eventBudget.plan.planned'),
      value: exact(speech, plan.planned),
      line: notPriced > 0 ? t('eventBudget.notPricedCount', { count: notPriced }) : undefined,
    },
    {
      key: 'committed',
      title: t('eventBudget.plan.committed'),
      value: exact(speech, plan.committed),
      line: t('eventBudget.plan.quoted'),
    },
    {
      key: 'paid',
      title: t('eventBudget.plan.paid'),
      value: exact(speech, plan.paid),
      line: t('eventBudget.plan.markedPaid', { count: plan.paidCount }),
    },
    {
      key: 'stillToPay',
      title: t('eventBudget.plan.stillToPay'),
      value: exact(speech, plan.stillToPay),
      line: t('eventBudget.plan.scheduled', { count: plan.scheduledCount }),
      more:
        plan.notScheduled > 0
          ? t('eventBudget.plan.notScheduled', { amount: exact(speech, plan.notScheduled) })
          : undefined,
    },
  ];
}

const UNIT = { perHead: 'per_head', perDay: 'per_day', perTable: 'per_table' } as const;
const SOURCE = { perHead: 'accepted', perDay: 'event_days', perTable: 'seating_tables' } as const;

function costLine(speech: Speech, line: Line): string {
  const { t, locale } = speech;
  if (line.rate == null) return t('eventBudget.noPriceYet');
  if (line.basis === 'fixed') return t('eventBudget.source.fixed');
  const rate = t(`eventBudget.unit.${UNIT[line.basis]}`, { rate: exact(speech, line.rate) });
  if (amountOf(line).kind === 'nothingYet')
    return [rate, t('eventBudget.nothingYet'), t('eventBudget.reason.no_seating_plan')].join(' · ');

  return t('eventBudget.quantityLine', {
    rate,
    quantity: numberFormat(locale).format(line.settled),
    source: t(`eventBudget.source.${SOURCE[line.basis]}`),
  });
}

export interface Cost extends Row {
  kind: ReturnType<typeof amountOf>['kind'];
}

const CATEGORY: Readonly<Record<Category, string>> = {
  Catering: 'catering',
  Venue: 'venue',
  Flowers: 'flowers',
  Photography: 'photography',
  Music: 'music',
  Transport: 'transport',
  Staffing: 'staffing',
  Hire: 'hire',
  Other: 'other',
};

const VALUE = { notPriced: 'notPriced', nothingYet: 'notCounted' } as const;

export function categoriesOf(speech: Speech, { lines, ceilings }: Book) {
  return categoriesIn(lines).map((category) => ({
    key: category,
    title: speech.t(`eventBudget.category.${CATEGORY[category]}`),
    state: categoryState(category, lines, ceilings),
    settled: categoryTotals(category, lines).settled,
    costs: lines
      .filter((line) => line.category === category)
      .map((line): Cost => {
        const amount = amountOf(line);

        return {
          key: line.key,
          title: line.name,
          line: costLine(speech, line),
          kind: amount.kind,
          value:
            amount.kind === 'priced'
              ? exact(speech, amount.settled)
              : speech.t(`eventBudget.${VALUE[amount.kind]}`),
        };
      }),
  }));
}

export function payersLine(speech: Speech, book: Book): string {
  if (!book.hasPayers) return speech.t('eventBudget.payers.none');

  return speech.t('eventBudget.payers.rowLine', {
    count: PAYERS.length,
    amount: whole(speech, payersOf(book.lines).noPayer),
  });
}

export function payersTotal(speech: Speech, { lines }: Book) {
  const { t } = speech;
  const { has, noPayer, noPayerCosts } = payersOf(lines);

  return {
    figure: range(speech, has, whole),
    line: t('eventBudget.payers.outOfRange', { range: range(speech, totalsOf(lines), whole) }),
    none: {
      key: 'none',
      title: t('eventBudget.payers.noPayerYet'),
      value: exact(speech, noPayer),
      line: t('eventBudget.payers.costCount', { count: noPayerCosts }),
    } satisfies Row,
  };
}

function coverWords({ t }: Speech, { share }: Cover): string {
  return t(share === 1 ? 'eventBudget.payers.allOfIt' : 'eventBudget.payers.half');
}

export function linkLine(speech: Speech, { links }: Book, { key }: Payer): string {
  const { t, locale } = speech;
  const link = links[key];
  if (link === 'sent') return t('eventBudget.payers.sentNotOpened');
  if (link !== 'opened') return t('eventBudget.payers.notSent');

  return t('eventBudget.payers.opened', {
    count: OPENED.times,
    ...openedAt(OPENED.last, locale),
  });
}

export function payerOf(speech: Speech, book: Book, payer: Payer) {
  const { t } = speech;
  const share = shareOf(payer, book.lines);
  const paid = payerPaid(book.ledger, payer.key);
  const still = stillToCome(share, paid);

  return {
    share: range(speech, share, exact),
    shareWhole: range(speech, share, whole),
    shareLine: rangeLine(speech, share),
    link: linkLine(speech, book, payer),
    rows: [
      { key: 'paid', title: t('eventBudget.payers.paid'), value: exact(speech, paid) },
      {
        key: 'still',
        title: t('eventBudget.payers.stillToCome'),
        value:
          still.ifAll === 0
            ? t('eventBudget.payers.nothingStillToCome')
            : range(speech, still, exact),
      },
    ] satisfies Row[],
    covers: payer.covers.map((cover): Row => ({
      key: cover.line,
      title: book.lines.find(({ key }) => key === cover.line)?.name ?? cover.line,
      value: range(speech, coverPart(cover, book.lines), exact),
      line: coverWords(speech, cover),
    })),
  };
}

const DAY_AT = (time: string) => new Date(`${TODAY}T${time}:00`);
export const NOW = DAY_AT(NOW_TIME);

/** The band over saved figures, or null while they are as they are now. */
export function bandWords(
  { t, locale }: Speech,
  link: Book['link'],
  of: 'figures' | 'payments',
): string | null {
  if (link === 'live') return null;
  const notUpdated = link === 'notUpdated' || link === 'retrying';

  return budgetAsOf(t, DAY_AT(AS_OF_TIME), NOW, locale, { notUpdated, of });
}

export function waitWords({ t }: Speech, link: Book['link'], of: 'figures' | 'payments') {
  if (link === 'live') return null;
  const needs = link === 'offline' || link === 'reconnecting';
  if (of === 'figures')
    return t(needs ? 'eventBudget.markingNeedsConnection' : 'eventBudget.markingWhenCurrent');

  return t(needs ? 'eventBudget.dueNow.needsConnection' : 'eventBudget.dueNow.whenCurrent');
}

export const dueLine = (speech: Speech, id: string): string => {
  const { what, due } = dueItemOf(id);

  return speech.t('eventBudget.dueLine', { what, date: shortDay(speech, due) });
};

export function markedLine(speech: Speech, { ledger }: Book, id: string): string {
  const paid = ledger.paid[id];
  const item = dueItemOf(id);

  return speech.t('eventBudget.mark.saved', {
    amount: exact(speech, paid?.amount ?? item.amount, item.currency),
    day: dayWords(paid?.on ?? TODAY, speech.locale, true),
  });
}

const monthDay = ({ locale }: Speech, day: string) =>
  new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(
    dayOf(day),
  );

export function dueNowLine(speech: Speech, { ledger }: Book, id: string): string {
  const { t } = speech;
  const item = dueItemOf(id);
  const line = t(isLate(item) ? 'eventBudget.dueNow.overdueLine' : 'eventBudget.dueNow.dueLine', {
    what: item.what,
    date: shortDay(speech, item.due),
    event: item.event,
  });
  const paid = ledger.paid[id];
  if (paid == null) return line;

  return t('eventBudget.dueNow.changedLine', {
    line,
    changed: t('eventBudget.dueNow.paidBy', { name: paid.by, date: monthDay(speech, paid.on) }),
  });
}

export function sublineOf(speech: Speech, reminder: Reminder): string {
  const ids = REMINDERS[reminder];
  const events = eventsOf(ids).length;

  return speech.t(`eventBudget.reminder.${events > 1 ? 'sublineAcross' : 'subline'}`, {
    day: monthDay(speech, REMINDER_SENT),
    count: ids.length,
    events,
  });
}

/** Lirio's payment moved after the reminder went out, which still names the day it had then. */
const WAS_DUE: Readonly<Record<string, string>> = { 'gala-flowers': '2026-11-04' };

/** A reminder as it was sent: the first of its payments overdue, and the rest due soon. */
export function cardOf(speech: Speech, reminder: Reminder) {
  const ids = REMINDERS[reminder];
  const late = ids.map(dueItemOf).find(isLate);
  const sent = monthDay(speech, REMINDER_SENT);

  return {
    title: story(speech, 'reminderTitle', { count: ids.length - 1 }),
    rows: ids.map((id) => {
      const item = dueItemOf(id);
      const date = shortDay(speech, WAS_DUE[id] ?? item.due);
      const row = story(speech, 'reminderRow', {
        vendor: item.vendor,
        event: item.event,
        amount: exact(speech, item.amount, item.currency),
        when: story(speech, isLate(item) ? 'reminderWasDue' : 'reminderDue', { date }),
      });

      return isLate(item) ? story(speech, 'reminderLastRow', { row }) : row;
    }),
    last:
      late == null ? null : story(speech, 'reminderLast', { vendor: late.vendor, what: late.what }),
    foot: ids.every((id) => dueItemOf(id).event === EVENT_NAME) ? `${EVENT_NAME} · ${sent}` : sent,
  };
}

import type {
  CancellationLook,
  CancellationMessage,
  CancellationPayment,
  CancellationSaid,
  CancellationSent,
  CancellationUnmatched,
  NoticeEvidenceEntry,
  NoticeReads,
  SupportCancellation,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../../i18n/index.ts';
import { usePickerZoneCity } from '../../zoneCities.ts';
import { money } from '../app/settings/planAndBilling.ts';
import { atLine, supportDay } from './supportBillingWords.ts';

export const kc = (key: string) => `support.billing.cancellation.${key}`;

const PARTS = ' · ';

type Params = Record<string, unknown>;

const LOOK_WORDS: Readonly<Record<CancellationLook, string>> = {
  none: 'paid',
  partly: 'partly',
  awaiting: 'awaiting',
  requested: 'requested',
  declined: 'declined',
  unmade: 'unmade',
  refunded: 'refunded',
};

function joined(parts: readonly (string | null)[], by: string): string {
  return parts.filter((part) => part != null).join(by);
}

/** Every phrase of a cancellation built from what the API answers, in one language and one set of formats. */
export class CancellationWords {
  constructor(
    readonly t: TFunction,
    readonly locale: string,
    private readonly cityOf: (zone: string) => string,
  ) {}

  say(key: string, params: Params = {}): string {
    return this.t(kc(key), params);
  }

  day(iso: unknown): string {
    return typeof iso === 'string' ? supportDay(iso, this.locale, 'UTC') : '';
  }

  at(iso: string): string {
    return atLine(iso, this.locale, this.t);
  }

  money(cents: unknown, currency: unknown): string {
    return money(Number(cents), String(currency), this.locale);
  }

  zone(zone: string): string {
    return zone === 'UTC' ? zone : this.say('sent.zone', { city: this.cityOf(zone) });
  }

  sent(sent: CancellationSent | null): string {
    if (sent == null) return this.say('sent.unknown');

    return this.say(sent.time === '' ? 'sent.dayAlone' : 'sent.at', {
      day: this.day(sent.date),
      time: sent.time,
      zone: this.zone(sent.zone),
    });
  }

  plan(one: { plan: string; interval: string }): string {
    return this.say(`plan.${one.interval}`, { plan: this.t(`plan.name.${one.plan}`) });
  }

  reason(one: CancellationSaid): string {
    const { code, params } = one;
    const { currency } = params;
    if (code === 'acknowledgedOther')
      return this.say(`left.${code}`, {
        states: this.day(params.states),
        effective: this.day(params.effective),
      });
    if (!code.startsWith('refund')) return this.say(`left.${code}`);

    const isAsked = code === 'refundRequested' || code === 'refundAwaiting';
    const rest = Number(params.rest ?? 0);
    const amounts = Object.fromEntries(
      ['asked', 'refunded', 'still', 'rest', 'other'].map((key) => [
        key,
        this.money(params[key] ?? 0, currency),
      ]),
    );
    const subject =
      params.purchase === 1
        ? this.say('left.purchase')
        : this.say('left.charge', { day: this.day(params.issued) });

    return joined(
      [
        this.say(`left.${code}`, { ...amounts, subject, number: params.number }),
        rest > 0 ? this.say(isAsked ? 'left.more' : 'left.ofIt', amounts) : null,
        code === 'refundDeclined' ? this.say('left.takeBack') : null,
        !isAsked && Number(params.other ?? 0) > 0 ? this.say('left.other', amounts) : null,
        params.undated === 1 ? this.say('left.undated') : null,
      ],
      ' ',
    );
  }

  /** The case's own refunds while money is still owed, the payment's once none is. */
  status(payment: CancellationPayment): string {
    const { its, underWay, refunded, taken, currency } = payment;
    if (payment.isLeft)
      return this.look(its.look, its.look === 'partly' ? its.refunded : its.asked, currency);
    if (underWay != null) return this.look(underWay.look, underWay.cents, currency);
    if (refunded >= taken) return this.look('refunded', 0, currency);

    return this.look(refunded > 0 ? 'partly' : 'none', refunded, currency);
  }

  purchaseStatus(refund: SupportCancellation['refund']): string {
    const status = this.status(refund);
    if (refund.isLeft)
      return this.say('owedLine', { status, amount: this.money(refund.owed, refund.currency) });

    return refund.refunded >= refund.taken
      ? this.t('support.billing.refund.statusAmount', {
          status,
          amount: this.money(refund.refunded, refund.currency),
        })
      : status;
  }

  laterLine(charge: CancellationPayment): string {
    return this.say('laterLine', {
      day: this.day(charge.issued),
      amount: this.money(charge.taken, charge.currency),
      number: charge.number,
      status: this.status(charge),
    });
  }

  refundHelp(payment: CancellationPayment): string | undefined {
    const ids = payment.adjustments.map(({ id, declined }) =>
      declined ? this.say('adjustmentDeclined', { id }) : id,
    );
    const said = joined(
      [
        ids.length === 0 ? null : this.say('adjustments', { list: ids.join('; ') }),
        payment.unmatched.length === 0
          ? null
          : this.say('unmatchedList', { list: this.unmatchedList(payment.unmatched) }),
      ],
      ' ',
    );

    return said === '' ? undefined : said;
  }

  unmatched(one: CancellationUnmatched): string {
    return this.say(`unmatched.${one.look}`, {
      amount: this.money(one.cents, one.currency),
      day: one.at == null ? '' : this.day(one.at),
      number: one.number,
    });
  }

  unmatchedList(all: readonly CancellationUnmatched[]): string {
    return all.map((one) => this.unmatched(one)).join('; ');
  }

  kept(one: SupportCancellation): string {
    const { kept, refund } = one;
    if (kept == null) return this.say('kept.none');
    const { cents, now, evidence } = kept;

    return this.say(now === cents ? 'kept.all' : now === 0 ? 'kept.returned' : 'kept.some', {
      amount: this.money(cents, refund.currency),
      now: this.money(now, refund.currency),
      back: this.money(cents - now, refund.currency),
      evidence,
    });
  }

  share(one: SupportCancellation): string | null {
    const { share, refund } = one;

    return share == null
      ? null
      : this.say(`share.${share.code}`, {
          amount: this.money(share.cents, refund.currency),
          count: share.full,
          of: share.of,
        });
  }

  handoff({ kind, at, why }: CancellationMessage['handoff']): string {
    const when = at == null ? '' : this.at(at);

    return kind === 'passed' ? when : this.say(`handoff.${kind}`, { at: when, why });
  }

  acknowledged(one: NonNullable<SupportCancellation['acknowledged']>): string {
    return this.say('acknowledgedLine', {
      at: this.at(one.at),
      by: this.say(`origin.${one.by}`),
      channel: this.say(`channel.${one.channel}`),
      day: this.day(one.states),
    });
  }

  message(one: CancellationMessage): string {
    const { kind, at } = one.handoff;
    const passed = kind === 'passed' && at != null;

    return this.say(passed ? 'history.messagePassed' : 'history.message', {
      origin: this.say(`origin.${one.origin}`),
      sent: this.sent(one.sent),
      received: this.say(`history.got.${one.origin}`, { at: this.at(one.received) }),
      passed: passed ? this.say('handoff.passed', { at: this.at(at) }) : '',
      keptAt: one.keptAt,
    });
  }

  sentBefore(one: CancellationMessage): string[] {
    return one.sentBefore.map((before) =>
      this.say(before.proof == null ? 'history.sentBefore' : 'history.sentBeforeShown', {
        keptAt: one.keptAt,
        sent: this.sent(before.sent),
        proof: before.proof,
        why: before.why,
        by: before.by,
        at: this.at(before.at),
      }),
    );
  }

  purchaseBefore(before: SupportCancellation['purchaseBefore'][number]): string {
    const { kept, proof } = before;

    return joined(
      [
        this.say('history.wasInvoice', { number: before.number, sent: this.sent(before.sent) }),
        before.onCase ? null : this.say('history.notOnCase'),
        kept == null || before.currency == null
          ? null
          : this.say('history.keptThen', {
              amount: this.money(kept.cents, before.currency),
              evidence: kept.evidence,
            }),
        proof == null ? null : this.say('proofOn', proof),
        before.separate == null
          ? null
          : this.say('history.separate', { evidence: before.separate }),
        this.why(before.why),
        before.evidence,
        this.say('history.byAt', { by: before.by, at: this.at(before.at) }),
      ],
      PARTS,
    );
  }

  followUp(one: SupportCancellation['followUps'][number]): string {
    return this.say('history.followUp', {
      did: this.say(`did.${one.did}`),
      by: one.by,
      at: this.at(one.at),
      keptAt: one.keptAt,
    });
  }

  closureDetails(one: SupportCancellation['closures'][number]): string {
    return joined(
      [
        one.lastDay == null ? null : this.say('history.lastDay', { day: this.day(one.lastDay) }),
        one.reason,
        one.keptAt,
        one.legal == null ? null : this.say('history.legal', { legal: one.legal }),
        this.say('history.byAt', { by: one.by, at: this.at(one.at) }),
      ],
      PARTS,
    );
  }

  closure(one: SupportCancellation['closures'][number]): string {
    return this.say('history.closed', {
      name: this.say(`closed.${one.what}`),
      details: this.closureDetails(one),
    });
  }

  reopening(one: NonNullable<SupportCancellation['closures'][number]['reopened']>): string {
    const paddle = this.say('origin.paddle');
    const isPaddle = one.why.code.startsWith('paddle');

    return this.say('history.reopened', {
      why: this.why(one.why),
      keptAt: this.why(one.keptAt),
      by:
        one.by == null ? paddle : isPaddle ? this.say('why.matchedBy', { agent: one.by }) : one.by,
      at: this.at(one.at),
    });
  }

  /** A reason staff typed is shown as typed; one Soirely worked out comes as a code. */
  why({ code, params }: CancellationSaid): string {
    if (code === 'typed') return String(params.words ?? '');

    return this.say(`why.${code}`, {
      ...params,
      amount: params.cents == null ? '' : this.money(params.cents, params.currency),
      sent: this.day(params.sent),
      day: this.day(params.day),
      lastDay: this.day(params.lastDay),
      zone: typeof params.zone === 'string' ? this.zone(params.zone) : '',
    });
  }

  told(all: readonly CancellationSaid[]): string {
    return all.map((one) => this.toldOne(one)).join(' ');
  }

  notice(reads: NoticeReads): string {
    const words = this.say(`notice.read.${reads.code}`, { day: this.day(reads.late) });

    return reads.given == null
      ? words
      : this.say('notice.read.given', { reads: words, day: this.day(reads.given) });
  }

  evidenceName(one: NoticeEvidenceEntry): string {
    const kind = this.say(`notice.kind.${one.kind}`);

    return one.on == null ? kind : this.say('notice.nameOn', { kind, day: this.day(one.on) });
  }

  evidence(one: NoticeEvidenceEntry): string {
    return this.say('notice.entry', {
      name: this.evidenceName(one),
      source: one.source,
      dated: this.day(one.dated),
      by: one.by,
      at: this.at(one.at),
    });
  }

  private look(look: CancellationLook, cents: number, currency: string): string {
    const status = this.t(`support.billing.invoice.${LOOK_WORDS[look]}`);

    return cents === 0
      ? status
      : this.t('support.billing.refund.statusAmount', {
          status,
          amount: this.money(cents, currency),
        });
  }

  private toldOne({ code, params }: CancellationSaid): string {
    const sent = (value: unknown) => this.sent((value ?? null) as CancellationSent | null);
    const { number } = params;
    switch (code) {
      case 'added':
        return this.say(number == null ? 'told.addedHere' : 'told.added', {
          number,
          sent: sent(params.sent),
        });
      case 'already':
        return this.say(number == null ? 'told.alreadyHere' : 'told.already', { number });
      case 'alreadyOther':
        return this.say(number == null ? 'told.alreadyOtherHere' : 'told.alreadyOther', {
          number,
          act: this.say(params.dated === true ? 'act.sentAgain' : 'act.sent'),
        });
      case 'moved':
        return this.say(params.first === true ? 'told.movedFirst' : 'told.moved', {
          from: params.from,
          to: params.to,
          sent: sent(params.sent),
        });
      case 'sentRecorded':
      case 'sentCorrected':
        return this.say(`told.${code}`, { from: sent(params.from), to: sent(params.to) });
      default:
        return this.say(`told.${code}`, params);
    }
  }
}

export function useCancellationWords(): CancellationWords {
  const { t } = useTranslation();
  const locale = dateLocale();
  const cityOf = usePickerZoneCity();

  return useMemo(() => new CancellationWords(t, locale, cityOf), [t, locale, cityOf]);
}

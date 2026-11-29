import {
  ApiError,
  type DeliveryState,
  type GuestCondition,
  type GuestMessageCheck,
  type GuestMessageDelivery,
  type GuestMessageInput,
  type GuestMessageRow,
  type GuestMessageSummary,
  type NotSentReason,
  type ShownCondition,
} from '@soirely/api-client';
import { neverReached, messageSegments, overLimits, shortTitle } from '@soirely/domain';
import type { TFunction } from 'i18next';

export const TO_CHOICES = ['all', 'coming', 'notReplied'] as const;

export type ToChoice = (typeof TO_CHOICES)[number];

export const TO_WORD = {
  all: 'eventMessages.allGuests',
  coming: 'eventMessages.coming',
  notReplied: 'eventMessages.hasntReplied',
} as const;

export interface Written {
  to: ToChoice;
  subject: string;
  message: string;
}

export const BLANK: Written = { to: 'all', subject: '', message: '' };

export function inputOf({ to, subject, message }: Written): GuestMessageInput {
  return {
    ...(to === 'all'
      ? { audience: 'all' as const }
      : { audience: 'conditions' as const, conditions: [{ type: to }] }),
    subject: subject.trim() === '' ? null : subject,
    message,
  };
}

/** The same key while what would be sent is the same, so a Send repeated after a lost answer is one send; changed words are a new one. */
export interface SendKey {
  of: string;
  key: string;
}

export function sendKey(was: SendKey | null, written: Written, mint: () => string): SendKey {
  const of = JSON.stringify(inputOf(written));

  return was?.of === of ? was : { of, key: mint() };
}

export type SendProblem =
  | { kind: 'lost' }
  | { kind: 'nobody' }
  | { kind: 'fields'; subject?: string; message?: string }
  | {
      kind: 'refused';
      line: 'failRole' | 'failDeleted' | 'failRefused' | null;
      said: string | null;
    };

/** How a refused check or Send reads: no answer keeps the words for Try again, the API's 422s go to their field. */
export function sendProblem(error: unknown): SendProblem {
  if (neverReached(error)) return { kind: 'lost' };

  const refused = (line: 'failRole' | 'failDeleted' | 'failRefused') =>
    ({ kind: 'refused', line, said: null }) as const;

  if (!(error instanceof ApiError)) return refused('failRefused');
  if (error.status === 403) return refused('failRole');
  if (error.status === 404) return refused('failDeleted');
  if (error.status === 409) return { kind: 'refused', line: null, said: error.problem.title };
  if (error.status !== 422) return refused('failRefused');

  const codes = (error.problem.violations ?? []).map((one) => one.code);
  const fields = error.fieldErrors();

  if (codes.includes('nobody_matches') || fields.audience != null) return { kind: 'nobody' };
  if (fields.subject == null && fields.message == null) return refused('failRefused');

  return {
    kind: 'fields',
    ...(fields.subject == null ? {} : { subject: fields.subject }),
    ...(fields.message == null ? {} : { message: fields.message }),
  };
}

export type OverField = 'subject' | 'message';

export function firstOver(written: Written): OverField | null {
  const over = overLimits(written.subject, written.message);

  if (over.subject != null) return 'subject';

  return over.message != null ? 'message' : null;
}

/** A token reads as its word, never as the marks it travels in (sc-3960). */
export function plainWords(t: TFunction, wire: string): string {
  return messageSegments(wire)
    .map((segment) =>
      segment.kind === 'text' ? segment.text : t(`eventMessages.token.${segment.token}`),
    )
    .join('');
}

export function messageTitle(
  t: TFunction,
  message: Pick<GuestMessageSummary, 'subject' | 'firstLine'>,
): string {
  const subject = plainWords(t, message.subject?.trim() ?? '');

  return subject === '' ? shortTitle(plainWords(t, message.firstLine)) : subject;
}

const CONDITION_WORD: Record<Exclude<GuestCondition['type'], 'inGroup'>, string> = {
  replied: 'eventMessages.hasReplied',
  notReplied: 'eventMessages.hasntReplied',
  coming: 'eventMessages.isComing',
  notComing: 'eventMessages.isntComing',
  notSure: 'eventMessages.notSureYet',
  invited: 'eventMessages.invited',
  notInvited: 'eventMessages.notYetInvited',
  hasEmail: 'eventMessages.hasEmail',
  hasMobile: 'eventMessages.hasMobile',
};

function conditionWord(t: TFunction, shown: ShownCondition): string {
  if (shown.type !== 'inGroup') return t(CONDITION_WORD[shown.type]);

  const name = shown.group?.name ?? t('eventMessages.noGroup');

  return t('eventMessages.inGroup', {
    group: shown.group?.deleted === true ? t('eventMessages.deletedGroup', { group: name }) : name,
  });
}

export function toWords(
  t: TFunction,
  message: Pick<GuestMessageSummary, 'audience' | 'conditions'>,
): string {
  if (message.audience === 'all') return t('eventMessages.toAll');
  if (message.audience !== 'conditions') return t('eventMessages.toChosen');

  const conditions = message.conditions ?? [];
  const only = conditions.length === 1 ? conditions[0]?.type : undefined;
  const audience =
    only === 'coming' || only === 'notReplied'
      ? t(TO_WORD[only])
      : `${t('eventMessages.guestsWho')} ${conditions.map((one) => conditionWord(t, one)).join(' · ')}`;

  return t('eventMessages.toAudience', { audience });
}

export function rowLine(t: TFunction, row: GuestMessageRow): string {
  const counts = { count: row.reached, total: row.deliveries };

  return [
    toWords(t, row),
    row.sending ? t('eventMessages.reachedSoFar', counts) : t('eventMessages.reached', counts),
  ].join(' · ');
}

export function missedBy(row: Pick<GuestMessageRow, 'sending' | 'reached' | 'deliveries'>): number {
  return row.sending ? 0 : Math.max(0, row.deliveries - row.reached);
}

export const STATE_WORD: Record<DeliveryState, string> = {
  queued: 'eventMessages.stateQueued',
  sent: 'eventMessages.stateSent',
  delivered: 'eventMessages.stateDelivered',
  reported_as_spam: 'eventMessages.stateReportedAsSpam',
  bounced: 'eventMessages.stateBounced',
  not_sent: 'eventMessages.stateNotSent',
};

export function reasonWords(t: TFunction, reason: NotSentReason | null): string {
  switch (reason) {
    case 'no_address':
      return t('eventMessages.noEmail');
    case 'bouncing':
      return t('eventMessages.addressBouncing');
    case 'complained':
      return t('eventMessages.complained');
    case 'unsubscribed':
      return t('eventMessages.unsubscribed');
    case 'provider_blocked':
      return t('eventMessages.cannotEmailAddress');
    default:
      return t('eventMessages.couldNotSendEmail');
  }
}

function providerWords(t: TFunction, state: DeliveryState, code: string | null): string | null {
  if (code == null) return null;
  if (state !== 'bounced') return `(${code})`;

  const words = code.startsWith('5.1.')
    ? t('eventMessages.doesntExist')
    : code.endsWith('.2.2')
      ? t('eventMessages.inboxFull')
      : t('eventMessages.refusedIt');

  return `${words} (${code})`;
}

/** Under a person's state: why, when, and their address, which the API gives only with guests.manage. */
export function deliveryLines(
  t: TFunction,
  delivery: GuestMessageDelivery,
  when: (at: string) => string,
): string[] {
  return [
    delivery.state === 'not_sent'
      ? reasonWords(t, delivery.reason)
      : providerWords(t, delivery.state, delivery.code),
    delivery.at == null ? null : when(delivery.at),
    'address' in delivery
      ? (delivery.address ?? (delivery.reason === 'no_address' ? null : t('eventMessages.noEmail')))
      : null,
  ].filter((line): line is string => line != null && line !== '');
}

export function cantBeTold(check: GuestMessageCheck, t: TFunction): string[] {
  return check.cantBeTold.map((one) => `${one.name} · ${reasonWords(t, one.reason)}`);
}

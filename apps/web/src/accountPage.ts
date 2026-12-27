import { ApiError } from '@soirely/api-client';
import {
  CONTACTS_MOST,
  contactsLeft,
  firstUnverified,
  formatTimeOfDay,
  lockLiftsAt,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { NoText } from './codeCheck.ts';
import { dateLocale } from './i18n/index.ts';
import { noTextMessage } from './phoneProblem.ts';

export type ContactKind = 'email' | 'phone';

/** An address or a number as Your account lists it. */
export interface ContactRow {
  id: string;
  shown: string;
  verified: boolean;
  primary: boolean;
  /** An address Soirely stopped sending to (sc-4332); never a number. */
  undeliverable?: boolean;
}

/** The one line under you: what just happened until the page is left, else what is not verified yet. */
export function cardLine(
  emails: readonly ContactRow[],
  phones: readonly ContactRow[],
  said: string | null,
  t: TFunction,
): { text: string; done: boolean } | null {
  if (said != null) return { text: said, done: true };
  const waiting = firstUnverified(emails, phones);

  return waiting == null
    ? null
    : { text: t('account.notVerifiedYet', { shown: waiting.row.shown }), done: false };
}

export const KIND_KEYS = {
  email: {
    section: 'contacts.emailsTitle',
    loading: 'contacts.loadingEmails',
    add: 'contacts.addEmail',
    label: 'contacts.emailLabel',
    help: 'contacts.emailHelp',
    makePrimary: 'contacts.makePrimary',
    removeTitle: 'contacts.removeTitle',
    removeConfirm: 'contacts.removeConfirm',
    removeKeep: 'contacts.removeKeep',
    primaryLine: 'account.emailPrimaryLine',
    otherLine: 'account.emailOtherLine',
  },
  phone: {
    section: 'contacts.phonesTitle',
    loading: 'contacts.loadingPhones',
    add: 'contacts.addPhone',
    label: 'contacts.phoneLabel',
    help: 'contacts.phoneHelp',
    makePrimary: 'contacts.makePrimaryPhone',
    removeTitle: 'contacts.removeTitlePhone',
    removeConfirm: 'contacts.removeConfirmPhone',
    removeKeep: 'contacts.removeKeepPhone',
    primaryLine: 'account.phonePrimaryLine',
    otherLine: 'account.phoneOtherLine',
  },
} as const satisfies Record<ContactKind, Record<string, string>>;

export function contactLine(kind: ContactKind, row: ContactRow, t: TFunction): string {
  return t(row.primary ? KIND_KEYS[kind].primaryLine : KIND_KEYS[kind].otherLine);
}

export function contactsFoot(kind: ContactKind, rows: readonly ContactRow[], t: TFunction): string {
  const left = contactsLeft(rows);
  const email = kind === 'email';
  if (left === 0)
    return t(email ? 'contacts.capFullEmails' : 'contacts.capFullPhones', { most: CONTACTS_MOST });

  return t(email ? 'contacts.capEmails' : 'contacts.capPhones', {
    count: left,
    most: CONTACTS_MOST,
  });
}

/** What the card says once a code is in: a primary was the one awaited, any other stays an alternative. */
export function verifiedWords(row: ContactRow, kind: ContactKind, t: TFunction): string {
  if (kind === 'email')
    return row.primary
      ? t('contacts.verifiedDone', { address: row.shown })
      : t('account.verifiedAlternative', { address: row.shown });

  return row.primary
    ? t('contacts.verifiedPrimaryPhone', { number: row.shown })
    : t('account.verifiedAlternativePhone', { number: row.shown });
}

export function promotedWords(kind: ContactKind, shown: string, t: TFunction): string {
  return kind === 'email'
    ? t('contacts.promoted', { address: shown })
    : t('contacts.promotedPhone', { number: shown });
}

/** How a code reached the person: by email, or a phone's route as `codeWording` names it. */
export type CodeLine = 'email' | 'whatsapp' | 'fallback' | 'chosen' | 'texted';

/** Why the code field refuses what was typed or sent. */
export type CodeError = 'blank' | 'short' | 'wrong' | 'failed';

export interface VerifyWords {
  title: string;
  lead: string;
  codeLabel: string;
  blank: string;
  short: string;
  wrong: string;
  expired: { title: string; line: string };
  exhausted: { title: string; line: string };
}

/** Check your email or your messages, in the words of the way the code went. */
export function verifyWords(line: CodeLine, shown: string, t: TFunction): VerifyWords {
  if (line === 'email')
    return {
      title: t('verifyEmail.title'),
      lead: t('verifyEmail.intro', { address: shown }),
      codeLabel: t('verifyEmail.codeLabel'),
      blank: t('verifyEmail.codeBlank'),
      short: t('verifyEmail.codeShort'),
      wrong: t('verifyEmail.wrong'),
      expired: { title: t('verifyEmail.expiredTitle'), line: t('verifyEmail.expiredBody') },
      exhausted: { title: t('verifyEmail.exhaustedTitle'), line: t('verifyEmail.exhaustedBody') },
    };
  const whatsApp = line === 'whatsapp';
  const lead = {
    whatsapp: 'verifyPhone.introWhatsApp',
    fallback: 'verifyPhone.introFallback',
    chosen: 'verifyPhone.introChosen',
    texted: 'verifyPhone.intro',
  }[line];

  return {
    title: t('verifyPhone.title'),
    lead: t(lead, { number: shown }),
    codeLabel: t(whatsApp ? 'verifyPhone.codeLabelWhatsApp' : 'verifyPhone.codeLabel'),
    blank: t(whatsApp ? 'verifyPhone.codeBlankWhatsApp' : 'verifyPhone.codeBlank'),
    short: t('verifyPhone.codeShort'),
    wrong: t(whatsApp ? 'verifyPhone.wrongWhatsApp' : 'verifyPhone.wrong'),
    expired: { title: t('verifyPhone.expiredTitle'), line: t('verifyPhone.expiredBody') },
    exhausted: { title: t('verifyPhone.exhaustedTitle'), line: t('verifyPhone.exhaustedBody') },
  };
}

/** The About you row's second line for a zone: its IANA id, read as words. */
export function zoneLine(id: string | null, t: TFunction): string {
  return id == null ? t('timeZone.title') : t('account.zoneLine', { id: id.replace(/_/gu, ' ') });
}

export function codeOf(refusal: unknown): string | null {
  return refusal instanceof ApiError ? refusal.code : null;
}

/** The server's answer to a race the page or the card did not invite: each is a reason with the next step. */
export function rowRefusal(refusal: unknown, kind: ContactKind, t: TFunction): string {
  const email = kind === 'email';

  if (refusal instanceof ApiError && refusal.is('address_not_verified'))
    return email ? t('contacts.refusedNotVerified') : t('contacts.refusedNotVerifiedPhone');
  if (refusal instanceof ApiError && refusal.is('primary_address'))
    return email ? t('contacts.refusedPrimary') : t('contacts.refusedPrimaryPhone');
  if (refusal instanceof ApiError && refusal.is('last_verified_address'))
    return email ? t('contacts.refusedLastVerified') : t('contacts.refusedLastVerifiedPhone');

  return t('contacts.failed');
}

/** Why a number was not added; `closed` when no code can reach its country (sc-201615). */
export interface NotAdded {
  words: string;
  closed: boolean;
}

export function numberRefusal(
  refusal: unknown,
  { typed, country, saved }: { typed: string; country: string; saved: boolean },
  t: TFunction,
): NotAdded {
  if (refusal instanceof ApiError && refusal.is('phone_code_undeliverable'))
    return {
      words: noTextMessage(
        saved ? 'contacts.noTextSaved' : 'contacts.noTextFirst',
        typed,
        country,
        t,
      ),
      closed: true,
    };
  if (refusal instanceof ApiError && refusal.is('conflict'))
    return { words: refusal.problem.detail ?? t('contacts.failed'), closed: false };

  return { words: addRefusal(refusal, 'phone', t), closed: false };
}

/** The line under a code that no text can follow (sc-201615): a code no longer usable is not promised, nor one WhatsApp then failed to deliver. */
export function noTextWords(
  noText: NoText | null,
  { spent, undelivered }: { spent: boolean; undelivered: boolean },
  t: TFunction,
): string | null {
  if (noText == null || (noText === 'text' && undelivered)) return null;
  if (spent) return t('verifyPhone.cannotText');

  return t(noText === 'text' ? 'verifyPhone.textRefused' : 'verifyPhone.resendRefused');
}

export function addRefusal(refusal: unknown, kind: ContactKind, t: TFunction): string {
  const email = kind === 'email';

  if (refusal instanceof ApiError && refusal.is('already_linked'))
    return email ? t('contacts.alreadyLinked') : t('contacts.alreadyLinkedPhone');
  if (refusal instanceof ApiError && refusal.is('address_limit_reached'))
    return t(email ? 'contacts.limitEmails' : 'contacts.limitPhones', { most: CONTACTS_MOST });
  if (refusal instanceof ApiError && refusal.is('too_many_attempts')) {
    const lifts = lockLiftsAt(Number(refusal.response?.headers.get('Retry-After')));

    return lifts == null
      ? t('contacts.limitedSoon')
      : t('contacts.limitedBody', { time: formatTimeOfDay(lifts, dateLocale()) });
  }
  if (refusal instanceof ApiError && refusal.is('validation_failed'))
    return Object.values(refusal.fieldErrors())[0] ?? t('contacts.failed');

  return t('contacts.failed');
}

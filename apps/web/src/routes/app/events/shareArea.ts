import {
  SHARE_PASSPHRASE_FEWEST,
  SHARE_PASSPHRASE_MOST,
  type ShareLink,
  type ShareLinkTyped,
  type ShareScope,
  type VendorCategory,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';

export interface ShareDraft {
  scope: ShareScope;
  category: VendorCategory | '';
  payerId: string;
  endsOn: string;
  passphrase: string;
}

export type ShareField = 'category' | 'payerId' | 'endsOn' | 'passphrase';
export type ShareProblems = Partial<Record<ShareField, string>>;

export const SHARE_FIELDS: readonly ShareField[] = ['category', 'payerId', 'endsOn', 'passphrase'];

export const BLANK_SHARE: ShareDraft = {
  scope: 'whole',
  category: '',
  payerId: '',
  endsOn: '',
  passphrase: '',
};

/** One payer's share is the usual case (sc-94, Description): the form opens on it, with the first payer chosen, while there is a payer. */
export function blankFor(payers: readonly { id: string }[]): ShareDraft {
  const first = payers[0];

  return first == null ? BLANK_SHARE : { ...BLANK_SHARE, scope: 'payer', payerId: first.id };
}

export function sharePath(eventId: string): string {
  return `/app/events/${encodeURIComponent(eventId)}/budget/share`;
}

export function shareUrl(token: string, origin: string = window.location.origin): string {
  return `${origin}/b/${token}`;
}

function lengthOf(typed: string): number {
  return Array.from(typed).length;
}

/** The form's checks (sc-94, decided 17 Oct); the server makes them again. `today` is the event's, in its time zone. */
export function shareProblems(t: TFunction, draft: ShareDraft, today: string): ShareProblems {
  const problems: ShareProblems = {};
  const length = lengthOf(draft.passphrase);

  if (draft.scope === 'category' && draft.category === '')
    problems.category = t('shareLinks.noCategory');
  if (draft.scope === 'payer' && draft.payerId === '') problems.payerId = t('shareLinks.noPayer');
  if (draft.endsOn !== '' && draft.endsOn <= today) problems.endsOn = t('shareLinks.pastDate');
  if (length > 0 && length < SHARE_PASSPHRASE_FEWEST)
    problems.passphrase = t('shareLinks.shortPassphrase', { count: SHARE_PASSPHRASE_FEWEST });
  if (length > SHARE_PASSPHRASE_MOST)
    problems.passphrase = t('shareLinks.longPassphrase', { count: SHARE_PASSPHRASE_MOST });

  return problems;
}

export function sentShare(draft: ShareDraft): ShareLinkTyped {
  return {
    scope: draft.scope,
    category: draft.scope === 'category' && draft.category !== '' ? draft.category : null,
    payerId: draft.scope === 'payer' && draft.payerId !== '' ? draft.payerId : null,
    endsOn: draft.endsOn === '' ? null : draft.endsOn,
    passphrase: draft.passphrase === '' ? null : draft.passphrase,
  };
}

export function serverProblems(
  t: TFunction,
  violations: readonly { propertyPath: string }[],
): ShareProblems {
  const problems: ShareProblems = {};

  for (const one of violations) {
    if (one.propertyPath === 'category') problems.category = t('shareLinks.noCategory');
    if (one.propertyPath === 'payerId') problems.payerId = t('shareLinks.noPayer');
    if (one.propertyPath === 'endsOn') problems.endsOn = t('shareLinks.pastDate');
    if (one.propertyPath === 'passphrase')
      problems.passphrase = t('shareLinks.shortPassphrase', { count: SHARE_PASSPHRASE_FEWEST });
  }

  return problems;
}

export function titleOf(
  t: TFunction,
  link: Pick<ShareLink, 'scope' | 'category' | 'payer'>,
): string {
  if (link.scope === 'whole') return t('shareLinks.scopeWhole');
  if (link.scope === 'category')
    return link.category == null
      ? t('shareLinks.scopeCategory')
      : t(`vendors.categories.${link.category}`);

  return link.payer == null
    ? t('shareLinks.payerGone')
    : t('shareLinks.payersShare', { name: link.payer.name });
}

export function titleInSentence(
  t: TFunction,
  link: Pick<ShareLink, 'scope' | 'category' | 'payer'>,
): string {
  if (link.scope === 'whole') return t('shareLinks.scopeWholeInSentence');
  if (link.scope === 'payer' && link.payer != null)
    return t('shareLinks.payersShareInSentence', { name: link.payer.name });

  return titleOf(t, link);
}

export function shortDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

export function dayIn(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(at));
}

export function linkLine(
  t: TFunction,
  link: ShareLink,
  today: string,
  timeZone: string,
  locale: string,
): string {
  const lastDay = link.lastOpenedAt == null ? today : dayIn(link.lastOpenedAt, timeZone);
  const parts = [
    link.scope === 'whole'
      ? null
      : link.scope === 'category'
        ? t('shareLinks.scopeCategory')
        : t('shareLinks.scopePayer'),
    link.endsOn == null
      ? t('shareLinks.noEnd')
      : link.endsOn < today
        ? t('shareLinks.endedOn', { day: shortDay(link.endsOn, locale) })
        : t('shareLinks.ends', { day: shortDay(link.endsOn, locale) }),
    link.passphrase ? t('shareLinks.asksPassphrase') : null,
    link.opens === 0
      ? t('shareLinks.notOpened')
      : t('shareLinks.opened', { count: link.opens, day: shortDay(lastDay, locale) }),
    t('shareLinks.madeBy', { name: link.createdBy }),
  ];

  return parts.filter((part) => part != null).join(' · ');
}

export function zoneCity(timeZone: string): string {
  return (timeZone.split('/').at(-1) ?? timeZone).replaceAll('_', ' ');
}

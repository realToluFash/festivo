import i18next from 'i18next';

import type { LegalLang } from './legal.ts';
import { type NewTyped, FILLED, NO_PHOTO } from './newEvent.ts';
import type { Buying } from './planChange.ts';
import type { EventKey } from './today.ts';
import { SAMPLE_PICTURE } from './hostCard.ts';

/** sc-222725: a Free organisation still read-only for its ended Enterprise contract's invoice, as ReadOnlyRecovery.dc.html draws it. */
export interface Recovery {
  /** Whether Solo and Agency are sold to the organisation, which GET organisation will carry. */
  sold: boolean;
  /** New event as it opens: filled in, or given back after a recovery link or a reload. */
  form: 'filled' | 'restored' | 'reloaded';
}

export const ENDED_EVENTS: readonly EventKey[] = ['ireti', 'draft'];

export const INVOICES_ID = 'invoices-and-payments';

/** Settled by l10n, 31 Dec (#222890); sc-222888 adds it to the catalogue. */
const GUIDANCE: Record<LegalLang, string> = {
  en: 'Access is restored once payment for the new plan is confirmed. The Enterprise contract invoice is still due.',
  es: 'Se restablecerá el acceso cuando se confirme el pago del nuevo plan. La factura del contrato Enterprise sigue pendiente.',
  fr: 'L’accès sera rétabli dès la confirmation du paiement du nouveau forfait. La facture du contrat Enterprise reste à payer.',
  pt: 'O acesso é reposto assim que o pagamento do novo plano for confirmado. A fatura do contrato Enterprise continua por pagar.',
};

export function recoveryWords(lang: LegalLang) {
  const t = i18next.getFixedT(lang);

  return {
    banner: t('readOnly.banner'),
    title: (organisation: string) => t('readOnly.title', { organisation }),
    safe: t('readOnly.safe.form'),
    back: t('readOnly.back.form'),
    ask: t('readOnly.ask'),
    invoices: t('planAndBilling.taxInvoices.invoices'),
    compare: t('planAndBilling.compare.title'),
    guidance: GUIDANCE[lang],
  };
}

export function recoveryPaths(
  sold: boolean,
  lang: LegalLang,
  stays?: string,
): { invoices: string; compare: string | null } {
  const state = sold ? 'invoices-contract-ended' : 'invoices-contract-ended-unsold';
  const query = stays ?? `state=${state}${lang === 'en' ? '' : `&lang=${lang}`}`;
  const page = `/demo/settings/plan-and-billing?${query}`;

  return {
    invoices: `${page}#${INVOICES_ID}`,
    compare: sold ? `${page}&plans=compare` : null,
  };
}

const WITH_PHOTO: NewTyped = {
  ...FILLED,
  photo: true,
  picture: SAMPLE_PICTURE,
  described: 'Adaeze and Tunde under a flower arch',
  guests: true,
};

/** A reload keeps what was typed and loses the photo, with everything set on it. */
export function typedOf(form: Recovery['form']): NewTyped {
  return form === 'reloaded'
    ? { ...WITH_PHOTO, ...NO_PHOTO, picture: null, guests: false }
    : WITH_PHOTO;
}

/** What the tab remembers between the demo's pages, in memory only. */
let typed: NewTyped | null = null;
let active = false;
let settled = false;
let bought: Buying | null = null;

export const kept = {
  typed: () => typed,
  active: () => active,
  settled: () => settled,
  bought: () => bought,
  keep: (form: NewTyped) => {
    typed = form;
  },
  given: () => {
    typed = null;
  },
  paid: (plan: Buying) => {
    active = true;
    bought = plan;
  },
  /** The contract's invoice is paid, so its row reads Paid too. A plan paid for leaves it Due. */
  settle: () => {
    active = true;
    settled = true;
  },
  forget: () => {
    typed = null;
    active = false;
    settled = false;
    bought = null;
  },
};

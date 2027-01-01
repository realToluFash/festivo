import i18next from 'i18next';

import type { PaidKey, Period } from './comparePlans.ts';
import type { LegalLang } from './legal.ts';
import { ORGANISATION } from './readOnly.ts';
import type { DemoLink } from './settings.ts';

export type Payment = 'due' | 'failed' | 'processing' | 'unknown';

export type BoughtKey = Exclude<PaidKey, 'enterprise'>;

export interface Outstanding {
  plan: BoughtKey;
  interval: Period | null;
  payment: Payment;
}

/** One answer of GET /billing/plan and the invoice list: what the provider holds, or what the page last read. */
export interface BillingRead {
  held: Outstanding | null;
  plan: 'free' | PaidKey;
  period: Period;
  enterprise: 'due' | 'paid';
}

export type Outcome = { kind: 'confirmed'; plan: PaidKey } | { kind: 'ended' | 'refused' };

export type View = 'page' | 'compare';

/** Settled by l10n, 31 Dec and 1 Jan (#223659, #225076); sc-222888 adds them to the catalogue. */
const WORDS = {
  en: {
    label: 'Outstanding purchase',
    month: '{{plan}} (billed monthly)',
    year: '{{plan}} (billed yearly)',
    status: {
      due: 'Due',
      failed: 'Failed',
      processing: 'Processing',
      unknown: 'Status unavailable',
    },
    title: {
      due: 'The first payment for {{name}} is due.',
      failed: 'The first payment for {{name}} failed.',
      processing: 'The first payment for {{name}} is being confirmed.',
      unknown: 'We could not check the first payment for {{name}}.',
    },
    starts: '{{plan}} starts once this payment is confirmed. Until then, you stay on Free.',
    checkLater: 'Check again in a few minutes.',
    checkOr: 'Check again in a few minutes. If the status is still unavailable, email {{support}}.',
    checkAgain: 'Check again',
    notOpened: 'The payment page did not open. Select {{pay}} to try again.',
    already: 'You already have a purchase to finish. No new purchase was started.',
    boxHeld: 'You started buying {{name}}. <check>Check the payment status above.</check>',
    confirmed: 'Payment confirmed. {{organisation}} is now on {{plan}}.',
    ended: 'This purchase has ended. {{organisation}} is still on Free.',
    refused: 'This plan change is not available for this subscription.',
    boxOther: 'You cannot buy {{plan}} while your purchase of {{held}} is pending.',
    payName: 'Pay now for {{name}}',
  },
  es: {
    label: 'Compra pendiente',
    month: '{{plan}} (facturación mensual)',
    year: '{{plan}} (facturación anual)',
    status: {
      due: 'Pendiente',
      failed: 'Fallido',
      processing: 'En proceso',
      unknown: 'Estado no disponible',
    },
    title: {
      due: 'Está pendiente el primer pago de {{name}}.',
      failed: 'Ha fallado el primer pago de {{name}}.',
      processing: 'Se está confirmando el primer pago de {{name}}.',
      unknown: 'No hemos podido consultar el estado del primer pago de {{name}}.',
    },
    starts:
      '{{plan}} se activará cuando se confirme este pago. Hasta entonces, seguirá en el plan Gratuito.',
    checkLater: 'Vuelva a consultar el estado dentro de unos minutos.',
    checkOr:
      'Vuelva a consultar el estado dentro de unos minutos. Si sigue sin estar disponible, escriba a {{support}}.',
    checkAgain: 'Volver a consultar',
    notOpened:
      'No se ha podido abrir la página de pago. Seleccione «{{pay}}» para volver a intentarlo.',
    already: 'Ya tiene una compra pendiente. No se ha iniciado otra.',
    boxHeld:
      'Ha iniciado la compra de {{name}}. <check>Consulte arriba el estado del pago.</check>',
    confirmed: 'Pago confirmado. {{organisation}} ya está en el plan {{plan}}.',
    ended: 'Esta compra ya no está activa. {{organisation}} sigue en el plan Gratuito.',
    refused: 'Este cambio de plan no está disponible para esta suscripción.',
    boxOther: 'No puede comprar {{plan}} mientras esté pendiente la compra de {{held}}.',
    payName: 'Pagar {{name}}',
  },
  fr: {
    label: 'Achat en attente',
    month: '{{plan}} (facturation mensuelle)',
    year: '{{plan}} (facturation annuelle)',
    status: {
      due: 'À payer',
      failed: 'Échec',
      processing: 'En cours',
      unknown: 'Statut indisponible',
    },
    title: {
      due: 'Le premier paiement du forfait {{name}} reste à régler.',
      failed: 'Le premier paiement du forfait {{name}} a échoué.',
      processing: 'La confirmation du premier paiement du forfait {{name}} est en cours.',
      unknown: 'Nous n’avons pas pu vérifier le statut du premier paiement du forfait {{name}}.',
    },
    starts:
      '{{plan}} s’activera dès la confirmation du paiement. D’ici là, vous restez au forfait Gratuit.',
    checkLater: 'Vérifiez de nouveau dans quelques minutes.',
    checkOr:
      'Vérifiez de nouveau dans quelques minutes. Si le statut reste indisponible, écrivez à {{support}}.',
    checkAgain: 'Vérifier de nouveau',
    notOpened: 'La page de paiement n’a pas pu s’ouvrir. Sélectionnez « {{pay}} » pour réessayer.',
    already: 'Vous avez déjà un achat à terminer. Aucun nouvel achat n’a été lancé.',
    boxHeld:
      'Vous avez commencé l’achat du forfait {{name}}. <check>Consultez le statut du paiement plus haut.</check>',
    confirmed: 'Paiement confirmé. {{organisation}} est désormais au forfait {{plan}}.',
    ended: 'Cet achat n’est plus en cours. {{organisation}} reste au forfait Gratuit.',
    refused: 'Ce changement de forfait n’est pas disponible pour cet abonnement.',
    boxOther:
      'Vous ne pouvez pas acheter {{plan}} tant que l’achat du forfait {{held}} est en attente.',
    payName: 'Payer le forfait {{name}}',
  },
  pt: {
    label: 'Compra pendente',
    month: '{{plan}} (faturação mensal)',
    year: '{{plan}} (faturação anual)',
    status: {
      due: 'Por pagar',
      failed: 'Falhou',
      processing: 'Em curso',
      unknown: 'Estado indisponível',
    },
    title: {
      due: 'O primeiro pagamento de {{name}} está por pagar.',
      failed: 'O primeiro pagamento de {{name}} falhou.',
      processing: 'O primeiro pagamento de {{name}} está a ser confirmado.',
      unknown: 'Não foi possível verificar o estado do primeiro pagamento de {{name}}.',
    },
    starts:
      '{{plan}} fica ativo assim que este pagamento for confirmado. Até lá, mantém-se o plano Gratuito.',
    checkLater: 'Volte a verificar daqui a alguns minutos.',
    checkOr:
      'Volte a verificar daqui a alguns minutos. Se o estado continuar indisponível, escreva para {{support}}.',
    checkAgain: 'Verificar novamente',
    notOpened:
      'Não foi possível abrir a página de pagamento. Selecione «{{pay}}» para tentar novamente.',
    already: 'Já tem uma compra por concluir. Não foi iniciada outra compra.',
    boxHeld:
      'A compra de {{name}} já foi iniciada. <check>Consulte o estado do pagamento acima.</check>',
    confirmed: 'Pagamento confirmado. {{organisation}} passou para o plano {{plan}}.',
    ended: 'Esta compra já não está em curso. {{organisation}} continua no plano Gratuito.',
    refused: 'Esta alteração de plano não está disponível para esta subscrição.',
    boxOther: 'Não pode comprar {{plan}} enquanto a compra de {{held}} estiver pendente.',
    payName: 'Pagar {{name}}',
  },
} as const satisfies Record<LegalLang, unknown>;

const PLAN_NAMES: Record<PaidKey, string> = {
  solo: 'Solo',
  agency: 'Agency',
  enterprise: 'Enterprise',
};

export const SUPPORT = 'support@soirely.com';

function fill(words: string, values: Record<string, string>): string {
  return words.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => values[key] ?? whole);
}

export function outstandingWords(lang: LegalLang) {
  const w = WORDS[lang];
  const payNow = i18next.getFixedT(lang)('planAndBilling.taxInvoices.payNow');
  const nameOf = (held: Outstanding) => {
    const plan = PLAN_NAMES[held.plan];

    return held.interval == null ? plan : fill(w[held.interval], { plan });
  };

  return {
    label: w.label,
    payNow,
    checkAgain: w.checkAgain,
    checkLater: w.checkLater,
    already: w.already,
    status: w.status,
    notOpened: fill(w.notOpened, { pay: payNow }),
    title: (held: Outstanding) => fill(w.title[held.payment], { name: nameOf(held) }),
    starts: (held: Outstanding) => fill(w.starts, { plan: PLAN_NAMES[held.plan] }),
    payName: (held: Outstanding) => fill(w.payName, { name: nameOf(held) }),
    checkOr: () => {
      const [before = '', after = ''] = w.checkOr.split('{{support}}');

      return { before, after };
    },
    boxHeld: (held: Outstanding) => {
      const [before = '', link = ''] = fill(w.boxHeld, { name: nameOf(held) }).split(/<\/?check>/);

      return { before, link };
    },
    boxOther: (plan: BoughtKey, held: Outstanding) =>
      fill(w.boxOther, { plan: PLAN_NAMES[plan], held: PLAN_NAMES[held.plan] }),
    outcome: (outcome: Outcome, organisation: string) =>
      outcome.kind === 'confirmed'
        ? fill(w.confirmed, { organisation, plan: PLAN_NAMES[outcome.plan] })
        : fill(w[outcome.kind], { organisation }),
  };
}

export function payable(held: Outstanding): boolean {
  return held.payment === 'due' || held.payment === 'failed';
}

export function outcomeOf(read: BillingRead): Outcome | null {
  if (read.held != null) return null;

  return read.plan === 'free' ? { kind: 'ended' } : { kind: 'confirmed', plan: read.plan };
}

/** Either payment lifts it: the Enterprise invoice's, or the new plan's first one. */
export function isReadOnly(read: BillingRead): boolean {
  return read.enterprise === 'due' && read.plan === 'free';
}

/** The provider's side of the first payment, which the page sees only when it reads again. */
export function paymentBecomes(
  read: BillingRead,
  to: Payment | 'confirmed' | 'ended',
): BillingRead {
  if (read.held == null) return read;
  if (to === 'ended') return { ...read, held: null };
  if (to === 'confirmed')
    return {
      ...read,
      held: null,
      plan: read.held.plan,
      period: read.held.interval ?? 'month',
    };

  return { ...read, held: { ...read.held, payment: to } };
}

export interface PurchaseStart {
  /** The page under it starts over when this changes. */
  key: string;
  /** The page's own address, which the read-only banner's links stay on. */
  query: string;
  organisation: string;
  seen: BillingRead;
  server: BillingRead;
  notOpened: View | null;
  /** This tab has just paid, so it reads Confirming your payment… until a read reports the purchase. */
  justPaid: boolean;
}

const NONE: BillingRead = { held: null, plan: 'free', period: 'month', enterprise: 'paid' };

const holding = (
  plan: BoughtKey,
  payment: Payment,
  interval: Period | null = plan === 'solo' ? 'month' : 'year',
): BillingRead => ({ ...NONE, held: { plan, interval, payment } });

interface Case {
  seen: BillingRead;
  server?: BillingRead;
  notOpened?: boolean;
  justPaid?: boolean;
}

const SOLO = holding('solo', 'processing');
const AGENCY = holding('agency', 'processing');

const SOLO_DUE = holding('solo', 'due');
const AGENCY_DUE = holding('agency', 'due');

const CASES = {
  'solo-due': { seen: holding('solo', 'due') },
  'solo-failed': { seen: holding('solo', 'failed') },
  'solo-processing': { seen: SOLO },
  'solo-unavailable': { seen: holding('solo', 'unknown') },
  'solo-not-opened': { seen: holding('solo', 'due'), notOpened: true },
  'solo-no-interval': { seen: holding('solo', 'due', null) },
  'agency-due': { seen: holding('agency', 'due') },
  'agency-failed': { seen: holding('agency', 'failed') },
  'agency-processing': { seen: AGENCY },
  'agency-unavailable': { seen: holding('agency', 'unknown') },
  'agency-not-opened': { seen: holding('agency', 'due'), notOpened: true },
  'solo-check-confirmed': { seen: SOLO, server: paymentBecomes(SOLO, 'confirmed') },
  'agency-check-confirmed': { seen: AGENCY, server: paymentBecomes(AGENCY, 'confirmed') },
  'check-ended': { seen: SOLO, server: NONE },
  'solo-pay-processing': { seen: SOLO_DUE, server: SOLO },
  'solo-pay-confirmed': { seen: SOLO_DUE, server: paymentBecomes(SOLO_DUE, 'confirmed') },
  'agency-pay-confirmed': { seen: AGENCY_DUE, server: paymentBecomes(AGENCY_DUE, 'confirmed') },
  'agency-pay-ended': { seen: AGENCY_DUE, server: NONE },
  'agency-retry-ended': { seen: AGENCY_DUE, server: NONE, notOpened: true },
  'solo-confirmed': { seen: paymentBecomes(SOLO, 'confirmed') },
  'agency-confirmed': { seen: paymentBecomes(AGENCY, 'confirmed') },
  ended: { seen: NONE },
  'second-tab': { seen: NONE, server: holding('solo', 'due') },
  'just-paid': { seen: NONE, server: holding('solo', 'failed'), justPaid: true },
} as const satisfies Record<string, Case>;

export type PurchaseCase = keyof typeof CASES;

export const PURCHASE_CASES = Object.keys(CASES) as PurchaseCase[];

const PREFIX = 'purchase-';
const READ_ONLY = 'read-only-';

/** Two of one planner's organisations, which only the name tells apart. */
const ORGANISATIONS: Record<string, string> = {
  lagos: 'Adunni & Daughters Weddings and Celebrations, Lagos',
  london: 'Adunni & Daughters Weddings and Celebrations, London',
};

export function purchaseStartOf(params: URLSearchParams): PurchaseStart | null {
  const raw = params.get('state') ?? '';
  if (!raw.startsWith(PREFIX)) return null;
  const rest = raw.slice(PREFIX.length);
  const due = rest.startsWith(READ_ONLY);
  const name = PURCHASE_CASES.find((one) => one === (due ? rest.slice(READ_ONLY.length) : rest));
  if (name == null) return null;
  const { seen, server = seen, notOpened = false, justPaid = false }: Case = CASES[name];
  const enterprise = due ? 'due' : 'paid';
  const org = params.get('org') ?? '';
  const kept = new URLSearchParams(params);
  kept.delete('plans');

  return {
    key: `${raw}:${org}`,
    query: kept.toString(),
    organisation: ORGANISATIONS[org] ?? ORGANISATION,
    seen: { ...seen, enterprise },
    server: { ...server, enterprise },
    notOpened: !notOpened ? null : params.get('plans') === 'compare' ? 'compare' : 'page',
    justPaid,
  };
}

const at = (state: string, name: string, rest = ''): DemoLink => ({
  to: `/demo/settings/plan-and-billing?state=${PREFIX}${state}${rest}`,
  name,
});

const COMPARE = '&plans=compare';

const PAYMENTS: readonly [PurchaseCase, string][] = [
  ['solo-due', 'Solo monthly, Due'],
  ['solo-failed', 'Solo monthly, Failed'],
  ['solo-processing', 'Solo monthly, Processing: Check again finds it still held'],
  ['solo-unavailable', 'Solo monthly, Status unavailable'],
  ['solo-not-opened', 'Solo monthly, Pay now did not open'],
  ['agency-due', 'Agency yearly, Due'],
  ['agency-failed', 'Agency yearly, Failed'],
  ['agency-processing', 'Agency yearly, Processing'],
  ['agency-unavailable', 'Agency yearly, Status unavailable'],
  ['agency-not-opened', 'Agency yearly, Pay now did not open'],
];

const STALE_PAY: readonly [PurchaseCase, string][] = [
  ['solo-pay-processing', 'Pay now after the payment started processing: nothing to pay'],
  ['solo-pay-confirmed', 'Solo monthly, Pay now after the payment was confirmed'],
  ['agency-pay-confirmed', 'Agency yearly, Pay now after the payment was confirmed'],
  ['agency-pay-ended', 'Agency yearly, Pay now after the purchase ended'],
  ['agency-retry-ended', 'Agency yearly, Pay now did not open, then the purchase ended'],
];

export const PURCHASE_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Plan and billing, the Enterprise invoice still Due: read-only',
    states: [
      ...PAYMENTS.map(([state, name]) => at(READ_ONLY + state, name)),
      at(`${READ_ONLY}solo-due`, 'Solo monthly, Due, for billing.read alone', '&as=julien'),
      at(
        `${READ_ONLY}solo-unavailable`,
        'Solo monthly, Status unavailable, for billing.read alone',
        '&as=julien',
      ),
      at(`${READ_ONLY}solo-confirmed`, 'The plan paid first: on Solo, the invoice still Due'),
    ],
  },
  {
    name: 'Plan and billing, the Enterprise invoice paid',
    states: [
      ...PAYMENTS.map(([state, name]) => at(state, name)),
      at('solo-no-interval', 'Solo, the interval unknown'),
      at('solo-due', 'Solo monthly, Due, for billing.read alone', '&as=julien'),
      at('solo-check-confirmed', 'Processing: Check again finds the payment confirmed'),
      at('agency-check-confirmed', 'Agency yearly, Processing: Check again finds it confirmed'),
      at('check-ended', 'Processing: Check again finds the purchase ended'),
      ...STALE_PAY.map(([state, name]) => at(state, name)),
      at('solo-confirmed', 'Confirmed: on Solo'),
      at('agency-confirmed', 'Confirmed: on Agency, yearly'),
      at('ended', 'The purchase ended or was released: Free, and a fresh checkout'),
      at('just-paid', 'This tab has just paid: Confirming until a read reports the purchase'),
    ],
  },
  {
    name: 'Compare plans',
    states: [
      ...PAYMENTS.map(([state, name]) => at(state, name, COMPARE)),
      at(`${READ_ONLY}solo-due`, 'Read-only, Solo monthly, Due', COMPARE),
      at(`${READ_ONLY}agency-due`, 'Read-only, Agency yearly, Due', COMPARE),
      at('solo-due', 'Two organisations with like names: Lagos', `&org=lagos${COMPARE}`),
      at('solo-due', 'Two organisations with like names: London', `&org=london${COMPARE}`),
      at('solo-check-confirmed', 'Check again finds the payment confirmed', COMPARE),
      at('check-ended', 'Check again finds the purchase ended', COMPARE),
      ...STALE_PAY.map(([state, name]) => at(state, name, COMPARE)),
      at('second-tab', 'Buy in a second tab: nothing new is started', COMPARE),
      at('ended', 'No purchase held: Buy on Solo and Agency', COMPARE),
    ],
  },
  {
    name: 'The notice in each language, and a long name',
    states: (['es', 'fr', 'pt'] as const).flatMap((lang) => [
      at(`${READ_ONLY}solo-due`, `Plan and billing, read-only (${lang})`, `&lang=${lang}`),
      at('agency-unavailable', `Compare plans (${lang})`, `&lang=${lang}&org=lagos${COMPARE}`),
      at('solo-check-confirmed', `Check again (${lang})`, `&lang=${lang}&org=lagos${COMPARE}`),
    ]),
  },
];

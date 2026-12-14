/** The ten actions CreditCorrections writes, as organisation.credits_<action> (sc-147455). */
export const CREDIT_ACTIONS = [
  'granted',
  'grant_asked',
  'grant_approved',
  'grant_declined',
  'grant_withdrawn',
  'credited_back',
  'credit_back_asked',
  'credit_back_approved',
  'credit_back_declined',
  'credit_back_withdrawn',
] as const;

export type CreditAction = (typeof CREDIT_ACTIONS)[number];

export type CreditLang = 'en' | 'es' | 'fr' | 'pt';

/** What the entry already records: credits [null, amount], balance [before, after] (equal when it did not move), reason, and a decline's own reason. askedBy, decidedBy and creditLine stay unshown. */
export interface CreditRecord {
  action: CreditAction;
  credits: number;
  balance: readonly [number, number];
  reason: string;
  declinedBecause?: string;
}

const NUMBERS: Record<CreditLang, string> = {
  en: 'en-GB',
  es: 'es-ES',
  fr: 'fr-FR',
  pt: 'pt-PT',
};

/** sc-169428's words; es, fr and pt are drafts for the linguist, from the API's audit.what.* for these actions. */
const WORDS: Record<
  CreditLang,
  {
    credit: { one: string; other: string; many: string };
    what: Record<CreditAction, (credits: string) => string>;
    moved: (before: string, after: string) => string;
    kept: (balance: string) => string;
    reason: string;
    declinedBecause: string;
    support: string;
  }
> = {
  en: {
    credit: { one: 'credit', other: 'credits', many: 'credits' },
    what: {
      granted: (n) => `Granted ${n}`,
      grant_asked: (n) => `Asked for a grant of ${n}, awaiting approval`,
      grant_approved: (n) => `Approved a grant of ${n}`,
      grant_declined: (n) => `Declined a grant of ${n}`,
      grant_withdrawn: (n) => `Withdrew a grant of ${n}`,
      credited_back: (n) => `Gave ${n} back for failed messages`,
      credit_back_asked: (n) =>
        `Asked for a credit back of ${n} for failed messages, awaiting approval`,
      credit_back_approved: (n) => `Approved a credit back of ${n} for failed messages`,
      credit_back_declined: (n) => `Declined a credit back of ${n} for failed messages`,
      credit_back_withdrawn: (n) => `Withdrew a credit back of ${n} for failed messages`,
    },
    moved: (before, after) => `Balance ${before} → ${after}`,
    kept: (balance) => `Balance ${balance}, unchanged`,
    reason: 'Reason',
    declinedBecause: 'Declined because',
    support: 'Soirely support',
  },
  es: {
    credit: { one: 'crédito', other: 'créditos', many: 'de créditos' },
    what: {
      granted: (n) => `Concedió ${n}`,
      grant_asked: (n) => `Solicitó una concesión de ${n}, pendiente de aprobación`,
      grant_approved: (n) => `Aprobó una concesión de ${n}`,
      grant_declined: (n) => `Rechazó una concesión de ${n}`,
      grant_withdrawn: (n) => `Retiró una concesión de ${n}`,
      credited_back: (n) => `Devolvió ${n} por mensajes fallidos`,
      credit_back_asked: (n) =>
        `Solicitó una devolución de ${n} por mensajes fallidos, pendiente de aprobación`,
      credit_back_approved: (n) => `Aprobó una devolución de ${n} por mensajes fallidos`,
      credit_back_declined: (n) => `Rechazó una devolución de ${n} por mensajes fallidos`,
      credit_back_withdrawn: (n) => `Retiró una devolución de ${n} por mensajes fallidos`,
    },
    moved: (before, after) => `Saldo ${before} → ${after}`,
    kept: (balance) => `Saldo ${balance}, sin cambios`,
    reason: 'Motivo',
    declinedBecause: 'Motivo del rechazo',
    support: 'Soporte de Soirely',
  },
  fr: {
    credit: { one: 'crédit', other: 'crédits', many: 'de crédits' },
    what: {
      granted: (n) => `A accordé ${n}`,
      grant_asked: (n) => `A demandé l’octroi de ${n}, en attente d’approbation`,
      grant_approved: (n) => `A approuvé l’octroi de ${n}`,
      grant_declined: (n) => `A refusé l’octroi de ${n}`,
      grant_withdrawn: (n) => `A retiré sa demande d’octroi de ${n}`,
      credited_back: (n) => `A restitué ${n} pour des messages en échec`,
      credit_back_asked: (n) =>
        `A demandé la restitution de ${n} pour des messages en échec, en attente d’approbation`,
      credit_back_approved: (n) => `A approuvé la restitution de ${n} pour des messages en échec`,
      credit_back_declined: (n) => `A refusé la restitution de ${n} pour des messages en échec`,
      credit_back_withdrawn: (n) =>
        `A retiré sa demande de restitution de ${n} pour des messages en échec`,
    },
    moved: (before, after) => `Solde ${before} → ${after}`,
    kept: (balance) => `Solde ${balance}, inchangé`,
    reason: 'Motif',
    declinedBecause: 'Motif du refus',
    support: 'Assistance Soirely',
  },
  pt: {
    credit: { one: 'crédito', other: 'créditos', many: 'de créditos' },
    what: {
      granted: (n) => `Atribuiu ${n}`,
      grant_asked: (n) => `Pediu a atribuição de ${n}, a aguardar aprovação`,
      grant_approved: (n) => `Aprovou uma atribuição de ${n}`,
      grant_declined: (n) => `Recusou uma atribuição de ${n}`,
      grant_withdrawn: (n) => `Retirou uma atribuição de ${n}`,
      credited_back: (n) => `Devolveu ${n} por mensagens falhadas`,
      credit_back_asked: (n) =>
        `Pediu uma devolução de ${n} por mensagens falhadas, a aguardar aprovação`,
      credit_back_approved: (n) => `Aprovou uma devolução de ${n} por mensagens falhadas`,
      credit_back_declined: (n) => `Recusou uma devolução de ${n} por mensagens falhadas`,
      credit_back_withdrawn: (n) => `Retirou uma devolução de ${n} por mensagens falhadas`,
    },
    moved: (before, after) => `Saldo ${before} → ${after}`,
    kept: (balance) => `Saldo ${balance}, sem alterações`,
    reason: 'Motivo',
    declinedBecause: 'Motivo da recusa',
    support: 'Apoio da Soirely',
  },
};

export function creditNumber(value: number, lang: CreditLang): string {
  return new Intl.NumberFormat(NUMBERS[lang]).format(value);
}

/** "1 credit", "15,000 credits", "15 000 crédits", "1 000 000 de crédits": the reader's number format and plural. */
export function creditsWords(credits: number, lang: CreditLang): string {
  const kind = new Intl.PluralRules(NUMBERS[lang]).select(credits);
  const word = WORDS[lang].credit;

  return `${creditNumber(credits, lang)} ${kind === 'one' ? word.one : kind === 'many' ? word.many : word.other}`;
}

/** The entry's line: what was done, with its amount; a credit back names no line. */
export function creditWhat(record: CreditRecord, lang: CreditLang = 'en'): string {
  return WORDS[lang].what[record.action](creditsWords(record.credits, lang));
}

/** The four actions that move the balance; the other six leave it as it was. */
const MOVES: ReadonlySet<CreditAction> = new Set([
  'granted',
  'grant_approved',
  'credited_back',
  'credit_back_approved',
]);

/** Chosen by the action, not by the numbers: the recorded balance is clamped at 0, so a grant to an account below 0 can record [0, 0] and still reads "Balance 0 → 0". */
export function balanceWords(record: CreditRecord, lang: CreditLang = 'en'): string {
  const [before, after] = record.balance;
  const words = WORDS[lang];

  return MOVES.has(record.action)
    ? words.moved(creditNumber(before, lang), creditNumber(after, lang))
    : words.kept(creditNumber(before, lang));
}

/** The asker's reason on every entry, and on a decline a second row with the decline's. */
export function creditRows(
  record: CreditRecord,
  lang: CreditLang = 'en',
): { label: string; value: string }[] {
  const words = WORDS[lang];

  return [
    { label: words.reason, value: record.reason },
    ...(record.declinedBecause == null
      ? []
      : [{ label: words.declinedBecause, value: record.declinedBecause }]),
  ];
}

export function supportWords(lang: CreditLang = 'en'): string {
  return WORDS[lang].support;
}

/** The export's what and changes columns, in the same words: changes joined with "; ", as the API joins them. */
export function creditExport(
  record: CreditRecord,
  lang: CreditLang = 'en',
): { what: string; changes: string } {
  const pair = (label: string, value: string) =>
    lang === 'fr' ? `${label}\u00a0: ${value}` : `${label}: ${value}`;

  return {
    what: creditWhat(record, lang),
    changes: [
      balanceWords(record, lang),
      ...creditRows(record, lang).map((row) => pair(row.label, row.value)),
    ].join('; '),
  };
}

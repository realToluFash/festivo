/** sc-4328: the "Reply received" rows under a guest's answer row, one per receipt that fell due, newest first. Their state and time are sc-3942's delivery record; on main since #6495. */

export type ReceiptState =
  'sending' | 'sent' | 'delivered' | 'read' | 'reportedSpam' | 'bounced' | 'failed' | 'notSent';

/** sc-3942's reasons, the words Who it reached already gives (eventMessages). */
export type ReceiptWhy = 'doesntExist' | 'unsubscribed' | 'noEmail' | 'addressBouncing';

export interface Receipt {
  id: string;
  state: ReceiptState;
  /** The day and the 24-hour time it went, or fell due when it was not sent, in the event's time zone. */
  on: string;
  at: string;
  /** Bounced: the provider's reason; Not sent: why. No other state has one. */
  why?: ReceiptWhy;
}

export type RowLang = 'en' | 'fr' | 'pt';

/** sc-3942's shapes (sc-3966), DeliveryMark's keys, as Who it reached maps them: Read and Reported as spam take Delivered's, Failed takes Bounced's. */
export type ReceiptMark = 'sending' | 'sent' | 'delivered' | 'bounced' | 'notsent';

interface RowWords {
  title: string;
  state: Record<ReceiptState, string>;
  why: Record<ReceiptWhy, string>;
  locale: string;
}

/** English is the story's copy; fr and pt reuse the app's catalogues (eventMessages) for sc-3942's words. "Reply received" in fr and pt is [ux]'s draft until [l10n] writes it. */
export const RECEIPT_WORDS: Record<RowLang, RowWords> = {
  en: {
    title: 'Reply received',
    state: {
      sending: 'Sending…',
      sent: 'Sent',
      delivered: 'Delivered',
      read: 'Read',
      reportedSpam: 'Reported as spam',
      bounced: 'Bounced',
      failed: 'Failed',
      notSent: 'Not sent',
    },
    why: {
      doesntExist: 'This address doesn’t exist (5.1.1)',
      unsubscribed: 'Unsubscribed',
      noEmail: 'No email address',
      addressBouncing: 'Address is bouncing',
    },
    locale: 'en-US',
  },
  fr: {
    title: 'Réponse reçue',
    state: {
      sending: 'Envoi en cours…',
      sent: 'Envoyé',
      delivered: 'Remis',
      read: 'Lu',
      reportedSpam: 'Signalé comme spam',
      bounced: 'Rejeté',
      failed: 'Échec',
      notSent: 'Non envoyé',
    },
    why: {
      doesntExist: 'Cette adresse n’existe pas (5.1.1)',
      unsubscribed: 'Désabonnement',
      noEmail: 'Aucune adresse e-mail',
      addressBouncing: 'L’adresse rejette les e-mails',
    },
    locale: 'fr-FR',
  },
  pt: {
    title: 'Resposta recebida',
    state: {
      sending: 'A enviar…',
      sent: 'Enviado',
      delivered: 'Entregue',
      read: 'Lido',
      reportedSpam: 'Marcado como spam',
      bounced: 'Devolvido',
      failed: 'Falhou',
      notSent: 'Não enviado',
    },
    why: {
      doesntExist: 'Este endereço não existe (5.1.1)',
      unsubscribed: 'Cancelou a subscrição',
      noEmail: 'Sem endereço de e-mail',
      addressBouncing: 'O endereço está a devolver os e-mails',
    },
    locale: 'pt-BR',
  },
};

export function markOf(state: ReceiptState): ReceiptMark {
  switch (state) {
    case 'sending':
    case 'sent':
    case 'delivered':
    case 'bounced':
      return state;
    case 'read':
    case 'reportedSpam':
      return 'delivered';
    case 'failed':
      return 'bounced';
    case 'notSent':
      return 'notsent';
  }
}

export interface ReceiptLine {
  id: string;
  mark: ReceiptMark;
  line: string;
  why: string | null;
}

export function receiptLines(
  receipts: readonly Receipt[],
  lang: RowLang = 'en',
  locale: string = RECEIPT_WORDS[lang].locale,
): ReceiptLine[] {
  const w = RECEIPT_WORDS[lang];
  const day = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  return [...receipts]
    .sort((a, b) => `${b.on}T${b.at}`.localeCompare(`${a.on}T${a.at}`))
    .map((one) => ({
      id: one.id,
      mark: markOf(one.state),
      line: `${w.state[one.state]} · ${day.format(new Date(`${one.on}T12:00:00Z`))}, ${one.at}`,
      why:
        one.why != null && (one.state === 'bounced' || one.state === 'notSent')
          ? w.why[one.why]
          : null,
    }));
}

export function receiptWaitingLine(due: string): string {
  return `Demo only: the receipt goes at ${due}, 5 minutes after the last change, and a change before then starts the 5 minutes again. No row shows until it goes.`;
}

/** Only a host who manages guests (guests.manage) sees the receipt, as with the contact details: its rows and the demo's waiting line. */
export function receiptShown(
  g: { receipts?: readonly Receipt[]; receiptDue?: string },
  manages: boolean,
): { receipts: readonly Receipt[] | null; due: string | null } {
  if (!manages) return { receipts: null, due: null };

  return { receipts: g.receipts ?? null, due: g.receiptDue ?? null };
}

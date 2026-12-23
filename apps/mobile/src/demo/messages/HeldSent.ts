import type { Held, HeldAfterSend, HeldChannel } from './Held.ts';
import {
  NOW,
  type NotReached,
  PAGE_LINE,
  type ReachGroup,
  type ReachLine,
  SUBJECT,
  initialsOf,
} from './MessagesSample.ts';
import { CHANNEL_WORD, type ChannelKey, W, say } from './MessagesWords.ts';
import { SENDING_LINE } from './PageOnlySample.ts';
import { TEXTED_LINE } from './TrySms.ts';

/** sc-203693: a sent message whose paid notices wait for credits. Its header names a channel only once a notice went by it. */
export const HELD_SENT_STATES = [
  'sentHeldSms',
  'sentHeldEmail',
  'sentHeldPartial',
  'sentHeldEmailPartial',
  'sentHeldQuiet',
  'sentHeldCleared',
  'sentHeldNoQueue',
  'sentHeldQueue',
  'sentHeldQueueAsk',
  'sentHeldClearing',
  'sentHeldEmpty',
  'sentHeldEs',
  'sentHeldFr',
  'sentHeldPt',
  'sentHeldEmptyEs',
  'sentHeldEmptyFr',
  'sentHeldEmptyPt',
] as const;

export type HeldSentState = (typeof HELD_SENT_STATES)[number];

export function isHeldSentState(state: string | null): state is HeldSentState {
  return HELD_SENT_STATES.some((one) => one === state);
}

export type HeldLanguage = 'en' | 'es' | 'fr' | 'pt';

/** The shortcut and the queue's heading are one string; both sentences are l10n's (#203772). */
export const HELD_QUEUE_WORDS: Record<HeldLanguage, { title: string; empty: string }> = {
  en: { title: 'Waiting for credits', empty: 'No messages are waiting for credits.' },
  es: { title: 'A la espera de créditos', empty: 'No hay mensajes a la espera de créditos.' },
  fr: { title: 'En attente de crédits', empty: 'Aucun message en attente de crédits.' },
  pt: { title: 'À espera de créditos', empty: 'Não há mensagens à espera de créditos.' },
};

/** One paid channel of the original send. Whoever is in none of the three others still waits for credits. */
export interface PaidSend {
  all: number;
  delivered: number;
  sent: number;
  quiet: number;
}

export interface HeldReport {
  count: number;
  emailed: number;
  sms: PaidSend;
  wa: PaidSend;
  others: boolean;
  /** The member can open the queue from the Messages list. */
  opensQueue: boolean;
  canBill: boolean;
  /** The event's queue clears between the tap and the page. */
  clearing: boolean;
  startsInQueue: boolean;
  language: HeldLanguage;
}

const NONE: PaidSend = { all: 0, delivered: 0, sent: 0, quiet: 0 };
const paid = (all: number, went: Partial<PaidSend> = {}): PaidSend => ({ ...NONE, all, ...went });

const SMS_ONLY: HeldReport = {
  count: 64,
  emailed: 0,
  sms: paid(58),
  wa: NONE,
  others: true,
  opensQueue: true,
  canBill: true,
  clearing: false,
  startsInQueue: false,
  language: 'en',
};
export const EMAILS_ON_RECORD = 60;
const WITH_EMAIL: HeldReport = {
  ...SMS_ONLY,
  emailed: EMAILS_ON_RECORD,
  sms: paid(40),
  wa: paid(18),
};

export const waitingOf = ({ all, delivered, sent, quiet }: PaidSend): number =>
  all - delivered - sent - quiet;

const allWent = (one: PaidSend): PaidSend => paid(one.all, { delivered: one.all });

function emptied(report: HeldReport): HeldReport {
  return { ...report, sms: allWent(report.sms), wa: allWent(report.wa), others: false };
}

const emptyIn = (language: HeldLanguage): HeldReport => ({
  ...emptied(SMS_ONLY),
  startsInQueue: true,
  language,
});

const REPORTS: Record<HeldSentState, HeldReport> = {
  sentHeldSms: SMS_ONLY,
  sentHeldEmail: WITH_EMAIL,
  sentHeldPartial: { ...SMS_ONLY, sms: paid(58, { delivered: 14, sent: 6 }) },
  sentHeldEmailPartial: { ...WITH_EMAIL, sms: paid(40, { sent: 1 }) },
  sentHeldQuiet: { ...SMS_ONLY, sms: paid(58, { quiet: 40 }) },
  sentHeldCleared: { ...SMS_ONLY, sms: paid(58, { delivered: 55, sent: 3 }) },
  sentHeldNoQueue: { ...SMS_ONLY, opensQueue: false },
  sentHeldQueue: { ...SMS_ONLY, startsInQueue: true },
  sentHeldQueueAsk: { ...SMS_ONLY, startsInQueue: true, canBill: false },
  sentHeldClearing: { ...SMS_ONLY, clearing: true },
  sentHeldEmpty: emptyIn('en'),
  sentHeldEs: { ...SMS_ONLY, language: 'es' },
  sentHeldFr: { ...SMS_ONLY, language: 'fr' },
  sentHeldPt: { ...SMS_ONLY, language: 'pt' },
  sentHeldEmptyEs: emptyIn('es'),
  sentHeldEmptyFr: emptyIn('fr'),
  sentHeldEmptyPt: emptyIn('pt'),
};

export const heldReportOf = (state: HeldSentState): HeldReport => REPORTS[state];

const handedOver = (one: PaidSend): boolean => one.delivered + one.sent > 0;

/** The header's channels: Email once emailed, a paid channel at its first handoff, never while it only waits for credits or for morning. */
export function toldByOf({ emailed, sms, wa }: HeldReport): readonly ChannelKey[] {
  return [
    ...(emailed > 0 ? (['email'] as const) : []),
    ...(handedOver(sms) ? (['sms'] as const) : []),
    ...(handedOver(wa) ? (['wa'] as const) : []),
  ];
}

export function heldTicksOf({ emailed, sms, wa }: HeldReport): Record<ChannelKey, boolean> {
  return { email: emailed > 0, sms: sms.all > 0, wa: wa.all > 0 };
}

export function stillHeldOf(report: HeldReport): HeldAfterSend {
  const sms = waitingOf(report.sms);
  const whatsApp = waitingOf(report.wa);

  return { sms, whatsApp, guests: report.emailed > 0 ? sms + whatsApp : 0 };
}

export function shortcutShown(report: HeldReport): boolean {
  const { sms, whatsApp } = stillHeldOf(report);

  return report.opensQueue && sms + whatsApp > 0;
}

export type HeldStep = 'firstText' | 'firstWhatsApp' | 'quiet' | 'cleared' | 'opening';

const LEFT_WAITING = 18;

function oneWent(one: PaidSend): PaidSend {
  if (one.quiet > 0) return { ...one, quiet: one.quiet - 1, sent: one.sent + 1 };

  return waitingOf(one) === 0 ? one : { ...one, sent: one.sent + 1 };
}

export function heldStepped(report: HeldReport, step: HeldStep): HeldReport {
  switch (step) {
    case 'firstText':
      return { ...report, sms: oneWent(report.sms) };
    case 'firstWhatsApp':
      return { ...report, wa: oneWent(report.wa) };
    case 'quiet': {
      const released = Math.max(waitingOf(report.sms) - LEFT_WAITING, 0);

      return { ...report, sms: { ...report.sms, quiet: report.sms.quiet + released } };
    }
    case 'cleared':
      return { ...report, sms: allWent(report.sms), wa: allWent(report.wa) };
    case 'opening':
      return report.clearing ? emptied(report) : report;
  }
}

const STEP_WORD: Record<Exclude<HeldStep, 'opening'>, string> = {
  firstText: 'The first text goes',
  firstWhatsApp: 'The first WhatsApp message goes',
  quiet: 'Credits arrive in quiet hours',
  cleared: 'Its last hold clears',
};

export function heldStepsOf(report: HeldReport): readonly { step: HeldStep; label: string }[] {
  const { sms, whatsApp } = stillHeldOf(report);
  const steps = [
    ...(sms > 0 && !handedOver(report.sms) ? (['firstText'] as const) : []),
    ...(whatsApp > 0 && !handedOver(report.wa) ? (['firstWhatsApp'] as const) : []),
    ...(sms > LEFT_WAITING ? (['quiet'] as const) : []),
    ...(sms + whatsApp > 0 ? (['cleared'] as const) : []),
  ];

  return steps.map((step) => ({ step, label: STEP_WORD[step] }));
}

const GUESTS = [
  'Adaeze Obi',
  'Bruno Carvalho',
  'Camille Moreau',
  'Dele Akinola',
  'Elena Vidal',
  'Femi Balogun',
  'Grace Mbeki',
  'Hugo Lambert',
  'Ifeoma Nwosu',
  'Jamal Idris',
  'Karin Holm',
  'Leila Haddad',
  'Marcus Reid',
  'Nadia Rahman',
  'Oscar Lindqvist',
  'Paula Rocha',
  'Quentin Dupuis',
  'Rosa Jiménez',
  'Samuel Osei',
  'Teresa Pinto',
  'Uche Anyanwu',
  'Victor Salas',
  'Wanjiru Kamau',
  'Yara Mansour',
  'Zoe Whitfield',
  'Abena Boateng',
  'Benoît Garnier',
  'Clara Nunes',
  'David Appiah',
  'Esther Ajayi',
  'Francisco Leal',
  'Gabriela Cruz',
  'Halima Sani',
  'Isaac Turner',
  'Júlia Martins',
  'Kofi Asante',
  'Lucas Fournier',
  'Miriam Cohen',
  'Nneka Eze',
  'Oliver Hart',
  'Patrícia Gomes',
  'Rachel Adeyemi',
  'Simon Clarke',
  'Tariq Aziz',
  'Ursula Weber',
  'Vera Monteiro',
  'William Tetteh',
  'Yemi Ogunleye',
  'Andrés Molina',
  'Beatriz Alonso',
  'Chloé Renard',
  'Daniela Vargas',
  'Emeka Udo',
  'Fiona Campbell',
  'George Antwi',
  'Helena Duarte',
  'Ibrahim Musa',
  'Joana Freitas',
  'Kate Bennett',
  'Liam Foster',
  'Mónica Herrera',
  'Nina Petrov',
  'Owen Hughes',
  'Philippa Lowe',
];

const LANDMARK = 'Parking at The Ashcombe Rooms';

const OTHERS: readonly Held[] = [
  { key: 'chidi', name: 'Chidi Okeke', initials: 'CO', channel: 'sms', message: LANDMARK },
  { key: 'ana', name: 'Ana Pereira', initials: 'AP', channel: 'wa', message: LANDMARK },
  { key: 'mei', name: 'Mei Tanaka', initials: 'MT', channel: 'sms', message: LANDMARK },
];

type Stage = 'delivered' | 'sent' | 'quiet' | 'held';

function stageOf(one: PaidSend, at: number): Stage {
  if (at < one.delivered) return 'delivered';
  if (at < one.delivered + one.sent) return 'sent';

  return at < one.delivered + one.sent + one.quiet ? 'quiet' : 'held';
}

function noticeOf(
  { sms, wa }: HeldReport,
  at: number,
): { channel: HeldChannel; stage: Stage } | null {
  if (at < sms.all) return { channel: 'sms', stage: stageOf(sms, at) };
  if (at < sms.all + wa.all) return { channel: 'wa', stage: stageOf(wa, at - sms.all) };

  return null;
}

/** The event's one queue, in the order held: the earlier message's, then this one's. */
export function eventQueueOf(report: HeldReport): readonly Held[] {
  return [
    ...(report.others ? OTHERS : []),
    ...GUESTS.slice(0, report.count).flatMap((name, at) => {
      const notice = noticeOf(report, at);

      return notice?.stage === 'held'
        ? [
            {
              key: `sent${at}`,
              name,
              initials: initialsOf(name),
              channel: notice.channel,
              message: SUBJECT,
            },
          ]
        : [];
    }),
  ];
}

function noticeLine(channel: HeldChannel, stage: Stage): ReachLine {
  const word = CHANNEL_WORD[channel];

  switch (stage) {
    case 'delivered':
      return { mark: 'delivered', word: say.where(word, W.delivered), reason: NOW };
    case 'sent':
      return SENDING_LINE[channel];
    case 'quiet':
      return { ...TEXTED_LINE.waiting, word };
    case 'held':
      return { mark: 'sending', held: true, word: say.where(word, W.held) };
  }
}

const GROUPS: readonly Omit<ReachGroup, 'people'>[] = [
  { key: 'inProgress', mark: 'sending', word: W.inProgress },
  { key: 'held', mark: 'sending', word: W.held },
  { key: 'cant', mark: 'none', word: W.cantBeTold },
];

export function heldReachOf(report: HeldReport): {
  groups: readonly ReachGroup[];
  reachedRows: readonly NotReached[];
} {
  const rows = GUESTS.slice(0, report.count).map((name, at) => {
    const notice = noticeOf(report, at);
    const emailed = at < report.emailed;
    const reached = emailed || notice?.stage === 'delivered';
    const group = reached
      ? null
      : notice == null
        ? 'cant'
        : notice.stage === 'held'
          ? 'held'
          : 'inProgress';
    const lines: ReachLine[] = [
      ...(emailed
        ? [
            {
              mark: 'delivered' as const,
              word: say.where(CHANNEL_WORD.email, W.delivered),
              reason: NOW,
            },
          ]
        : report.emailed > 0
          ? [{ mark: 'none' as const, word: W.noEmail }]
          : []),
      notice == null ? { mark: 'none', word: W.noPhone } : noticeLine(notice.channel, notice.stage),
      PAGE_LINE,
    ];

    return {
      group,
      person: {
        key: `guest:held${at}` as const,
        initials: initialsOf(name),
        name,
        lines,
        fixes: reached ? [] : [W.toldInPerson],
      },
    };
  });

  return {
    groups: GROUPS.map((group) => ({
      ...group,
      people: rows.filter((one) => one.group === group.key).map((one) => one.person),
    })),
    reachedRows: rows.filter((one) => one.group == null).map((one) => one.person),
  };
}

export function heldReachedOf(report: HeldReport): number {
  return heldReachOf(report).reachedRows.length;
}

const wordsIn = (language: string) =>
  `The shortcut and the queue’s heading in ${language}; the rest stays in English`;

export const HELD_SENT_BOARDS: Record<HeldSentState, readonly [string, string]> = {
  sentHeldSms: [
    'sent, every text held',
    'To coming · 64 · on their page, with no told by; Reached 0 of 64; 58 SMS messages are waiting for credits., then Waiting for credits',
  ],
  sentHeldEmail: [
    'sent, Email went and both paid channels held',
    'told by Email; one Waiting for credits for both lines',
  ],
  sentHeldPartial: ['sent, some texts went', 'told by SMS; Reached 14 of 64; 38 still wait'],
  sentHeldEmailPartial: [
    'sent, Email went and the first text too',
    'told by Email and SMS; WhatsApp still waits, so it is not named',
  ],
  sentHeldQuiet: [
    'sent, texts released into quiet hours',
    '18 still wait for credits; 40 wait for morning, so still no told by',
  ],
  sentHeldCleared: [
    'sent, its last hold cleared',
    'told by SMS; no waiting line and no shortcut, though another message still waits',
  ],
  sentHeldNoQueue: [
    'sent and held, a member who cannot open the queue',
    'The waiting line alone, and no Waiting for credits in the list',
  ],
  sentHeldQueue: [
    'the queue, opened from a sent message',
    'Two messages in the order held; Back returns to the message, on its shortcut',
  ],
  sentHeldQueueAsk: [
    'the queue, opened from a sent message, Ask an owner',
    'Without billing.manage',
  ],
  sentHeldClearing: [
    'sent and held, the queue clears during opening',
    'Tap Waiting for credits: the heading stays, over No messages are waiting for credits.',
  ],
  sentHeldEmpty: [
    'the queue, cleared during opening',
    'No rows; Back returns to the message, on its heading',
  ],
  sentHeldEs: ['sent and held, in Spanish', wordsIn('Spanish')],
  sentHeldFr: ['sent and held, in French', wordsIn('French')],
  sentHeldPt: ['sent and held, in Portuguese', wordsIn('Portuguese')],
  sentHeldEmptyEs: ['the queue, cleared, in Spanish', HELD_QUEUE_WORDS.es.empty],
  sentHeldEmptyFr: ['the queue, cleared, in French', HELD_QUEUE_WORDS.fr.empty],
  sentHeldEmptyPt: ['the queue, cleared, in Portuguese', HELD_QUEUE_WORDS.pt.empty],
};

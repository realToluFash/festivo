/** The Messages page's Automatic messages card (sc-3974, sc-4329's row): its rules and samples, shared word for word by the web's and the app's demos. */

import { LINK_CHARS, PART_CREDITS, type PartCountry, plain, smsParts } from '../events/MakeLive.ts';

export const AUTO_STATES = [
  'live',
  'bycEmailOnly',
  'bycPaidOn',
  'bycPaidOnEs',
  'bycPaidOnFr',
  'bycPaidOnPt',
  'remindersPaidBothEs',
  'remindersPaidBothFr',
  'remindersPaidBothPt',
  'remindersWhatsAppLoadingEs',
  'remindersWhatsAppUnavailableEs',
  'remindersFollowUpEs',
  'remindersFollowUpViewOnlyEs',
  'alreadyGone',
  'alreadyGonePaid',
  'alreadyGoneRecovery',
  'beforeNobody',
  'draft',
  'publishLate',
  'oneOff',
  'noReplyBy',
  'unavailable',
  'nextNone',
  'nextOne',
  'loading',
  'confirmReminders',
  'confirmRemindersOne',
  'confirmBefore',
  'confirmBeforeOne',
  'viewOnly',
  'remindersSmsOn',
  'remindersSmsNone',
  'remindersWhatsAppOn',
  'remindersPaidBoth',
  'remindersWhatsAppNone',
  'remindersWhatsAppLoading',
  'remindersWhatsAppUnavailable',
  'remindersWhatsAppUnavailableOn',
  'remindersFollowUp',
  'remindersFollowUpViewOnly',
] as const;

export type AutoStateName = (typeof AUTO_STATES)[number];

export const AUTO_STATE_WHAT: Record<AutoStateName, string> = {
  live: 'Live, both switched on',
  bycEmailOnly:
    'Before you come by email only: Also by SMS and WhatsApp off, with what it would add',
  bycPaidOn: 'Before you come also by SMS and WhatsApp: 12 guests, with its credits',
  bycPaidOnEs:
    'The same in Spanish: Por SMS y WhatsApp, Activado, Aproximadamente 56 créditos, the estimate below on a phone',
  bycPaidOnFr:
    'The same in French: Par SMS et WhatsApp, Activé, Environ 56 crédits, WhatsApp kept whole',
  bycPaidOnPt:
    'The same in Portuguese: Por SMS e WhatsApp, Ativado, Cerca de 56 créditos, WhatsApp kept whole',
  alreadyGone:
    'The day’s Before you come has gone: Sent on, and what texting the guests with no email would take',
  alreadyGonePaid:
    'The day’s send has gone by SMS and WhatsApp too: Sent on to 13, nothing left, no figure',
  alreadyGoneRecovery:
    'The day’s Before you come has gone by email; a Try SMS instead text waits for quiet hours: Turn off counts it',
  beforeNobody: 'Nobody coming it can reach: next to nobody, and it turns off at once',
  draft: 'A draft: both off, one line says why, and publishing switches them on',
  publishLate: 'Published 4 days before replies close: the 7-day reminder is skipped',
  oneOff: 'Reminders to answer switched off',
  noReplyBy: 'No reply-by date: Not sure yet guests are asked 14 days before the event',
  unavailable: 'No reply-by or picks-close date, 9 days to go: Reminders to answer is unavailable',
  nextNone: 'Everyone has replied: the next one goes to nobody',
  nextOne: 'One guest still owes a reply',
  loading: 'Loading',
  confirmReminders: 'Turning off Reminders to answer, many waiting',
  confirmRemindersOne: 'Turning off Reminders to answer, one waiting',
  confirmBefore: 'Turning off Before you come, many waiting (9 it can reach by email)',
  confirmBeforeOne: 'Turning off Before you come, one waiting',
  viewOnly: 'Without messages.manage: the switches show On or Off and cannot be pressed',
  remindersSmsOn: 'Reminders to answer also by SMS: its credits beside the switch',
  remindersSmsNone: 'Also by SMS with nothing to count: no figure, the switch still shows',
  remindersWhatsAppOn:
    'Reminders to answer also by WhatsApp: its spend beside the switch (sc-181859)',
  remindersPaidBoth: 'Reminders to answer by SMS and by WhatsApp, each with its own figure',
  remindersPaidBothEs:
    'The same in Spanish: También por SMS, También por WhatsApp, Aproximadamente 256 créditos, and the footer at phone width',
  remindersPaidBothFr:
    'The same in French: Aussi par SMS, Aussi par WhatsApp, Environ 256 crédits, and the longest footer',
  remindersPaidBothPt:
    'The same in Portuguese: Também por SMS, Também por WhatsApp, Cerca de 256 créditos, and the footer',
  remindersWhatsAppLoadingEs:
    'WhatsApp’s figure loading, in Spanish: Calculando el coste… beside También por WhatsApp at phone width',
  remindersWhatsAppUnavailableEs:
    'WhatsApp’s figure not worked out, in Spanish: Estimación de créditos no disponible.',
  remindersFollowUpEs:
    'A saved ask still due, in Spanish: the dated notice, sábado, 5 de diciembre, at phone width',
  remindersFollowUpViewOnlyEs:
    'The same in Spanish, without messages.manage: También por WhatsApp read-only, at phone width',
  remindersWhatsAppNone: 'Also by WhatsApp with nothing to count: the switch, no figure',
  remindersWhatsAppLoading: 'WhatsApp’s figure loading: Also by WhatsApp cannot be turned on yet',
  remindersWhatsAppUnavailable:
    'WhatsApp’s figure not worked out: Also by WhatsApp cannot be turned on',
  remindersWhatsAppUnavailableOn:
    'WhatsApp on, its figure not worked out: it can still be turned off',
  remindersFollowUp:
    'Reminders to answer off, a saved ask still due: Also by WhatsApp stays, to withdraw it',
  remindersFollowUpViewOnly: 'The same, without messages.manage: Also by WhatsApp read-only',
};

export function autoStateOf(raw: string | null | undefined): AutoStateName {
  return AUTO_STATES.find((one) => one === raw) ?? 'live';
}

export type AutoKey = 'reminders' | 'before';

export const AUTO_KEYS: readonly AutoKey[] = ['reminders', 'before'];

/** sc-4329's WhatsApp rates (bm, #8913, from sc-3928 #4131): credits a message, by the phone's country. An SMS part's are MakeLive.ts's PART_CREDITS. */
export const WHATSAPP_CREDITS = { US: 1, GB: 5, FR: 5, ES: 4, PT: 3, BR: 2, NG: 2 } as const;

export type Country = keyof typeof WHATSAPP_CREDITS;

export type Phone = { by: 'sms'; country: PartCountry } | { by: 'whatsApp'; country: Country };

export type Guest = {
  id: number;
  answer: 'none' | 'coming' | 'notComing' | 'notSure';
  namesOwed: boolean;
  mealsOwed: boolean;
  noEmail?: boolean;
  phone?: Phone;
  greeting?: string;
};

export type Plan = {
  today: string;
  pastTen: boolean;
  eventDay: string;
  replyBy: string | null;
  /** Registered by sc-3905 once meal picks have a close date; null until then. */
  picksClose: string | null;
  published: boolean;
  guests: readonly Guest[];
};

export type AutoState = {
  plan: Plan;
  on: Record<AutoKey, boolean>;
  /** Before you come's own SMS and WhatsApp setting, off by default: Make live's checkbox, and the row's second switch (sc-4329, sc-5937). */
  paid: boolean;
  /** Reminders to answer's own SMS setting, off by default: the invitation's checkbox, and the row's second switch (sc-163997). */
  remindersSms: boolean;
  /** Reminders to answer's own WhatsApp setting, off by default and apart from its SMS (sc-181859). */
  remindersWhatsApp: boolean;
  /** WhatsApp's figure while it loads or cannot be worked out: switched off, it cannot be turned on; switched on, it can always be turned off. */
  whatsAppFigure?: 'loading' | 'unavailable';
  /** sc-1363's saved ask still due, which goes on its own date with Reminders to answer off: the WhatsApp switch stays so the host can withdraw it. */
  savedAsk?: { day: string; guest: number };
  loading: boolean;
  confirm: AutoKey | null;
  said: string;
  /** Before you come's recovery texts and WhatsApps still waiting from Who it reached (sc-172092): Turn off counts and cancels them. */
  recovering?: number;
  /** The paid rows and the footer in another locale, for their narrow layout (sc-183125, sc-181859): the rest of the card stays English. */
  lang?: PaidLang;
};

export type PaidLang = 'es' | 'fr' | 'pt';

/** eventMessages.automatic's beforeTexts, remindersTexts, credits and on/off, word for word from the app's catalogues; the WhatsApp switch and the footer in [l10n]'s settled words (#188510). */
const PAID_WORDS: Record<
  PaidLang,
  {
    name: string;
    sms: string;
    whatsApp: string;
    one: string;
    other: string;
    on: string;
    off: string;
    footer: string;
  }
> = {
  es: {
    name: 'Por SMS y WhatsApp',
    sms: 'También por SMS',
    whatsApp: 'También por WhatsApp',
    one: 'Aproximadamente {count} crédito',
    other: 'Aproximadamente {count} créditos',
    on: 'Activado',
    off: 'Desactivado',
    footer:
      'El envío automático depende de cómo se invitó a cada persona. Solo se usa SMS o WhatsApp si esa opción está activada para el mensaje. El correo electrónico puede servir de alternativa. En Todos los mensajes puede ver a quién llegó cada mensaje.',
  },
  fr: {
    name: 'Par SMS et WhatsApp',
    sms: 'Aussi par SMS',
    whatsApp: 'Aussi par WhatsApp',
    one: 'Environ {count} crédit',
    other: 'Environ {count} crédits',
    on: 'Activé',
    off: 'Désactivé',
    footer:
      'L’envoi automatique dépend de la façon dont chaque invité a été convié. Le SMS et WhatsApp ne sont utilisés que si l’option correspondante est activée pour le message. L’e-mail peut prendre le relais. Dans Tous les messages, vous pouvez voir qui a reçu chaque message.',
  },
  pt: {
    name: 'Por SMS e WhatsApp',
    sms: 'Também por SMS',
    whatsApp: 'Também por WhatsApp',
    one: 'Cerca de {count} crédito',
    other: 'Cerca de {count} créditos',
    on: 'Ativado',
    off: 'Desativado',
    footer:
      'O envio automático depende da forma como cada convidado recebeu o convite. Cada mensagem só segue por SMS ou WhatsApp se a opção correspondente estiver ativa. O e-mail pode servir de alternativa. Em Todas as mensagens, pode ver a quem chegou cada mensagem.',
  },
};

export const EVENT = 'Adaeze and Tobi’s wedding';
export const HOSTS = 'Adaeze and Tobi';
export const VENUE = 'The Ashcombe Rooms';
export const STARTS = '16:00';
export const PAGE_LINK = 'https://soirely.com/g/k3Vq9TzX2mLp8RwY4nB7cA';
export const SEND_TIME = '10:00';
export const AT_MOST_PER_EVENT = 4;

export const AW = {
  title: 'Messages',
  allMessages: 'All messages',
  allMessagesLine: 'Every message sent for this event, newest first.',
  heading: 'Automatic messages',
  draft: 'These are off while the event is a draft, and turn on when you publish it.',
  footer:
    'Automatic messages follow how each guest was invited. SMS and WhatsApp are used only when enabled for that message. Email can be used as a fallback. See who each message reached in All messages.',
  reminders: 'Reminders to answer',
  before: 'Before you come',
  remindersWhen:
    'To guests who still owe a reply, meal choices or names, 7 days and 1 day before each closes. Guests who answered Not sure yet are asked once more, 3 days before replies close.',
  remindersWhenNoDate:
    'To guests who still owe a reply, meal choices or names, 7 days and 1 day before each closes. Guests who answered Not sure yet are asked once more, 14 days before the event.',
  beforeWhen:
    'To guests who are coming, the day before the event. Anyone who says they are coming after that gets it too, before the event starts.',
  limit: 'At most one a day and four per event to each guest.',
  time: 'Sent at {time}, the event’s time.',
  unavailable: 'Set a reply-by date to use this.',
  next_one: 'Next on {date}, to 1 guest as things stand.',
  next_other: 'Next on {date}, to {count} guests as things stand.',
  nextNobody: 'Next on {date}, to nobody as things stand.',
  on: 'On',
  off: 'Off',
  loading: 'Loading automatic messages',
  remindersTitle: 'Turn off reminders to answer?',
  remindersBody_one: 'The message waiting to go is cancelled.',
  remindersBody_other: 'The {count} messages waiting to go are cancelled.',
  beforeTitle: 'Turn off Before you come?',
  beforeBody_one: '1 guest who is coming will not get it.',
  beforeBody_other: '{count} guests who are coming will not get it.',
  turnOff: 'Turn off',
  keepOn: 'Keep it on',
  paid: 'Also by SMS and WhatsApp',
  remindersPaid: 'Also by SMS',
  remindersWhatsApp: 'Also by WhatsApp',
  tick: 'Also send Reminders to answer by SMS',
  tickWhatsApp: 'Also send Reminders to answer by WhatsApp',
  tickCost_one: 'Up to about {count} credit if nobody answers.',
  tickCost_other: 'Up to about {count} credits if nobody answers.',
  tickMissed_one: 'Without SMS, {n} guest with no email address will miss these reminders.',
  tickMissed_other: 'Without SMS, {n} guests with no email address will miss these reminders.',
  remindersLine_one:
    'Reminders to answer then go out too. Their texts use up to about {count} credit if nobody answers.',
  remindersLine_other:
    'Reminders to answer then go out too. Their texts use up to about {count} credits if nobody answers.',
  credits_one: 'About {count} credit',
  credits_other: 'About {count} credits',
  gone_one: 'Sent on {date}, to 1 guest.',
  gone_other: 'Sent on {date}, to {count} guests.',
  sms: '{hosts}: {event} is on {date}, {time} at {venue}. Your details and check-in code: {link}',
} as const;

/** Read out as a switch settles; proposed here, as no key says it yet. */
export const SAID_WORDS = {
  isOn: '{name} is on.',
  isOff: '{name} is off.',
  proposed: 'Words proposed for [en]',
} as const;

/** A day's Reminders to answer opened from Messages (sc-3974, #108088), in [l10n]'s settled words (#108224). */
export const SENT_WORDS = {
  what: 'A reminder to each guest of what they still owed that day.',
} as const;

/** A reminder's text as the API words it (`answer_reminder.sms.*`, AnswerReminder::text), as the web's demo has it. */
export const REMINDER_SMS = {
  reply:
    '{hosts}: {greeting}, can you come to {event} on {date}? Please reply by {replyBy} at {link}',
  notSure:
    '{hosts}: {greeting}, you were not sure yet about {event} on {date}. If you know now, please reply by {replyBy} at {link}',
  notSureNoDate:
    '{hosts}: {greeting}, you were not sure yet about {event} on {date}. If you know now, please reply at {link}',
  many: '{hosts}: {greeting}, {event} on {date}: we still need {list}. {link}',
  reply_item: 'your reply',
  names_item: 'the names of the people coming with you',
  meals_item: 'your meal choices',
} as const;

export const THEIR_LINK = '[their own link]';

/** The card's own view-only reason (pm, 29 Nov, #107780), in [en]'s words (#107785). */
export const NO_SWITCH = 'Only someone who can change Messages can turn these on or off.';

/** sc-181859's estimate, missed-guest sentence, figure lines and saved-ask notice in [l10n]'s settled words (#188510, #188609). */
export const WA_WORDS = {
  tickMissed_one:
    'Without WhatsApp, {n} guest with no usable email address will miss these reminders.',
  tickMissed_other:
    'Without WhatsApp, {n} guests with no usable email address will miss these reminders.',
  estimate_one: 'Up to about {count} credit for WhatsApp reminders.',
  estimate_other: 'Up to about {count} credits for WhatsApp reminders.',
  figureLoading: 'Working out the cost…',
  figureUnavailable: 'Credit estimate unavailable.',
  savedAsk_one: 'The reminder requested by {count} guest is still scheduled for {date}.',
  savedAsk_other: 'The reminder requested by {count} guests is still scheduled for {date}.',
} as const;

export type WaLang = 'es' | 'fr' | 'pt';

type WaPlural = { one: string; other: string; many: string };

/** The same lines in es, fr and pt from [l10n]'s tables (#188510, #188609): each family picks its form from the raw count, many included. */
export const WA_LOCAL: Record<
  WaLang,
  {
    tick: string;
    estimate: WaPlural;
    tickMissed: WaPlural;
    figureLoading: string;
    figureUnavailable: string;
    savedAsk: WaPlural;
  }
> = {
  es: {
    tick: 'Enviar también recordatorios de respuesta por WhatsApp',
    estimate: {
      one: 'Hasta aproximadamente {count} crédito para los recordatorios por WhatsApp.',
      other: 'Hasta aproximadamente {count} créditos para los recordatorios por WhatsApp.',
      many: 'Hasta aproximadamente {count} de créditos para los recordatorios por WhatsApp.',
    },
    tickMissed: {
      one: 'Sin WhatsApp, {n} invitado sin una dirección de correo válida para el envío se quedará sin estos recordatorios.',
      other:
        'Sin WhatsApp, {n} invitados sin una dirección de correo válida para el envío se quedarán sin estos recordatorios.',
      many: 'Sin WhatsApp, {n} de invitados sin una dirección de correo válida para el envío se quedarán sin estos recordatorios.',
    },
    figureLoading: 'Calculando el coste…',
    figureUnavailable: 'Estimación de créditos no disponible.',
    savedAsk: {
      one: 'El recordatorio que pidió {count} invitado sigue previsto para el {date}.',
      other: 'El recordatorio que pidieron {count} invitados sigue previsto para el {date}.',
      many: 'El recordatorio que pidieron {count} de invitados sigue previsto para el {date}.',
    },
  },
  fr: {
    tick: 'Envoyer aussi les rappels de réponse par WhatsApp',
    estimate: {
      one: 'Jusqu’à environ {count} crédit pour les rappels par WhatsApp.',
      other: 'Jusqu’à environ {count} crédits pour les rappels par WhatsApp.',
      many: 'Jusqu’à environ {count} de crédits pour les rappels par WhatsApp.',
    },
    tickMissed: {
      one: 'Sans WhatsApp, {n} invité sans adresse e-mail utilisable ne recevra pas ces rappels.',
      other:
        'Sans WhatsApp, {n} invités sans adresse e-mail utilisable ne recevront pas ces rappels.',
      many: 'Sans WhatsApp, {n} d’invités sans adresse e-mail utilisable ne recevront pas ces rappels.',
    },
    figureLoading: 'Calcul du coût…',
    figureUnavailable: 'Estimation des crédits indisponible.',
    savedAsk: {
      one: 'Le rappel demandé par {count} invité reste prévu le {date}.',
      other: 'Le rappel demandé par {count} invités reste prévu le {date}.',
      many: 'Le rappel demandé par {count} d’invités reste prévu le {date}.',
    },
  },
  pt: {
    tick: 'Enviar também lembretes de resposta por WhatsApp',
    estimate: {
      one: 'Até cerca de {count} crédito para os lembretes por WhatsApp.',
      other: 'Até cerca de {count} créditos para os lembretes por WhatsApp.',
      many: 'Até cerca de {count} de créditos para os lembretes por WhatsApp.',
    },
    tickMissed: {
      one: 'Sem WhatsApp, {n} convidado sem um endereço de e-mail utilizável ficará sem estes lembretes.',
      other:
        'Sem WhatsApp, {n} convidados sem um endereço de e-mail utilizável ficarão sem estes lembretes.',
      many: 'Sem WhatsApp, {n} de convidados sem um endereço de e-mail utilizável ficarão sem estes lembretes.',
    },
    figureLoading: 'A calcular o custo…',
    figureUnavailable: 'Estimativa de créditos indisponível.',
    savedAsk: {
      one: 'O lembrete pedido por {count} convidado continua marcado para {date}.',
      other: 'O lembrete pedido por {count} convidados continua marcado para {date}.',
      many: 'O lembrete pedido por {count} de convidados continua marcado para {date}.',
    },
  },
};

const WA_LOCALE: Record<WaLang, string> = { es: 'es-ES', fr: 'fr-FR', pt: 'pt-PT' };

/** One family's line: the form from the raw count, the count formatted in the locale. */
function waPlural(
  lang: WaLang | undefined,
  en: { one: string; other: string },
  local: (words: (typeof WA_LOCAL)[WaLang]) => WaPlural,
  slot: 'count' | 'n',
  count: number,
  extra: Record<string, string> = {},
): string {
  if (lang == null)
    return fill(count === 1 ? en.one : en.other, {
      [slot]: count.toLocaleString('en-US'),
      ...extra,
    });
  const locale = WA_LOCALE[lang];
  const form = new Intl.PluralRules(locale).select(count);
  const family = local(WA_LOCAL[lang]);

  return fill(form === 'one' ? family.one : form === 'many' ? family.many : family.other, {
    [slot]: new Intl.NumberFormat(locale).format(count),
    ...extra,
  });
}

/** A saved ask's date, its weekday in the locale, in the event's own days, with no article or preposition before it; English reads en-GB, Saturday 5 Dec (l10n #188804). */
export function savedAskDay(day: string, lang?: WaLang): string {
  return new Intl.DateTimeFormat(lang == null ? 'en-GB' : WA_LOCALE[lang], {
    weekday: 'long',
    month: lang == null ? 'short' : 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** The notice under Reminders to answer while it is off and a saved ask is still due, for the guests due that date. */
export function savedAskWords(count: number, day: string, lang?: WaLang): string | null {
  if (count <= 0) return null;

  return waPlural(
    lang,
    { one: WA_WORDS.savedAsk_one, other: WA_WORDS.savedAsk_other },
    (w) => w.savedAsk,
    'count',
    count,
    {
      date: savedAskDay(day, lang),
    },
  );
}

export function waEstimateWords(count: number, lang?: WaLang): string {
  return waPlural(
    lang,
    { one: WA_WORDS.estimate_one, other: WA_WORDS.estimate_other },
    (w) => w.estimate,
    'count',
    count,
  );
}

export function waMissedWords(count: number, lang?: WaLang): string {
  return waPlural(
    lang,
    { one: WA_WORDS.tickMissed_one, other: WA_WORDS.tickMissed_other },
    (w) => w.tickMissed,
    'n',
    count,
  );
}

export function waFigureWords(figure: 'loading' | 'unavailable', lang?: WaLang): string {
  const words = lang == null ? WA_WORDS : WA_LOCAL[lang];

  return figure === 'loading' ? words.figureLoading : words.figureUnavailable;
}

export const CLOCK = ['M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20z', 'M12 7v5l3 2'];

const fill = (words: string, values: Record<string, string | number>): string =>
  words.replace(/\{(\w+)\}/gu, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );

const DAY_MS = 86_400_000;

export function shifted(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
}

/** An automatic message's day, as the host reads it: en-GB, Friday 18 Dec (l10n #188835). */
const DAY_WORDS = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export function dayWords(day: string): string {
  return DAY_WORDS.format(new Date(`${day}T00:00:00Z`));
}

export type Due = 'reply' | 'notSure' | 'names' | 'meals';

type Planned = { day: string; due: Due; key: AutoKey };

const ahead = (plan: Plan, day: string): boolean =>
  day > plan.today || (day === plan.today && !plan.pastTen);

/** The dates each message is planned for, from the event's own dates. A date already passed when it is scheduled is not planned at all (pm, 28 Nov). */
export function planned(plan: Plan): Planned[] {
  const out: Planned[] = [];
  const add = (key: AutoKey, due: Due, day: string): void => {
    if (ahead(plan, day)) out.push({ day, due, key });
  };

  if (plan.replyBy != null) {
    for (const by of [7, 1]) {
      add('reminders', 'reply', shifted(plan.replyBy, -by));
      add('reminders', 'names', shifted(plan.replyBy, -by));
    }
    add('reminders', 'notSure', shifted(plan.replyBy, -3));
  } else {
    add('reminders', 'notSure', shifted(plan.eventDay, -14));
  }
  if (plan.picksClose != null) {
    for (const by of [7, 1]) add('reminders', 'meals', shifted(plan.picksClose, -by));
  }
  add('before', 'reply', shifted(plan.eventDay, -1));

  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** Who Before you come can reach: an email on file it may use, or with its SMS and WhatsApp on, a mobile number too. A guest it cannot reach is never counted. */
export function reaches(guest: Guest, paid: boolean): boolean {
  return guest.noEmail !== true || (paid && guest.phone != null);
}

function owes(guest: Guest, due: Due, key: AutoKey, paid: boolean): boolean {
  if (key === 'before') return guest.answer === 'coming' && reaches(guest, paid);

  switch (due) {
    case 'reply':
      return guest.answer === 'none';
    case 'notSure':
      return guest.answer === 'notSure';
    case 'names':
      return guest.answer === 'coming' && guest.namesOwed;
    case 'meals':
      return guest.answer === 'coming' && guest.mealsOwed;
  }
}

export type Send = { day: string; guest: number; owed: Due[] };

const ORDER: readonly Due[] = ['reply', 'notSure', 'names', 'meals'];

/** Every send waiting for one message, its audience resolved against the guest list as it stands, collapsed, and capped at four per guest per event. */
export function waiting(plan: Plan, key: AutoKey, paid = false): Send[] {
  const byDay = new Map<string, Map<number, Set<Due>>>();

  for (const one of planned(plan).filter((p) => p.key === key)) {
    const day = byDay.get(one.day) ?? new Map<number, Set<Due>>();
    for (const guest of plan.guests) {
      if (!owes(guest, one.due, key, paid)) continue;
      const owed = day.get(guest.id) ?? new Set<Due>();
      owed.add(one.due);
      day.set(guest.id, owed);
    }
    byDay.set(one.day, day);
  }

  const sends: Send[] = [];
  const counted = new Map<number, number>();

  for (const [day, guests] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    for (const [guest, owed] of guests) {
      const sent = counted.get(guest) ?? 0;
      if (key === 'reminders' && sent >= AT_MOST_PER_EVENT) continue;
      counted.set(guest, sent + 1);
      sends.push({ day, guest, owed: ORDER.filter((due) => owed.has(due)) });
    }
  }

  return sends;
}

export function nextOf(
  plan: Plan,
  key: AutoKey,
  paid = false,
): { day: string; count: number } | null {
  const first = planned(plan).find((p) => p.key === key);
  if (first == null) return null;

  return {
    day: first.day,
    count: waiting(plan, key, paid).filter((s) => s.day === first.day).length,
  };
}

export function nextLine(plan: Plan, key: AutoKey, paid = false): string | null {
  const next = nextOf(plan, key, paid);
  if (next == null) return null;
  const date = dayWords(next.day);
  if (next.count === 0) return fill(AW.nextNobody, { date });

  return fill(next.count === 1 ? AW.next_one : AW.next_other, { date, count: next.count });
}

/** From the event's dates alone, never from guests' answers (pm, 28 Nov): only with no reply-by date, no picks close, and the Not sure yet ask's date passed. */
export function unavailable(plan: Plan, key: AutoKey): boolean {
  return (
    key === 'reminders' &&
    plan.replyBy == null &&
    plan.picksClose == null &&
    !ahead(plan, shifted(plan.eventDay, -14))
  );
}

export function goneLine(plan: Plan, paid: boolean): string | null {
  const day = shifted(plan.eventDay, -1);
  if (ahead(plan, day) || plan.today > plan.eventDay) return null;
  const count = plan.guests.filter((g) => g.answer === 'coming' && reaches(g, paid)).length;
  const date = dayWords(day);

  return count === 1 ? fill(AW.gone_one, { date }) : fill(AW.gone_other, { date, count });
}

/** The SMS a guest gets, as rendered: the date always stated, never "tomorrow" (sc-4329, Decided, 21 Oct), with no weekday (epic 36, Decided, 30 Nov). */
export function beforeSms(plan: Plan): string {
  const date = smsDateOf(new Date(`${plan.eventDay}T00:00:00Z`));

  return fill(AW.sms, {
    hosts: plain(HOSTS),
    event: plain(EVENT),
    date,
    time: STARTS,
    venue: plain(VENUE),
    link: PAGE_LINK,
  });
}

/** sc-5937's projected spend for Before you come's SMS and WhatsApp over its sends still to go: each SMS's own parts at its country's rate, each WhatsApp message at its country's. */
export function paidCredits(plan: Plan, paid = false): number {
  const gone = nextOf(plan, 'before') == null;
  if (gone && (paid || goneLine(plan, paid) == null)) return 0;
  const parts = smsParts(beforeSms(plan));

  return plan.guests
    .filter((g) => g.answer === 'coming' && g.phone != null && (!gone || g.noEmail === true))
    .reduce((sum, g) => {
      const phone = g.phone;
      if (phone == null) return sum;
      if (phone.by === 'whatsApp') return sum + WHATSAPP_CREDITS[phone.country];

      return sum + parts * PART_CREDITS[phone.country];
    }, 0);
}

export type ReminderAbout = { hosts: string; event: string; date: string; replyBy: string | null };

/** One guest's reminder for what they owe that day, as AnswerReminder::text words it: one ask on its own, several in one list. */
export function reminderSms(owed: readonly Due[], greeting: string, about: ReminderAbout): string {
  const values = { ...about, greeting, link: THEIR_LINK, replyBy: about.replyBy ?? '' };
  if (owed.length === 1 && owed[0] === 'reply' && about.replyBy != null)
    return fill(REMINDER_SMS.reply, values);
  if (owed.length === 1 && owed[0] === 'notSure')
    return fill(about.replyBy == null ? REMINDER_SMS.notSureNoDate : REMINDER_SMS.notSure, values);
  const items = [...new Set(owed.map((due) => (due === 'notSure' ? 'reply' : due)))].map(
    (due) => REMINDER_SMS[`${due}_item`],
  );
  const list =
    items.length < 2
      ? items.join('')
      : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;

  return fill(REMINDER_SMS.many, { ...values, list });
}

export function reminderParts(words: string): number {
  return smsParts(plain(words).replace(THEIR_LINK, 'x'.repeat(LINK_CHARS)));
}

/** One reminder to one guest: an SMS's own parts at its number's country's rate. A guest invited by WhatsApp is reminded by email, so costs nothing (sc-5937, #165564). */
export function reminderCredits(guest: Guest, owed: readonly Due[], about: ReminderAbout): number {
  if (guest.phone == null || guest.phone.by === 'whatsApp') return 0;

  return (
    reminderParts(reminderSms(owed, guest.greeting ?? '', about)) *
    PART_CREDITS[guest.phone.country]
  );
}

/** sc-5937's Reminders to answer figure: every send still to go, to every guest who owes something now, as if they still owe it then, within sc-3974's caps. A day Before you come texts a coming guest is counted under Before you come while its SMS and WhatsApp are on, as that guest gets one text. */
export function remindersCredits(plan: Plan, about: ReminderAbout, paid = false): number {
  const byId = new Map(plan.guests.map((one) => [one.id, one]));
  const bycDay = shifted(plan.eventDay, -1);

  return waiting(plan, 'reminders').reduce((sum, send) => {
    const guest = byId.get(send.guest);
    if (guest == null) return sum;
    if (paid && send.day === bycDay && guest.answer === 'coming' && guest.phone != null) return sum;

    return sum + reminderCredits(guest, send.owed, about);
  }, 0);
}

export function reminderWhatsAppCredits(guest: Guest): number {
  return guest.phone?.by === 'whatsApp' ? WHATSAPP_CREDITS[guest.phone.country] : 0;
}

/** sc-181859's figure: one Utility message a guest a day after sc-3974's caps, with sc-1363's saved ask on its own date even while Reminders to answer is off. A day Before you come sends a coming guest a paid message is counted under Before you come. */
export function remindersWhatsAppCredits(
  plan: Plan,
  paid = false,
  on = true,
  savedAsk: AutoState['savedAsk'] = undefined,
): number {
  const byId = new Map(plan.guests.map((one) => [one.id, one]));
  const bycDay = shifted(plan.eventDay, -1);
  const sends: { day: string; guest: number }[] = on ? waiting(plan, 'reminders') : [];
  if (savedAsk != null && !sends.some((s) => s.day === savedAsk.day && s.guest === savedAsk.guest))
    sends.push(savedAsk);

  return sends.reduce((sum, send) => {
    const guest = byId.get(send.guest);
    if (guest == null) return sum;
    if (paid && send.day === bycDay && guest.answer === 'coming' && guest.phone != null) return sum;

    return sum + reminderWhatsAppCredits(guest);
  }, 0);
}

export function invitedPlan(
  clock: Date,
  eventDay: string,
  replyBy: string | null,
  guests: readonly Guest[],
): Plan {
  return {
    today: clock.toISOString().slice(0, 10),
    pastTen: clock.getUTCHours() >= 10,
    eventDay,
    replyBy,
    picksClose: null,
    published: true,
    guests,
  };
}

export function invitedGuest(
  at: number,
  greeting: string,
  country: string | undefined,
  by: Phone['by'],
): Guest[] {
  const phone = ratedPhone(country, by);
  if (phone == null) return [];

  return [{ id: at + 1, answer: 'none', namesOwed: false, mealsOwed: false, greeting, phone }];
}

function ratedPhone(country: string | undefined, by: Phone['by']): Phone | null {
  if (by === 'whatsApp')
    return country != null && country in WHATSAPP_CREDITS
      ? { by, country: country as Country }
      : null;

  return country != null && country in PART_CREDITS
    ? { by, country: country as PartCountry }
    : null;
}

/** The line under Make live's and an invitation's credit lines (sc-5937): left out at 0, with Reminders to answer off, and while its SMS setting is off (sc-163997). */
export function remindersLine(count: number, on = true, sms = true): string | null {
  if (!on || !sms || count <= 0) return null;

  return fill(count === 1 ? AW.remindersLine_one : AW.remindersLine_other, { count });
}

export type RemindersTick = { label: string; cost: string; missed: string | null };

/** sc-163997's checkbox in that line's place while the setting is off: {count} what ticking it adds, {missed} the SMS guests with no email address, left out at 0. */
export function remindersTick(
  count: number,
  missed: number,
  on: boolean,
  sms: boolean,
): RemindersTick | null {
  if (!on || sms || count <= 0) return null;

  return {
    label: AW.tick,
    cost: fill(count === 1 ? AW.tickCost_one : AW.tickCost_other, { count }),
    missed:
      missed <= 0
        ? null
        : fill(missed === 1 ? AW.tickMissed_one : AW.tickMissed_other, { n: missed }),
  };
}

/** sc-181859's own checkbox or line for WhatsApp, shown by its own conditions beside SMS's: neither at 0, with Reminders to answer off, or without messages.manage. */
export function whatsAppCheck(
  count: number,
  missed: number,
  remindersOn: boolean,
  whatsAppOn: boolean,
  manage = true,
  lang?: WaLang,
): { line: string | null; tick: RemindersTick | null } {
  if (!remindersOn || !manage || count <= 0) return { line: null, tick: null };
  const estimate = waEstimateWords(count, lang);
  if (whatsAppOn) return { line: estimate, tick: null };

  return {
    line: null,
    tick: {
      label: lang == null ? AW.tickWhatsApp : WA_LOCAL[lang].tick,
      cost: estimate,
      missed: missed <= 0 ? null : waMissedWords(missed, lang),
    },
  };
}

export function smsDateOf(at: Date, timeZone = 'UTC'): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(at);
}

export function cardAbout(plan: Plan): ReminderAbout {
  const day = (iso: string) => smsDateOf(new Date(`${iso}T12:00:00Z`));

  return {
    hosts: plain(HOSTS),
    event: plain(EVENT),
    date: day(plan.eventDay),
    replyBy: plan.replyBy == null ? null : day(plan.replyBy),
  };
}

export function creditsWords(count: number): string {
  return count === 1 ? fill(AW.credits_one, { count }) : fill(AW.credits_other, { count });
}

export type PaidView = {
  name: string;
  on: boolean;
  live: boolean;
  credits: string | null;
  words: { on: string; off: string };
  note?: string;
};

export type RowView = {
  key: AutoKey;
  name: string;
  when: string;
  limit: string | null;
  time: string;
  live: boolean;
  shownOn: boolean;
  next: string | null;
  gone: string | null;
  unavailable: string | null;
  paid: PaidView | null;
  /** Reminders to answer's third switch (sc-181859): shown while the row is on, while a saved ask is still due, or while it is on. */
  whatsApp: PaidView | null;
  savedAsk: string | null;
};

export function rowOf(s: AutoState, key: AutoKey): RowView {
  const { plan } = s;
  const gone = unavailable(plan, key);
  const shownOn = plan.published && !gone && s.on[key];

  return {
    key,
    name: key === 'reminders' ? AW.reminders : AW.before,
    when:
      key === 'before'
        ? AW.beforeWhen
        : plan.replyBy == null
          ? AW.remindersWhenNoDate
          : AW.remindersWhen,
    limit: key === 'reminders' ? AW.limit : null,
    time: fill(AW.time, { time: SEND_TIME }),
    live: plan.published && !gone,
    shownOn,
    next: shownOn ? nextLine(plan, key, key === 'before' && s.paid) : null,
    gone: shownOn && key === 'before' ? goneLine(plan, s.paid) : null,
    unavailable: gone ? AW.unavailable : null,
    paid: !shownOn ? null : key === 'before' ? paidOf(s) : remindersPaidOf(s),
    whatsApp:
      key === 'reminders' &&
      plan.published &&
      !gone &&
      (shownOn || s.savedAsk != null || s.remindersWhatsApp)
        ? whatsAppOf(s, shownOn)
        : null,
    savedAsk:
      key === 'reminders' && plan.published && !shownOn && s.savedAsk != null
        ? savedAskWords(1, s.savedAsk.day, s.lang)
        : null,
  };
}

function whatsAppOf(s: AutoState, on: boolean): PaidView {
  const credits = remindersWhatsAppCredits(s.plan, s.on.before && s.paid, on, s.savedAsk);
  const figure = s.whatsAppFigure;
  const words = s.lang == null ? null : PAID_WORDS[s.lang];

  return {
    name: words?.whatsApp ?? AW.remindersWhatsApp,
    on: s.remindersWhatsApp,
    live: s.remindersWhatsApp || figure == null,
    credits: figure == null && credits > 0 ? localCredits(credits, words) : null,
    words: words ?? { on: AW.on, off: AW.off },
    ...(figure == null ? {} : { note: waFigureWords(figure, s.lang) }),
  };
}

/** Switched on, the row's figure; off, what switching it on would add, which is the same count (sc-163997). */
function remindersPaidOf(s: AutoState): PaidView {
  const credits = remindersCredits(s.plan, cardAbout(s.plan), s.on.before && s.paid);
  const words = s.lang == null ? null : PAID_WORDS[s.lang];

  return {
    name: words?.sms ?? AW.remindersPaid,
    on: s.remindersSms,
    live: s.plan.published,
    credits: credits > 0 ? localCredits(credits, words) : null,
    words: words ?? { on: AW.on, off: AW.off },
  };
}

function localCredits(count: number, words: { one: string; other: string } | null): string {
  return words == null
    ? creditsWords(count)
    : fill(count === 1 ? words.one : words.other, { count });
}

/** The card's closing line, in the state's locale where it has one. */
export function footerOf(s: AutoState): string {
  return s.lang == null ? AW.footer : PAID_WORDS[s.lang].footer;
}

/** Switched off, the difference switching it on makes: its texts, less the eve reminders a working Reminders to answer would then stop counting. */
function paidOf(s: AutoState): PaidView {
  const about = cardAbout(s.plan);
  const both = !s.paid && s.on.reminders && !unavailable(s.plan, 'reminders');
  const overlap =
    (both && s.remindersSms
      ? remindersCredits(s.plan, about, false) - remindersCredits(s.plan, about, true)
      : 0) +
    (both && s.remindersWhatsApp
      ? remindersWhatsAppCredits(s.plan, false) - remindersWhatsAppCredits(s.plan, true)
      : 0);
  const credits = paidCredits(s.plan, s.paid) - overlap;
  const words = s.lang == null ? null : PAID_WORDS[s.lang];
  const figure = localCredits(credits, words);

  return {
    name: words?.name ?? AW.paid,
    on: s.paid,
    live: s.plan.published,
    credits: credits > 0 ? figure : null,
    words: words ?? { on: AW.on, off: AW.off },
  };
}

export function pressPaid(s: AutoState): AutoState {
  if (rowOf(s, 'before').paid?.live !== true) return s;
  const paid = !s.paid;

  return {
    ...s,
    paid,
    said: fill(paid ? SAID_WORDS.isOn : SAID_WORDS.isOff, { name: AW.paid }),
  };
}

export function pressRemindersSms(s: AutoState): AutoState {
  if (rowOf(s, 'reminders').paid?.live !== true) return s;
  const remindersSms = !s.remindersSms;

  return {
    ...s,
    remindersSms,
    said: fill(remindersSms ? SAID_WORDS.isOn : SAID_WORDS.isOff, { name: AW.remindersPaid }),
  };
}

export function pressWhatsApp(s: AutoState): AutoState {
  if (rowOf(s, 'reminders').whatsApp?.live !== true) return s;
  const remindersWhatsApp = !s.remindersWhatsApp;

  return {
    ...s,
    remindersWhatsApp,
    said: fill(remindersWhatsApp ? SAID_WORDS.isOn : SAID_WORDS.isOff, {
      name: AW.remindersWhatsApp,
    }),
  };
}

export const draftLine = (s: AutoState): string | null => (s.plan.published ? null : AW.draft);

/** The Messages list's Automatic messages row (#107681): the two switches in the card's own words, or the card's draft line. */
export function entryLine(s: AutoState): string {
  const draft = draftLine(s);
  if (draft != null) return draft;

  return AUTO_KEYS.map((key) => {
    const row = rowOf(s, key);
    return `${row.name} · ${row.shownOn ? AW.on : AW.off}`;
  }).join(' · ');
}

/** The pane and the row stand for the same draft as Messages' own draft state. */
export const AUTO_DRAFTS: readonly AutoStateName[] = ['draft', 'publishLate'];

export const AUTO_VIEW_ONLY: readonly AutoStateName[] = [
  'viewOnly',
  'remindersFollowUpViewOnly',
  'remindersFollowUpViewOnlyEs',
];

export function press(s: AutoState, key: AutoKey): AutoState {
  if (!rowOf(s, key).live) return s;
  if (s.on[key]) return waitingCount(s, key) > 0 ? { ...s, confirm: key } : turned(s, key, false);

  return turned(s, key, true);
}

const waitingCount = (s: AutoState, key: AutoKey): number =>
  waiting(s.plan, key, key === 'before' && s.paid).length +
  (key === 'before' ? (s.recovering ?? 0) : 0);

function turned(s: AutoState, key: AutoKey, on: boolean): AutoState {
  const name = key === 'reminders' ? AW.reminders : AW.before;

  return {
    ...s,
    ...(key === 'before' && !on && s.recovering != null ? { recovering: 0 } : {}),
    on: { ...s.on, [key]: on },
    confirm: null,
    said: fill(on ? SAID_WORDS.isOn : SAID_WORDS.isOff, { name }),
  };
}

export const confirmOff = (s: AutoState): AutoState =>
  s.confirm == null ? s : turned(s, s.confirm, false);

export const keepOn = (s: AutoState): AutoState => ({ ...s, confirm: null });

export function confirmWords(s: AutoState): { title: string; body: string } | null {
  if (s.confirm == null) return null;
  const count = waitingCount(s, s.confirm);

  if (s.confirm === 'reminders')
    return {
      title: AW.remindersTitle,
      body: count === 1 ? AW.remindersBody_one : fill(AW.remindersBody_other, { count }),
    };

  return {
    title: AW.beforeTitle,
    body: count === 1 ? AW.beforeBody_one : fill(AW.beforeBody_other, { count }),
  };
}

/** Publishing the event: both switches turn on, and only dates still ahead are planned. Demo only; the event's own Make live publishes it. */
export function publish(s: AutoState): AutoState {
  return {
    ...s,
    plan: { ...s.plan, published: true },
    on: { reminders: true, before: true },
    said: `${AW.reminders} and ${AW.before} are on.`,
  };
}

function guests(spec: readonly [Guest['answer'], number, Partial<Guest>?][]): Guest[] {
  const out: Guest[] = [];
  for (const [answer, count, extra] of spec) {
    for (let i = 0; i < count; i += 1)
      out.push({ id: out.length + 1, answer, namesOwed: false, mealsOwed: false, ...extra });
  }

  return out;
}

/** The 12 coming, as Who it reached names them: the first 9 have an email on file, Kwame Mensah and Lucía Ortega a phone too, and Joaquín Ruiz, Chidi Okeke and Mei Lin Chen only a phone. */
const COMING: readonly [Guest['answer'], number, Partial<Guest>?][] = [
  ['coming', 2, { namesOwed: true }],
  ['coming', 5],
  ['coming', 1, { phone: { country: 'GB', by: 'sms' } }],
  ['coming', 1, { phone: { country: 'ES', by: 'whatsApp' } }],
  ['coming', 1, { noEmail: true, phone: { country: 'ES', by: 'sms' } }],
  ['coming', 1, { noEmail: true, phone: { country: 'NG', by: 'whatsApp' } }],
  ['coming', 1, { noEmail: true, phone: { country: 'US', by: 'sms' } }],
];

/** Of those still to answer, Kemi, Oliver and Ana were invited by text or WhatsApp too, and so is Femi, Not sure yet: Reminders to answer's figure counts them. */
const TEXTED: readonly [Guest['answer'], number, Partial<Guest>?][] = [
  ['none', 1, { greeting: 'Kemi', phone: { country: 'NG', by: 'sms' } }],
  ['none', 1, { greeting: 'Oliver', phone: { country: 'GB', by: 'whatsApp' } }],
  ['none', 1, { greeting: 'Ana', phone: { country: 'US', by: 'sms' } }],
  ['none', 58],
  ['notSure', 1, { greeting: 'Femi', phone: { country: 'NG', by: 'whatsApp' } }],
  ['notSure', 2],
];

const FEMI = TEXTED.slice(0, 4).reduce((sum, [, count]) => sum + count, 0) + 1;

/** 80 invited: 61 still to reply, 3 Not sure yet, 4 not coming, 12 coming, 2 of whom still owe their party's names. */
const GUESTS = guests([...TEXTED, ['notComing', 4], ...COMING]);

const PLAN: Plan = {
  today: '2026-11-28',
  pastTen: true,
  eventDay: '2026-12-19',
  replyBy: '2026-12-11',
  picksClose: null,
  published: true,
  guests: GUESTS,
};

export function seed(name: AutoStateName): AutoState {
  const base: AutoState = {
    plan: PLAN,
    on: { reminders: true, before: true },
    paid: false,
    remindersSms: false,
    remindersWhatsApp: false,
    loading: false,
    confirm: null,
    said: '',
  };

  switch (name) {
    case 'draft':
      return {
        ...base,
        plan: { ...PLAN, published: false },
        on: { reminders: false, before: false },
      };
    case 'publishLate':
      return {
        ...base,
        plan: { ...PLAN, today: '2026-12-07', published: false },
        on: { reminders: false, before: false },
      };
    case 'oneOff':
      return { ...base, on: { reminders: false, before: true } };
    case 'noReplyBy':
      return { ...base, plan: { ...PLAN, replyBy: null } };
    case 'unavailable':
      return { ...base, plan: { ...PLAN, replyBy: null, today: '2026-12-10' } };
    case 'nextNone':
      return {
        ...base,
        plan: {
          ...PLAN,
          guests: guests([
            ['coming', 70],
            ['notComing', 10],
          ]),
        },
      };
    case 'nextOne':
      return {
        ...base,
        plan: {
          ...PLAN,
          guests: guests([
            ['none', 1],
            ['coming', 69],
            ['notComing', 10],
          ]),
        },
      };
    case 'bycPaidOn':
      return { ...base, paid: true };
    case 'bycPaidOnEs':
      return { ...base, paid: true, lang: 'es' };
    case 'bycPaidOnFr':
      return { ...base, paid: true, lang: 'fr' };
    case 'bycPaidOnPt':
      return { ...base, paid: true, lang: 'pt' };
    case 'alreadyGone':
      return {
        ...base,
        plan: {
          ...PLAN,
          today: '2026-12-18',
          guests: guests([
            ['none', 60],
            ['notSure', 3],
            ['notComing', 4],
            ['coming', 1],
            ...COMING,
          ]),
        },
      };
    case 'alreadyGonePaid':
      return { ...seed('alreadyGone'), paid: true };
    case 'alreadyGoneRecovery':
      return { ...seed('alreadyGone'), recovering: 1 };
    case 'beforeNobody':
      return {
        ...base,
        plan: {
          ...PLAN,
          guests: guests([
            ['none', 68],
            ['notComing', 9],
            ['coming', 3, { noEmail: true, phone: { country: 'US', by: 'sms' } }],
          ]),
        },
      };
    case 'loading':
      return { ...base, loading: true };
    case 'confirmReminders':
      return { ...base, confirm: 'reminders' };
    case 'confirmRemindersOne': {
      const one = seed('nextOne');
      return press({ ...one, plan: { ...one.plan, today: '2026-12-09' } }, 'reminders');
    }
    case 'confirmBefore':
      return { ...base, confirm: 'before' };
    case 'confirmBeforeOne':
      return press(
        {
          ...base,
          plan: {
            ...PLAN,
            guests: guests([
              ['coming', 1],
              ['notComing', 79],
            ]),
          },
        },
        'before',
      );
    case 'remindersSmsOn':
      return { ...base, remindersSms: true };
    case 'remindersSmsNone':
      return { ...seed('nextNone'), remindersSms: true };
    case 'remindersWhatsAppOn':
      return { ...base, remindersWhatsApp: true };
    case 'remindersPaidBoth':
      return { ...base, remindersSms: true, remindersWhatsApp: true };
    case 'remindersPaidBothEs':
      return { ...seed('remindersPaidBoth'), lang: 'es' };
    case 'remindersPaidBothFr':
      return { ...seed('remindersPaidBoth'), lang: 'fr' };
    case 'remindersPaidBothPt':
      return { ...seed('remindersPaidBoth'), lang: 'pt' };
    case 'remindersWhatsAppLoadingEs':
      return { ...seed('remindersWhatsAppLoading'), lang: 'es' };
    case 'remindersWhatsAppUnavailableEs':
      return { ...seed('remindersWhatsAppUnavailable'), lang: 'es' };
    case 'remindersFollowUpEs':
      return { ...seed('remindersFollowUp'), lang: 'es' };
    case 'remindersFollowUpViewOnlyEs':
      return { ...seed('remindersFollowUpViewOnly'), lang: 'es' };
    case 'remindersWhatsAppNone':
      return seed('nextNone');
    case 'remindersWhatsAppLoading':
      return { ...base, whatsAppFigure: 'loading' };
    case 'remindersWhatsAppUnavailable':
      return { ...base, whatsAppFigure: 'unavailable' };
    case 'remindersWhatsAppUnavailableOn':
      return { ...base, remindersWhatsApp: true, whatsAppFigure: 'unavailable' };
    case 'remindersFollowUp':
    case 'remindersFollowUpViewOnly':
      return {
        ...base,
        on: { reminders: false, before: true },
        remindersWhatsApp: true,
        savedAsk: { day: '2026-12-05', guest: FEMI },
      };
    case 'viewOnly':
    case 'live':
    case 'bycEmailOnly':
      return base;
  }
}

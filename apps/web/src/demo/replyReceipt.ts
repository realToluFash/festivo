import { EVENT, HOSTS, PAGE_LINK } from './automaticMessages.ts';
import { demoWords } from './demoWords.ts';
import { IW } from './messagesInviteWords.ts';
import { MW, ORGANISATION } from './messages.ts';

/** The email a guest gets 5 minutes after their last change to a reply. Not an app screen. */
export const RR_STATES = [
  'coming',
  'notComing',
  'notSure',
  'recorded',
  'companions',
  'needs',
  'sparse',
  'household',
  'householdRecorded',
  'longFr',
  'longPt',
  'householdFr',
  'householdPt',
] as const;

export type RrState = (typeof RR_STATES)[number];

export const RR_STATE_WHAT: Record<RrState, string> = {
  coming: 'Coming: “Adaeze and Tobi’s wedding: you’re coming”',
  notComing: 'Not coming: “Adaeze and Tobi’s wedding: you’re not coming”',
  notSure: 'Not sure yet: “Adaeze and Tobi’s wedding: you’re not sure yet”',
  recorded:
    'A host recorded it: Adaeze and Tobi recorded your answer, the subject keeps its answer',
  companions: 'Coming with you: one coming, one not coming, one place not named yet',
  needs: 'Dietary needs given: the line, and no allergen named',
  sparse: 'Sparse: no companions, no needs, an event with no venue',
  household:
    'A household coming without its named guest: “Adaeze and Tobi’s wedding: your household is coming” (sc-171532)',
  householdRecorded:
    'That household’s answer, recorded by a host: the same words, and Adaeze and Tobi recorded your answer (sc-171532)',
  longFr: 'French at length: the longest names, every line ([ux]’s length sample)',
  longPt: 'Portuguese at length: the longest names, every line ([ux]’s length sample)',
  householdFr:
    'French at length, a household coming without its named guest ([ux]’s length sample, sc-171532)',
  householdPt:
    'Portuguese at length, a household coming without its named guest ([ux]’s length sample, sc-171532)',
};

export const RR_AT = '/demo/reply-receipt';

export function rrStateOf(raw: string | null): RrState {
  return RR_STATES.find((one) => one === raw) ?? 'coming';
}

export type Answer = 'coming' | 'notComing' | 'notSure';
export type CompanionState = 'coming' | 'notComing';
export type Lang = 'en' | 'fr' | 'pt';

export interface ReceiptEmail {
  lang: Lang;
  answer: Answer;
  greeting: string;
  to: string;
  event: string;
  organisation: string;
  /** Only when the last change was a host's (sc-3787); the event's hosts as the host wrote them. */
  recordedBy: string | null;
  companions: readonly { name: string | null; state: CompanionState }[];
  /** sc-171532: set when a household comes without its named guest (sc-5223), the reader. They are listed first, Not coming. */
  namedNotComing: string | null;
  /** Presence only: the email never names a need (GDPR Art. 9). */
  needs: boolean;
  when: string;
  venue: { name: string; address: string } | null;
}

interface Words {
  subject: Record<Answer, string>;
  preview: string;
  dear: string;
  opening: string;
  answer: Record<Answer, string>;
  recorded: string;
  with: string;
  companion: Record<CompanionState | 'unnamed', string>;
  /** sc-171532: proposals for [l10n], used only when a household comes without its named guest. */
  household: { subject: string; answer: string; who: string };
  when: string;
  where: string;
  needs: string;
  change: string;
  under: string;
  whySent: string;
  stop: string;
}

const iw = demoWords(IW);
const mw = demoWords(MW);

/** The story's English copy, word for word; the footer is the invitation's. */
const EN: Words = {
  subject: {
    coming: '{event}: you’re coming',
    notComing: '{event}: you’re not coming',
    notSure: '{event}: you’re not sure yet',
  },
  preview: 'What you told us, and your link back.',
  dear: 'Dear {greeting},',
  opening: 'Here is the answer we have for you to {event}.',
  answer: {
    coming: 'You are coming.',
    notComing: 'You are not coming.',
    notSure: 'You are not sure yet.',
  },
  recorded: '{hosts} recorded your answer.',
  with: 'Coming with you',
  companion: { coming: 'Coming', notComing: 'Not coming', unnamed: 'Not named yet' },
  household: {
    subject: '{event}: your household is coming',
    answer: 'Your household is coming. You are not.',
    who: 'Who’s coming',
  },
  when: 'When',
  where: 'Where',
  needs: 'You told us about dietary needs.',
  change: 'Change my answer',
  under:
    'Your page always shows the latest details. This link is yours alone, so please do not forward this email.',
  whySent: iw.filled(IW.whySent, { organisation: '{organisation}', event: '{event}' }),
  stop: mw.filled(MW.stopEmails, { organisation: '{organisation}' }),
};

/** fr and pt length samples until [l10n] writes these keys. Not the copy. */
const FR: Words = {
  subject: {
    coming: '{event} : vous venez',
    notComing: '{event} : vous ne venez pas',
    notSure: '{event} : vous ne savez pas encore',
  },
  preview: 'Ce que vous nous avez dit, et votre lien pour y revenir.',
  dear: 'Bonjour {greeting},',
  opening: 'Voici la réponse que nous avons enregistrée pour vous pour {event}.',
  answer: {
    coming: 'Vous venez.',
    notComing: 'Vous ne venez pas.',
    notSure: 'Vous ne savez pas encore.',
  },
  recorded: '{hosts} ont enregistré votre réponse.',
  with: 'Ils viennent avec vous',
  companion: { coming: 'Vient', notComing: 'Ne vient pas', unnamed: 'Pas encore nommé' },
  household: {
    subject: '{event} : votre foyer vient',
    answer: 'Votre foyer vient. Vous ne venez pas.',
    who: 'Qui vient',
  },
  when: 'Quand',
  where: 'Où',
  needs: 'Vous nous avez indiqué des besoins alimentaires.',
  change: 'Modifier ma réponse',
  under:
    'Votre page affiche toujours les dernières informations. Ce lien n’est qu’à vous : merci de ne pas transférer cet e-mail.',
  whySent:
    '{organisation} vous a écrit via Soirely parce que vous figurez sur la liste des invités de {event}.',
  stop: 'Ne plus recevoir d’e-mails de {organisation}',
};

const PT: Words = {
  subject: {
    coming: '{event}: vai estar presente',
    notComing: '{event}: não vai estar presente',
    notSure: '{event}: ainda não sabe se vai',
  },
  preview: 'O que nos disse e o seu link para voltar.',
  dear: 'Olá {greeting},',
  opening: 'Esta é a resposta que temos registada para si para {event}.',
  answer: {
    coming: 'Vai estar presente.',
    notComing: 'Não vai estar presente.',
    notSure: 'Ainda não sabe se vai.',
  },
  recorded: '{hosts} registaram a sua resposta.',
  with: 'Vêm consigo',
  companion: { coming: 'Vem', notComing: 'Não vem', unnamed: 'Ainda sem nome' },
  household: {
    subject: '{event}: o seu agregado vai estar presente',
    answer: 'O seu agregado vai estar presente. Você não.',
    who: 'Quem vem',
  },
  when: 'Quando',
  where: 'Onde',
  needs: 'Indicou-nos necessidades alimentares.',
  change: 'Alterar a minha resposta',
  under:
    'A sua página mostra sempre as informações mais recentes. Este link é só seu, por isso não reencaminhe este e-mail.',
  whySent:
    '{organisation} enviou-lhe esta mensagem através da Soirely porque está na lista de convidados de {event}.',
  stop: 'Deixar de receber e-mails de {organisation}',
};

const WORDS: Record<Lang, Words> = { en: EN, fr: FR, pt: PT };

const fill = (words: string, values: Readonly<Record<string, string>>): string =>
  words.replace(/\{(\w+)\}/gu, (whole, key: string) => values[key] ?? whole);

const LANDMARK = { name: 'The Landmark', address: '222 Marylebone Road, London NW1 6JQ' };

const KWAME: ReceiptEmail = {
  lang: 'en',
  answer: 'coming',
  greeting: 'Kwame',
  to: 'Kwame Mensah',
  event: EVENT,
  organisation: ORGANISATION,
  recordedBy: null,
  companions: [],
  namedNotComing: null,
  needs: false,
  when: 'Saturday, Dec 19 at 16:00',
  venue: LANDMARK,
};

/** sc-171532's Chief case: the household replied Coming, and Kwame, its named guest and the reader, is on Not coming. */
const MENSAH_HOUSEHOLD: ReceiptEmail = {
  ...KWAME,
  namedNotComing: 'Kwame Mensah',
  companions: [
    { name: 'Esi Mensah', state: 'coming' },
    { name: 'Kofi Mensah', state: 'notComing' },
    { name: null, state: 'coming' },
  ],
};

/** [l10n]'s longest-names fixture, with every line the email can carry. */
const LONG: Omit<ReceiptEmail, 'lang' | 'when'> = {
  answer: 'coming',
  greeting: 'Oluwaseun',
  to: 'Oluwaseun Adebayo-Williams',
  event: 'Golden Wedding Thanksgiving',
  organisation: ORGANISATION,
  recordedBy: 'Chief Olusegun Adebayo-Williams and Dr. Funmilayo Adebayo-Williams',
  companions: [
    { name: 'Oluwatoyin Adebayo-Williams', state: 'coming' },
    { name: 'Babatunde Adebayo-Williams', state: 'notComing' },
    { name: null, state: 'coming' },
  ],
  namedNotComing: null,
  needs: true,
  venue: { name: 'The Lancaster Ballroom, The Savoy', address: 'Strand, London WC2R 0EZ' },
};

export function receiptOf(state: RrState): ReceiptEmail {
  switch (state) {
    case 'coming':
      return KWAME;
    case 'notComing':
      return { ...KWAME, answer: 'notComing' };
    case 'notSure':
      return { ...KWAME, answer: 'notSure' };
    case 'recorded':
      return { ...KWAME, recordedBy: HOSTS };
    case 'companions':
      return {
        ...KWAME,
        companions: [
          { name: 'Esi Mensah', state: 'coming' },
          { name: 'Kofi Mensah', state: 'notComing' },
          { name: null, state: 'coming' },
        ],
      };
    case 'household':
      return MENSAH_HOUSEHOLD;
    case 'householdRecorded':
      return { ...MENSAH_HOUSEHOLD, recordedBy: HOSTS };
    case 'needs':
      return { ...KWAME, needs: true };
    case 'sparse':
      return { ...KWAME, venue: null };
    case 'longFr':
      return { ...LONG, lang: 'fr', when: 'samedi 14 novembre 2026 à 17:00' };
    case 'longPt':
      return { ...LONG, lang: 'pt', when: 'sábado, 14 de novembro de 2026 às 17:00' };
    case 'householdFr':
      return { ...receiptOf('longFr'), namedNotComing: LONG.to };
    case 'householdPt':
      return { ...receiptOf('longPt'), namedNotComing: LONG.to };
  }
}

export interface ReceiptShown {
  subject: string;
  preview: string;
  dear: string;
  opening: string;
  answer: string;
  recorded: string | null;
  with: { title: string; lines: readonly string[] } | null;
  when: { title: string; line: string };
  where: { title: string; lines: readonly string[] } | null;
  needs: string | null;
  change: string;
  under: string;
  whySent: string;
  stop: string;
}

export function shownOf(email: ReceiptEmail): ReceiptShown {
  const w = WORDS[email.lang];
  const chief = email.answer === 'coming' && email.namedNotComing != null;
  const lines = email.companions.map((one) =>
    one.name == null ? w.companion.unnamed : `${one.name} · ${w.companion[one.state]}`,
  );
  if (chief) lines.unshift(`${email.namedNotComing} · ${w.companion.notComing}`);
  const values = {
    event: email.event,
    hosts: email.recordedBy ?? '',
    greeting: email.greeting,
    organisation: email.organisation,
  };

  return {
    subject: fill(chief ? w.household.subject : w.subject[email.answer], values),
    preview: w.preview,
    dear: fill(w.dear, values),
    opening: fill(w.opening, values),
    answer: chief ? w.household.answer : w.answer[email.answer],
    recorded: email.recordedBy == null ? null : fill(w.recorded, values),
    with: lines.length === 0 ? null : { title: chief ? w.household.who : w.with, lines },
    when: { title: w.when, line: email.when },
    where:
      email.venue == null
        ? null
        : { title: w.where, lines: [email.venue.name, email.venue.address] },
    needs: email.needs ? w.needs : null,
    change: w.change,
    under: w.under,
    whySent: fill(w.whySent, values),
    stop: fill(w.stop, values),
  };
}

export const SENDER = `${ORGANISATION} via Soirely`;
/** The demo's clock is Nov 3, 09:41; the receipt went 5 minutes after the last change. */
export const RR_SENT_AT = '09:36';
export const RR_FOLDERS = ['Inbox', 'Sent', 'Archive'] as const;

export const toLineOf = (email: ReceiptEmail): string => `To ${email.to} · ${RR_SENT_AT}`;
export const STOP_LINK = 'https://soirely.com/stop/Vb3nQ8rT1yKw6LpZ';

export function plainOf(email: ReceiptEmail): string {
  const s = shownOf(email);
  const blocks: string[] = [s.dear, s.opening, [s.answer, s.recorded].filter(Boolean).join('\n')];

  if (s.with != null) blocks.push([s.with.title, ...s.with.lines].join('\n'));
  blocks.push(`${s.when.title}\n${s.when.line}`);
  if (s.where != null) blocks.push([s.where.title, ...s.where.lines].join('\n'));
  if (s.needs != null) blocks.push(s.needs);
  blocks.push(`${s.change}: ${PAGE_LINK}`, s.under, `${s.whySent}\n${s.stop}: ${STOP_LINK}`);

  return blocks.join('\n\n');
}

export function headersOf(email: ReceiptEmail): readonly (readonly [string, string])[] {
  return [
    ['From', SENDER],
    ['To', email.to],
    ['Subject', shownOf(email).subject],
    ['List-Unsubscribe', `<${STOP_LINK}>`],
    ['List-Unsubscribe-Post', 'List-Unsubscribe=One-Click'],
  ];
}

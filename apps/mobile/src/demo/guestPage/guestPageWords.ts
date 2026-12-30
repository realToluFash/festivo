import type { GuestDetails } from '@soirely/api-client';
import {
  accessNames,
  allergyNames,
  dietNames,
  followNumberLocales,
  followPluralLocales,
  followValueStops,
  formatPhone,
  formatWallDay,
  optOutLines,
  ownLanguageName,
  repliedKey,
  replyDate,
} from '@soirely/domain';
import { type TFunction, type i18n, createInstance } from 'i18next';

import { receiptLinesOf } from '../../kit/receiptLines.ts';
import { kindWords, placeName } from '../../kit/seatingWords.ts';
import { whatsAppReadingOf } from '../../kit/whatsAppConsent.ts';
import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import type { Language, Say } from '../addingGuests/addingGuestsWords.ts';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import {
  type Action,
  type Conversation,
  type Menu,
  type Seat,
  type Standing,
  type Stands,
  partyOf,
  seatHelp,
  unmarkFailure,
} from './guestPageRules.ts';
import { RECORD_WORDS } from './recordWords.ts';

/** sc-202234's Guest details copy, with newLink from the API's own. Everything else is read from the app's catalogue. */
const STORY = {
  en: {
    contactHeading: 'Contact',
    detailsHeading: 'Guest details',
    guestReplied: 'Guest replied',
    replyRecorded: 'Reply recorded',
    askedBy: 'Asked to reply by',
    nextRequest: 'Next reply request',
    invited: 'Invited',
    linkReplaced: 'Link replaced',
    agreedWhatsApp: 'Agreed to WhatsApp',
    notAgreedWhatsApp: 'Has not agreed to WhatsApp',
    fullName: 'Full name',
    accessibility: 'Accessibility',
    confirmation: 'Reply confirmation email',
    listActions: 'Guest list actions',
    actions: 'Actions',
    guestActions: 'Actions for this guest',
    actionsFor: 'Actions for {{name}}',
    outside: 'Not in results',
    outsideSaid: '{{name}} is not in the current results.',
    noNeeds: 'No allergies, dietary needs or accessibility needs recorded.',
    reopenFirst: 'Let them send their first reply',
    reopenChange: 'Let them change their reply',
    closedFirst:
      'Replies closed on {{date}}. Reopen replies to let this guest reply for the first time.',
    closedChange:
      'Replies closed on {{date}}. Reopen replies to let this guest change their reply.',
    agree: 'Record their agreement to WhatsApp',
    loadFailed: 'We could not load this guest’s details.',
    agreedOn: 'On {{date}}.',
    agreedInPerson: 'In person, recorded by {{name}} on {{date}}.',
    oldLink: 'The old link no longer works.',
    stillInvited: 'The guest is still marked as invited.',
    selectAgain: 'Select ‘{{label}}’ again.',
    datedBy: '{{date}} · by {{name}}, {{how}}',
    datedHow: '{{date}} · {{how}}',
    byMessage: '{{date}} · via a Soirely message',
    whenReplied: '{{date}} · when they replied',
    newLink: 'Your hosts have sent you a new link for {{event}}. Your old link no longer works.',
    notReplacedOffline:
      'Link not replaced. The old link still works. Replace it when you are back online.',
    linkKept: 'Link not replaced. The old link still works.',
    replaceInMenu: 'In ‘{{menu}}’{{mark}}, choose ‘{{action}}’.',
    replaceInPane: 'In the guest’s ‘{{menu}}’, choose ‘{{action}}’.',
    noteFor: 'Note for {{name}}',
    noteHelp: 'Shown on their page, in Messages. Never sent by email, text or WhatsApp.',
    ownLanguage: 'The guest receives this message in their own language.',
  },
  es: {
    contactHeading: 'Contacto',
    detailsHeading: 'Datos personales',
    guestReplied: 'Respondió',
    replyRecorded: 'Respuesta registrada',
    askedBy: 'Plazo de respuesta',
    nextRequest: 'Próxima solicitud de respuesta',
    invited: 'Fecha de invitación',
    linkReplaced: 'Enlace sustituido',
    agreedWhatsApp: 'Aceptó WhatsApp',
    notAgreedWhatsApp: 'No ha aceptado WhatsApp',
    fullName: 'Nombre completo',
    accessibility: 'Accesibilidad',
    confirmation: 'Correo de confirmación de respuesta',
    listActions: 'Acciones de la lista de invitados',
    actions: 'Acciones',
    guestActions: 'Acciones para esta persona invitada',
    actionsFor: 'Acciones para {{name}}',
    outside: 'Fuera de los resultados',
    outsideSaid: '{{name}} no aparece en los resultados actuales.',
    noNeeds: 'No constan alergias ni necesidades de alimentación o accesibilidad.',
    reopenFirst: 'Permitir una primera respuesta',
    reopenChange: 'Permitir cambiar la respuesta',
    closedFirst:
      'El plazo para responder terminó el {{date}}. Reabra el plazo para que esta persona pueda responder por primera vez.',
    closedChange:
      'El plazo para responder terminó el {{date}}. Reabra el plazo para que esta persona pueda cambiar su respuesta.',
    agree: 'Registrar su aceptación de WhatsApp',
    loadFailed: 'No hemos podido cargar los datos de esta persona invitada.',
    agreedOn: 'El {{date}}.',
    agreedInPerson: 'En persona. Lo registró {{name}} el {{date}}.',
    oldLink: 'El enlace anterior ya no funciona.',
    stillInvited: 'La persona sigue figurando como invitada.',
    selectAgain: 'Vuelva a seleccionar «{{label}}».',
    datedBy: '{{date}} · por {{name}}, {{how}}',
    datedHow: '{{date}} · {{how}}',
    byMessage: '{{date}} · por mensaje de Soirely',
    whenReplied: '{{date}} · al responder',
    newLink:
      'Sus anfitriones le han enviado un nuevo enlace para {{event}}. El anterior ya no funciona.',
    notReplacedOffline:
      'El enlace no se ha sustituido. El anterior sigue funcionando. Sustitúyalo cuando vuelva a tener conexión.',
    linkKept: 'El enlace no se ha sustituido. El anterior sigue funcionando.',
    replaceInMenu: 'En «{{menu}}»{{mark}}, elija «{{action}}».',
    replaceInPane: 'En «{{menu}}» de su ficha, elija «{{action}}».',
    noteFor: 'Nota para {{name}}',
    noteHelp:
      'Se muestra en su página, en Mensajes. Nunca se envía por correo electrónico, SMS ni WhatsApp.',
    ownLanguage: 'El mensaje se envía en el idioma de la persona invitada.',
  },
  fr: {
    contactHeading: 'Coordonnées',
    detailsHeading: 'Profil',
    guestReplied: 'A répondu',
    replyRecorded: 'Réponse saisie',
    askedBy: 'Date limite de réponse',
    nextRequest: 'Prochaine demande de réponse',
    invited: 'Date d’invitation',
    linkReplaced: 'Lien remplacé',
    agreedWhatsApp: 'Accord donné pour WhatsApp',
    notAgreedWhatsApp: 'N’a pas donné son accord pour WhatsApp',
    fullName: 'Nom complet',
    accessibility: 'Accessibilité',
    confirmation: 'E-mail de confirmation de réponse',
    listActions: 'Actions de la liste des invités',
    actions: 'Actions',
    guestActions: 'Actions pour cette personne invitée',
    actionsFor: 'Actions pour {{name}}',
    outside: 'Hors résultats',
    outsideSaid: '{{name}} ne figure pas dans les résultats actuels.',
    noNeeds:
      'Aucune information renseignée sur les allergies, l’alimentation ou les besoins d’accessibilité.',
    reopenFirst: 'Autoriser une première réponse',
    reopenChange: 'Autoriser la modification de la réponse',
    closedFirst:
      'Les réponses sont closes depuis le {{date}}. Rouvrez les réponses pour que cette personne puisse répondre pour la première fois.',
    closedChange:
      'Les réponses sont closes depuis le {{date}}. Rouvrez les réponses pour que cette personne puisse modifier sa réponse.',
    agree: 'Saisir son accord pour WhatsApp',
    loadFailed: 'Nous n’avons pas pu charger les informations de cette personne invitée.',
    agreedOn: 'Le {{date}}.',
    agreedInPerson: 'En personne. Accord enregistré par {{name}} le {{date}}.',
    oldLink: 'L’ancien lien ne fonctionne plus.',
    stillInvited: 'Cette personne figure toujours parmi les invités.',
    selectAgain: 'Sélectionnez à nouveau «\u00a0{{label}}\u00a0».',
    datedBy: '{{date}} · par {{name}}, {{how}}',
    datedHow: '{{date}} · {{how}}',
    byMessage: '{{date}} · par message de Soirely',
    whenReplied: '{{date}} · lors de la réponse',
    newLink:
      'Vos hôtes vous ont envoyé un nouveau lien pour {{event}}. L’ancien lien ne fonctionne plus.',
    notReplacedOffline:
      'Le lien n’a pas été remplacé. L’ancien fonctionne toujours. Remplacez-le quand vous serez de nouveau en ligne.',
    linkKept: 'Le lien n’a pas été remplacé. L’ancien fonctionne toujours.',
    replaceInMenu: 'Dans «\u00a0{{menu}}\u00a0»{{mark}}, choisissez «\u00a0{{action}}\u00a0».',
    replaceInPane: 'Dans «\u00a0{{menu}}\u00a0» sur sa fiche, choisissez «\u00a0{{action}}\u00a0».',
    noteFor: 'Mot pour {{name}}',
    noteHelp: 'Affiché sur sa page, dans Messages. Jamais envoyé par e-mail, SMS ni WhatsApp.',
    ownLanguage: 'Ce message est envoyé dans la langue de la personne invitée.',
  },
  pt: {
    contactHeading: 'Contactos',
    detailsHeading: 'Dados do convidado',
    guestReplied: 'Respondeu',
    replyRecorded: 'Resposta registada',
    askedBy: 'Prazo de resposta',
    nextRequest: 'Próximo pedido de resposta',
    invited: 'Data do convite',
    linkReplaced: 'Ligação substituída',
    agreedWhatsApp: 'Aceitou receber WhatsApp',
    notAgreedWhatsApp: 'Não aceitou receber WhatsApp',
    fullName: 'Nome completo',
    accessibility: 'Acessibilidade',
    confirmation: 'E-mail de confirmação da resposta',
    listActions: 'Ações da lista de convidados',
    actions: 'Ações',
    guestActions: 'Ações para este convidado',
    actionsFor: 'Ações para {{name}}',
    outside: 'Fora dos resultados',
    outsideSaid: '{{name}} não aparece nos resultados atuais.',
    noNeeds: 'Não há registo de alergias nem de necessidades alimentares ou de acessibilidade.',
    reopenFirst: 'Permitir uma primeira resposta',
    reopenChange: 'Permitir alterar a resposta',
    closedFirst:
      'O prazo de resposta terminou em {{date}}. Reabra as respostas para que esta pessoa possa responder pela primeira vez.',
    closedChange:
      'O prazo de resposta terminou em {{date}}. Reabra as respostas para que esta pessoa possa alterar a resposta.',
    agree: 'Registar que aceitou receber WhatsApp',
    loadFailed: 'Não foi possível carregar os dados deste convidado.',
    agreedOn: 'Em {{date}}.',
    agreedInPerson: 'Presencialmente. Registado por {{name}} em {{date}}.',
    oldLink: 'A ligação anterior já não funciona.',
    stillInvited: 'O convite continua registado.',
    selectAgain: 'Volte a selecionar «{{label}}».',
    datedBy: '{{date}} · por {{name}}, {{how}}',
    datedHow: '{{date}} · {{how}}',
    byMessage: '{{date}} · por mensagem da Soirely',
    whenReplied: '{{date}} · com a resposta',
    newLink:
      'Os seus anfitriões enviaram-lhe uma nova ligação para {{event}}. A anterior já não funciona.',
    notReplacedOffline:
      'Não foi possível substituir a ligação. A anterior continua a funcionar. Substitua-a quando voltar a ter ligação à Internet.',
    linkKept: 'Não foi possível substituir a ligação. A anterior continua a funcionar.',
    replaceInMenu: 'Em «{{menu}}»{{mark}}, escolha «{{action}}».',
    replaceInPane: 'Em «{{menu}}» na ficha, escolha «{{action}}».',
    noteFor: 'Nota para {{name}}',
    noteHelp: 'Aparece na sua página, em Mensagens. Nunca é enviada por e-mail, SMS nem WhatsApp.',
    ownLanguage: 'A mensagem é enviada no idioma de quem a recebe.',
  },
} as const;

export const STORY_WORDS = STORY;

const APP = { en, es, fr, pt } as const;

/** The words this demo brings. `t` is left for the app's own, so that a key asked of it is one the app has. */
export function story(
  t: Say,
  key: keyof (typeof STORY)['en'],
  values?: Record<string, unknown>,
): string {
  return t(`guestPage.${key}`, values);
}

export interface Speech {
  language: Language;
  locale: string;
  i18n: i18n;
  t: Say;
}

const made = new Map<Language, Speech>();

/** An instance of its own, so that the demo can be read in a language the device is not in. It holds English too: the sidebar beside the page asks it for its words in English. */
export function speechIn(language: Language): Speech {
  const known = made.get(language);
  if (known != null) return known;
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: {
      en: { translation: { ...en, guestPage: { ...STORY.en, ...RECORD_WORDS.en } } },
      [language]: {
        translation: {
          ...APP[language],
          guestPage: { ...STORY[language], ...RECORD_WORDS[language] },
        },
      },
    },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(i18n.services.pluralResolver);
  if (i18n.services.formatter != null) followNumberLocales(i18n.services.formatter);
  followValueStops(i18n.services.interpolator);
  const speech: Speech = {
    language,
    locale: LOCALE[language],
    i18n,
    t: (key, values) => String(i18n.t(key, values ?? {})),
  };
  made.set(language, speech);

  return speech;
}

function capitalised(words: string): string {
  return `${words.charAt(0).toLocaleUpperCase()}${words.slice(1)}`;
}

/** The app's sentences join what the boards draw apart: all after the first dot, as a sentence of its own. */
export function sentenceAfterDot(sentence: string, dots = 1): string {
  const rest = sentence.split(' · ').slice(dots).join(' · ');

  return `${capitalised(rest)}${rest.endsWith('.') ? '' : '.'}`;
}

export function heldLine(t: Say): string {
  return sentenceAfterDot(t('guestList.heldLine'));
}

/** The whole of it, for a place that has nobody's state beside it. */
export function heldPlaceLine(t: Say): string {
  const [held] = t('guestList.heldLine').split(' · ');

  return `${held} · ${heldLine(t)}`;
}

const ACTION: Readonly<Record<Action, { app: string } | { own: keyof (typeof STORY)['en'] }>> = {
  edit: { app: 'guestList.editGuest' },
  markInvited: { app: 'guestList.markAsInvited' },
  record: { app: 'guestList.recordReply' },
  reopenFirst: { own: 'reopenFirst' },
  reopenChange: { own: 'reopenChange' },
  remind: { app: 'guestList.sendReminder' },
  copy: { app: 'guestList.copyLink' },
  replace: { app: 'guestList.replaceLink' },
  unmark: { app: 'guestList.markNotInvited' },
  agree: { own: 'agree' },
};

export function actionWords(t: Say, action: Action): string {
  const words = ACTION[action];

  return 'app' in words ? t(words.app) : story(t, words.own);
}

export interface Row {
  key: string;
  label: string;
  value: string;
  help?: string;
}

export function needsRows(
  t: Say,
  person: Pick<GuestDetails, 'needs'>,
): { allergies: string[]; rows: Row[] } {
  const needs = person.needs;
  if (needs == null) return { allergies: [], rows: [] };
  const lines: Row[] = [
    { key: 'diet', label: t('guestNeeds.diet'), value: dietNames(t, needs).join(' · ') },
    {
      key: 'access',
      label: story(t, 'accessibility'),
      value: accessNames(t, needs).join(' · '),
    },
  ];

  return { allergies: allergyNames(t, needs), rows: lines.filter((row) => row.value !== '') };
}

function unsubscribed(t: Say, sentence: string, closes: boolean): string {
  return closes ? `${sentence}. ${t('guestList.onlyTheGuest')}` : `${sentence}.`;
}

function whatsAppRow(speech: Speech, guest: GuestDetails, zone: string): Row | null {
  const { t, locale } = speech;
  const reading = whatsAppReadingOf(guest);
  if (reading == null) return null;
  const row = { key: 'whatsApp', label: t('guestList.whatsApp') };
  if (reading.kind === 'notAgreed') return { ...row, value: story(t, 'notAgreedWhatsApp') };
  const date = replyDate(reading.at, zone, locale);
  if (reading.kind === 'optedOut')
    return {
      ...row,
      value: '',
      help: unsubscribed(t, t('guestList.optedOutWhatsApp', { date }), true),
    };
  const help =
    reading.kind === 'guest'
      ? story(t, 'agreedOn', { date })
      : reading.how === 'inPerson'
        ? story(t, 'agreedInPerson', { name: reading.by, date })
        : `${t(`guestList.whatsAppRecorded.${reading.how}`, { name: reading.by, date })}.`;

  return { ...row, value: story(t, 'agreedWhatsApp'), help };
}

function languageHelp(t: Say, guest: GuestDetails): string | null {
  if (guest.chosenLanguage != null)
    return t('guestList.languageChose', {
      language: ownLanguageName(guest.chosenLanguage) ?? guest.chosenLanguage,
    });
  if (guest.language != null) return null;

  return sentenceAfterDot(
    t('guestList.languageNotSetLine', {
      language: t(`languageNamesInSentence.${guest.organisationLanguage ?? 'en'}`),
    }),
  );
}

export function contactRows(speech: Speech, guest: GuestDetails, zone: string): Row[] {
  const { t, locale } = speech;
  const none = t('guestList.none');
  const out = optOutLines(guest);
  const outLine = (key: string, line: { at: string; closes: boolean } | null) =>
    line == null
      ? {}
      : { help: unsubscribed(t, t(key, { date: replyDate(line.at, zone, locale) }), line.closes) };
  const help = languageHelp(t, guest);

  return [
    {
      key: 'email',
      label: t('guestList.emailAddress'),
      value: guest.email ?? none,
      ...outLine('guestList.optedOutEmail', out.email),
    },
    {
      key: 'mobile',
      label: t('guestList.mobileNumber'),
      value: guest.mobile == null ? none : formatPhone(guest.mobile),
      ...outLine('guestList.optedOutTexts', out.texts),
    },
    whatsAppRow(speech, guest, zone),
    {
      key: 'language',
      label: t('language.label'),
      value: ownLanguageName(guest.language) ?? t('guestList.languageNotSet'),
      ...(help == null ? {} : { help }),
    },
  ].filter((row) => row != null);
}

export function whoRows(
  speech: Speech,
  guest: GuestDetails,
  manages: boolean,
  zone: string,
): Row[] {
  const { t, locale } = speech;
  const date = replyDate(guest.added.at, zone, locale);

  return [
    { key: 'greetAs', label: t('guestList.greetAs'), value: guest.greetAs ?? story(t, 'fullName') },
    {
      key: 'group',
      label: t('guestGroups.group'),
      value: guest.group?.name ?? t('guestGroups.noGroup'),
    },
    ...(manages
      ? [
          {
            key: 'added',
            label: t('guestList.added'),
            value:
              guest.added.by == null
                ? date
                : t('guestList.addedBy', { date, name: guest.added.by }),
          },
        ]
      : []),
  ];
}

function invitedValue(speech: Speech, guest: GuestDetails, zone: string): string | null {
  const { t, locale } = speech;
  const invitation = guest.invitation;
  if (invitation == null) return null;
  const date = replyDate(invitation.at, zone, locale);
  if (invitation.how === 'soirelyMessage') return story(t, 'byMessage', { date });
  if (invitation.how === 'reply') return story(t, 'whenReplied', { date });
  const how = t(`guestList.howMid.${invitation.how}`);

  return invitation.by == null
    ? story(t, 'datedHow', { date, how })
    : story(t, 'datedBy', { date, name: invitation.by, how });
}

type Replaced = NonNullable<GuestDetails['linkReplacement']>;

function newLinkWords(t: Say, { notice }: Replaced): string {
  return t(`guestList.linkReplacementNotice.${notice}`);
}

/** Once the way to send the new link is left: what was done, and that nobody has it yet while that is so. */
export function linkReplacedWords(t: Say, link: GuestDetails['linkReplacement']): Notice {
  return {
    title: story(t, 'linkReplaced'),
    ...(link?.notice === 'unsent' ? { line: newLinkWords(t, link) } : {}),
  };
}

/** The old link still works, and where to replace it from while the reader may. The menu’s own mark is shown beside its name and not said. */
export function linkKeptWords(
  t: Say,
  way: 'menu' | 'pane' | null,
): { title: string; aloud: string } {
  const kept = story(t, 'linkKept');
  if (way == null) return { title: kept, aloud: kept };
  const from = (mark: string) =>
    story(t, way === 'pane' ? 'replaceInPane' : 'replaceInMenu', {
      menu: story(t, way === 'pane' ? 'actions' : 'guestActions'),
      mark,
      action: actionWords(t, 'replace'),
    });

  return { title: `${kept} ${from(' (…)')}`, aloud: `${kept} ${from('')}` };
}

export interface InvitationWords {
  rows: Row[];
  note: string | null;
}

export function invitationWords(
  speech: Speech,
  guest: GuestDetails,
  stands: Stands,
  zone: string,
): InvitationWords {
  const { t, locale } = speech;
  const { manages, phase } = stands;
  const value = invitedValue(speech, guest, zone);
  const live = manages && phase === 'live';
  const replaced = guest.linkReplacement;

  return {
    rows: [
      value == null
        ? {
            key: 'notYet',
            label: t('guestList.reply.notYetInvited'),
            value: '',
            ...(live ? { help: t('guestList.copyFirst') } : {}),
          }
        : { key: 'invited', label: story(t, 'invited'), value },
      ...(manages && replaced != null
        ? [
            {
              key: 'replaced',
              label: story(t, 'linkReplaced'),
              value: replyDate(replaced.at, zone, locale),
              help: `${story(t, 'oldLink')} ${newLinkWords(t, replaced)}`,
            },
          ]
        : []),
    ],
    note: !manages
      ? t('guestList.readOnlyInvited')
      : phase === 'paused'
        ? t('guestList.pausedLine')
        : null,
  };
}

export function replyRows(
  speech: Speech,
  guest: GuestDetails,
  stands: Stands,
  zone: string,
): Row[] {
  const { t, locale } = speech;
  if (guest.repliedAt == null) return [];
  const date = replyDate(guest.repliedAt, zone, locale);
  const by = guest.replyRecorded ?? null;
  const waits = guest.reply === 'maybe' && guest.whatsAppReplySource == null;
  const ask = waits ? (guest.askAgain ?? null) : null;
  const asked = waits ? stands.replyBy : null;
  const from = t(repliedKey(guest, true), { date }).split(' · ')[1];
  const first: Row =
    by != null
      ? {
          key: 'recorded',
          label: story(t, 'replyRecorded'),
          value: story(t, 'datedBy', {
            date,
            name: by.by,
            how: t(`guestList.toldInLine.${by.how}`),
          }),
        }
      : ask?.kind === 'will'
        ? {
            key: 'next',
            label: story(t, 'nextRequest'),
            value: formatWallDay(ask.on, locale),
          }
        : ask != null
          ? {
              key: 'askedAgain',
              label: capitalised(
                ask.kind === 'wont'
                  ? t('guestList.wontBeAskedAgain')
                  : t('guestList.askedAgain', { date: formatWallDay(ask.on, locale) }),
              ),
              value: '',
            }
          : asked != null
            ? { key: 'asked', label: story(t, 'askedBy'), value: formatWallDay(asked, locale) }
            : {
                key: 'replied',
                label: story(t, 'guestReplied'),
                value: from == null ? date : story(t, 'datedHow', { date, how: from }),
              };
  const receipts = receiptLinesOf(guest.replyReceipts, stands.manages, zone, locale, speech.i18n.t);

  return [
    first,
    ...(partyOf(guest) === 'household'
      ? [{ key: 'household', label: t('guestList.answeredAsHousehold'), value: '' }]
      : []),
    ...receipts.map(({ id, line, why }) => ({
      key: id,
      label: story(t, 'confirmation'),
      value: line,
      ...(why == null ? {} : { help: why }),
    })),
  ];
}

export interface Notice {
  title: string;
  line?: string;
}

export function standingWords(
  speech: Speech,
  standing: Standing,
  name: string,
  zone: string,
): Notice {
  const { t, locale } = speech;
  if (standing.kind === 'reported')
    return { title: t('guestList.flaggedTitle'), line: t('guestList.flaggedLine', { name }) };
  if (standing.kind === 'reopened')
    return {
      title: t('guestList.repliesReopened', {
        name: standing.by,
        date: replyDate(standing.at, zone, locale).replaceAll(' ', '\u00a0'),
      }),
    };
  const date = formatWallDay(standing.on, locale, true);

  return {
    title:
      standing.fix === 'reopenFirst'
        ? story(t, 'closedFirst', { date })
        : standing.fix === 'reopenChange'
          ? story(t, 'closedChange', { date })
          : t('guestList.repliesClosedOn', { date }),
  };
}

export function unmarkFailureWords(t: Say, menu: Menu): string {
  return unmarkFailure(menu)
    .map((part) =>
      part === 'selectAgain'
        ? story(t, 'selectAgain', { label: actionWords(t, 'unmark') })
        : story(t, 'stillInvited'),
    )
    .join(' ');
}

export function seatWords(
  t: Say,
  guest: GuestDetails,
  seat: Seat | null,
): { value: string; help: string[] } {
  const row = seat?.row;
  const app = t as unknown as TFunction;
  const table = row == null ? seat?.table : placeName(app, row);

  return {
    value:
      seat == null
        ? t('seating.notSeatedYet')
        : row?.item.kind === 'seat'
          ? row.item.one.name
          : t('seating.tableSeat', { table, seat: seat.seat }),
    help: seatHelp(
      guest,
      seat == null ? null : { section: seat.section ?? t('seating.noSection') },
      row == null ? t('seating.shapeRound') : kindWords(app, row),
    ),
  };
}

export function conversationWords(
  t: Say,
  conversation: Conversation,
): { value: string; help: string } {
  return {
    value: t('guestList.conversationMessages', { count: conversation.count }),
    help: [
      conversation.latest,
      t('eventMessages.answerChannelWhatsApp'),
      t('guestList.conversationWaiting'),
    ].join(' · '),
  };
}

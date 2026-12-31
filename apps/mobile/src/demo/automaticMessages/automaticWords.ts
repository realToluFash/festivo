import { followNumberLocales, followPluralLocales, followValueStops } from '@soirely/domain';
import { type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import type { Language, Say } from '../writeToGuests/writeWords.ts';
import { SEND_WORDS, type SendKey } from './automaticSends.ts';
import { WHO_WORDS } from './automaticWhoWords.ts';

export type { Language, Say } from '../writeToGuests/writeWords.ts';

/** sc-190521's copy. notAllowed and eventState are the API's sentences for a 403 and a 409. Every other word is read from the app's catalogue. */
const STORY = {
  en: {
    remindersLine: 'Reminders about what’s due',
    beforeLine: 'For guests who are coming',
    whenLive: 'On when the event goes live.',
    replies7: '7 days before replies close',
    follow3: '3 days before replies close',
    replies1: '1 day before replies close',
    meals7: '7 days before meal choices close',
    meals1: '1 day before meal choices close',
    requested: 'Requested follow-up',
    dayBefore: 'Day before the event, {{time}}',
    follow14: '14 days before the event',
    onlyNotSure: 'Only to guests who answered “Not sure yet”',
    repliesClose: 'Replies close',
    event: 'The event',
    noReplyBy: 'No reply-by date',
    setReplyBy: 'Set a reply-by date',
    needsReplyBy: 'A reply-by date is needed to turn on reminders.',
    noUpcoming: 'No upcoming send',
    previewHeading: 'Preview',
    whenItGoes: 'When it goes',
    example: 'Example preview',
    exampleNoSend: 'No send is scheduled.',
    exampleNobody: 'No guests are due to receive this message.',
    sampleName: '[Sample name]',
    previewLoading: 'Loading the preview…',
    previewFailed: 'The preview did not load.',
    channels: 'Channels',
    rules: 'Delivery rules',
    rulesReminders:
      'Reminders use eligible channels from each guest’s invitation. SMS and WhatsApp each have their own switch. If a text cannot be sent, email may be used when available.',
    rulesBefore:
      'Guests who are coming get an email if they can receive one. With the text option on, they can also get one message on their mobile, even without an email address. It goes by WhatsApp if they have agreed to receive it there and the number can receive it, or by SMS if eligible.',
    rulesReceipts: 'See who each message reached in Messages.',
    whenBefore:
      'The scheduled send is the day before the event at {{time}}, in the event’s time zone. If a guest confirms after that send and before the event starts, they get an email when they confirm if they can receive one, even on the day of the event. If they can also receive a text through the paid option, it can go between {{windowStart}} and {{windowEnd}} in their time zone, as soon as credits cover it. If it cannot go before the event starts, it expires.',
    offReminders: 'Turn off Reminders to answer?',
    offLead: 'The sends listed below will be cancelled.',
    beforeStays: 'Before you come will stay on.',
    remindersStay: 'Reminders to answer will stay on.',
    creditsRow: 'Not enough credits for paid messages on {{date}}',
    estimates: 'Estimates cover all remaining reminders.',
    hiddenLinks: 'Private links are hidden in this preview.',
    keepOn: 'Keep it on',
    sentOn: 'Sent on {{date}}',
    waiting_one: '{{count, number}} send waiting',
    requestedNext_one: '{{count, number}} requested follow-up · {{date}}',
    waiting_other: '{{count, number}} sends waiting',
    requestedNext_other: '{{count, number}} requested follow-ups · {{date}}',
    noneWaiting: 'No sends waiting',
    nextOn: 'Next on {{date}}',
    notAllowed: 'Your role does not include the permission this needs.',
    eventState: 'The event’s state does not allow this.',
    stillOn: 'Not saved. {{option}} is still on. Try again in Channels.',
    stillOff: 'Not saved. {{option}} is still off. Try again in Channels.',
    smsNotAllowedOff: 'SMS is still off. You need permission to turn it on.',
    smsNotAllowedOn: 'SMS is still on. You need permission to turn it off.',
    whatsAppNotAllowedOff: 'WhatsApp is still off. You need permission to turn it on.',
    whatsAppNotAllowedOn: 'WhatsApp is still on. You need permission to turn it off.',
    bothNotAllowedOff: 'SMS and WhatsApp are still off. You need permission to turn them on.',
    bothNotAllowedOn: 'SMS and WhatsApp are still on. You need permission to turn them off.',
    noticeOn: '{{message}}: {{option}} is still on.',
    noticeOff: '{{message}}: {{option}} is still off.',
    previewSaid: 'Preview, {{message}}',
    channelsSaid: 'Channels, {{message}}, {{waiting}}',
  },
  es: {
    remindersLine: 'Recordatorios de plazos',
    beforeLine: 'Para quienes asistirán',
    whenLive: 'Se activan al publicar el evento.',
    replies7: '7 días antes del fin del plazo de respuesta',
    follow3: '3 días antes del fin del plazo de respuesta',
    replies1: '1 día antes del fin del plazo de respuesta',
    meals7: '7 días antes del fin del plazo para elegir menú',
    meals1: '1 día antes del fin del plazo para elegir menú',
    requested: 'Recordatorio solicitado',
    dayBefore: 'Víspera del evento, {{time}}',
    follow14: '14 días antes del evento',
    onlyNotSure: 'Solo para quienes respondieron «Por confirmar»',
    repliesClose: 'Fin del plazo de respuesta',
    event: 'El evento',
    noReplyBy: 'Sin plazo de respuesta',
    setReplyBy: 'Fijar plazo de respuesta',
    needsReplyBy: 'Hace falta un plazo de respuesta para activar los recordatorios.',
    noUpcoming: 'Sin próximos envíos',
    previewHeading: 'Vista previa',
    whenItGoes: 'Cuándo se envía',
    example: 'Ejemplo de mensaje',
    exampleNoSend: 'No hay ningún envío programado.',
    exampleNobody: 'Este mensaje no se enviaría a ningún invitado.',
    sampleName: '[Nombre de ejemplo]',
    previewLoading: 'Cargando la vista previa…',
    previewFailed: 'No se ha podido cargar la vista previa.',
    channels: 'Canales',
    rules: 'Reglas de envío',
    rulesReminders:
      'Los recordatorios se envían por los canales de la invitación que sigan disponibles para cada invitado. El SMS y WhatsApp se activan por separado. Si no se puede enviar el recordatorio por SMS ni por WhatsApp, se puede recurrir al correo electrónico.',
    rulesBefore:
      'Quienes asistirán reciben un correo electrónico si se les puede enviar. Si activa la opción de envío al móvil, también pueden recibir un mensaje, aunque no tengan dirección de correo. Se envía por WhatsApp si han dado su consentimiento y el número puede recibirlo, o por SMS si ese canal está disponible para el número.',
    rulesReceipts: 'En Mensajes puede ver a quién llegó cada mensaje.',
    whenBefore:
      'El envío está previsto para la víspera del evento a las {{time}}, en la zona horaria del evento. Si alguien confirma después del envío y antes de que empiece el evento, recibe el correo al confirmar, incluso el mismo día, siempre que se le pueda enviar. Si puede recibir un mensaje con la opción de pago, se le enviará entre las {{windowStart}} y las {{windowEnd}} de su zona horaria en cuanto haya créditos suficientes. Si no puede enviarse antes de que empiece el evento, caduca.',
    offReminders: '¿Desactivar los recordatorios de respuesta?',
    offLead: 'Se cancelarán los envíos de la lista.',
    beforeStays: '«Antes de ir» seguirá activado.',
    remindersStay: 'Los recordatorios de respuesta seguirán activados.',
    creditsRow: 'Faltan créditos para los mensajes de pago del {{date}}',
    estimates: 'Las estimaciones incluyen todos los recordatorios pendientes.',
    hiddenLinks: 'Los enlaces privados no se muestran en esta vista previa.',
    keepOn: 'Mantener activado',
    sentOn: 'Enviado el {{date}}',
    waiting_one: '{{count, number}} envío pendiente',
    requestedNext_one: '{{count, number}} recordatorio solicitado · {{date}}',
    waiting_other: '{{count, number}} envíos pendientes',
    requestedNext_other: '{{count, number}} recordatorios solicitados · {{date}}',
    waiting_many: '{{count, number}} de envíos pendientes',
    requestedNext_many: '{{count, number}} de recordatorios solicitados · {{date}}',
    noneWaiting: 'No hay envíos pendientes',
    nextOn: 'Próximo envío: {{date}}',
    notAllowed: 'Su función no incluye el permiso que esto necesita.',
    eventState: 'El estado del evento no lo permite.',
    stillOn:
      'No se ha guardado. La opción «{{option}}» sigue activada. Vuelva a intentarlo en Canales.',
    stillOff:
      'No se ha guardado. La opción «{{option}}» sigue desactivada. Vuelva a intentarlo en Canales.',
    smsNotAllowedOff: 'El envío por SMS sigue desactivado. Necesita permiso para activarlo.',
    smsNotAllowedOn: 'El envío por SMS sigue activado. Necesita permiso para desactivarlo.',
    whatsAppNotAllowedOff: 'WhatsApp sigue desactivado. Necesita permiso para activarlo.',
    whatsAppNotAllowedOn: 'WhatsApp sigue activado. Necesita permiso para desactivarlo.',
    bothNotAllowedOff:
      'El envío por SMS y WhatsApp sigue desactivado. Necesita permiso para activarlo.',
    bothNotAllowedOn:
      'El envío por SMS y WhatsApp sigue activado. Necesita permiso para desactivarlo.',
    noticeOn: '{{message}}: la opción «{{option}}» sigue activada.',
    noticeOff: '{{message}}: la opción «{{option}}» sigue desactivada.',
    previewSaid: 'Vista previa, {{message}}',
    channelsSaid: 'Canales, {{message}}, {{waiting}}',
  },
  fr: {
    remindersLine: 'Rappels avant les échéances',
    beforeLine: 'Pour les invités qui viennent',
    whenLive: 'Activation à la publication.',
    replies7: '7\u00a0jours avant la clôture des réponses',
    follow3: '3\u00a0jours avant la clôture des réponses',
    replies1: '1\u00a0jour avant la clôture des réponses',
    meals7: '7\u00a0jours avant la clôture des choix de menu',
    meals1: '1\u00a0jour avant la clôture des choix de menu',
    requested: 'Rappel demandé',
    dayBefore: 'La veille de l’événement à {{time}}',
    follow14: '14\u00a0jours avant l’événement',
    onlyNotSure: 'Uniquement pour les invités qui ont répondu «\u00a0À confirmer\u00a0»',
    repliesClose: 'Clôture des réponses',
    event: 'L’événement',
    noReplyBy: 'Pas de date limite de réponse',
    setReplyBy: 'Fixer la date limite',
    needsReplyBy: 'Une date limite de réponse est nécessaire pour activer les rappels.',
    noUpcoming: 'Aucun envoi à venir',
    previewHeading: 'Aperçu',
    whenItGoes: 'Quand le message part',
    example: 'Exemple de message',
    exampleNoSend: 'Aucun envoi n’est prévu.',
    exampleNobody: 'Ce message ne serait envoyé à aucun invité.',
    sampleName: '[Nom d’exemple]',
    previewLoading: 'Chargement de l’aperçu…',
    previewFailed: 'L’aperçu n’a pas pu être chargé.',
    channels: 'Canaux',
    rules: 'Règles d’envoi',
    rulesReminders:
      'Les rappels reprennent les canaux de l’invitation que chaque invité peut encore recevoir. Le SMS et WhatsApp s’activent séparément. Si aucun envoi par SMS ou WhatsApp n’est possible, l’e-mail peut prendre le relais.',
    rulesBefore:
      'Les invités qui viennent reçoivent un e-mail si leur adresse le permet. Si l’option d’envoi sur mobile est activée, ils peuvent aussi recevoir un message, même sans adresse e-mail. Il part par WhatsApp si le numéro le permet et si l’invité a donné son accord, ou par SMS si le numéro le permet.',
    rulesReceipts: 'Dans Messages, vous pouvez voir qui a reçu chaque message.',
    whenBefore:
      'L’envoi est prévu la veille de l’événement à {{time}}, dans le fuseau horaire de l’événement. Si un invité confirme après cet envoi et avant le début de l’événement, il reçoit l’e-mail dès qu’il confirme, même le jour de l’événement, si son adresse le permet. S’il peut recevoir un message via l’option payante, celui-ci peut partir entre {{windowStart}} et {{windowEnd}} dans son fuseau horaire, dès que les crédits le permettent. S’il ne peut pas partir avant le début de l’événement, il expire.',
    offReminders: 'Désactiver les rappels de réponse\u00a0?',
    offLead: 'Les envois ci-dessous seront annulés.',
    beforeStays: '«\u00a0Avant de venir\u00a0» restera activé.',
    remindersStay: 'Les rappels de réponse resteront activés.',
    creditsRow: 'Crédits insuffisants pour les messages payants du {{date}}',
    estimates: 'Les estimations couvrent tous les rappels restants.',
    hiddenLinks: 'Les liens privés sont masqués dans cet aperçu.',
    keepOn: 'Laisser activé',
    sentOn: 'Envoyé le {{date}}',
    waiting_one: '{{count, number}} envoi en attente',
    requestedNext_one: '{{count, number}} rappel demandé · {{date}}',
    waiting_other: '{{count, number}} envois en attente',
    requestedNext_other: '{{count, number}} rappels demandés · {{date}}',
    waiting_many: '{{count, number}} d’envois en attente',
    requestedNext_many: '{{count, number}} de rappels demandés · {{date}}',
    noneWaiting: 'Aucun envoi en attente',
    nextOn: 'Prochain envoi le {{date}}',
    notAllowed: 'Votre rôle n’inclut pas l’autorisation nécessaire.',
    eventState: 'L’état de l’événement ne le permet pas.',
    stillOn:
      'Non enregistré. L’option «\u00a0{{option}}\u00a0» reste activée. Réessayez dans Canaux.',
    stillOff:
      'Non enregistré. L’option «\u00a0{{option}}\u00a0» reste désactivée. Réessayez dans Canaux.',
    smsNotAllowedOff:
      'L’envoi par SMS reste désactivé. Vous n’avez pas l’autorisation de l’activer.',
    smsNotAllowedOn:
      'L’envoi par SMS reste activé. Vous n’avez pas l’autorisation de le désactiver.',
    whatsAppNotAllowedOff: 'WhatsApp reste désactivé. Vous n’avez pas l’autorisation de l’activer.',
    whatsAppNotAllowedOn: 'WhatsApp reste activé. Vous n’avez pas l’autorisation de le désactiver.',
    bothNotAllowedOff:
      'L’envoi par SMS et WhatsApp reste désactivé. Vous n’avez pas l’autorisation de l’activer.',
    bothNotAllowedOn:
      'L’envoi par SMS et WhatsApp reste activé. Vous n’avez pas l’autorisation de le désactiver.',
    noticeOn: '{{message}}\u00a0: l’option «\u00a0{{option}}\u00a0» reste activée.',
    noticeOff: '{{message}}\u00a0: l’option «\u00a0{{option}}\u00a0» reste désactivée.',
    previewSaid: 'Aperçu, {{message}}',
    channelsSaid: 'Canaux, {{message}}, {{waiting}}',
  },
  pt: {
    remindersLine: 'Lembretes de prazos',
    beforeLine: 'Para os convidados que vêm',
    whenLive: 'Ativam-se ao publicar o evento.',
    replies7: '7 dias antes do fim do prazo de resposta',
    follow3: '3 dias antes do fim do prazo de resposta',
    replies1: '1 dia antes do fim do prazo de resposta',
    meals7: '7 dias antes do fim do prazo para escolher refeições',
    meals1: '1 dia antes do fim do prazo para escolher refeições',
    requested: 'Lembrete pedido',
    dayBefore: 'Véspera do evento, {{time}}',
    follow14: '14 dias antes do evento',
    onlyNotSure: 'Só para quem respondeu «Por confirmar»',
    repliesClose: 'Fim do prazo de resposta',
    event: 'O evento',
    noReplyBy: 'Sem prazo de resposta',
    setReplyBy: 'Definir prazo de resposta',
    needsReplyBy: 'É preciso um prazo de resposta para ativar os lembretes.',
    noUpcoming: 'Sem próximos envios',
    previewHeading: 'Pré-visualização',
    whenItGoes: 'Quando é enviada',
    example: 'Exemplo de mensagem',
    exampleNoSend: 'Não há nenhum envio previsto.',
    exampleNobody: 'Esta mensagem não seria enviada a nenhum convidado.',
    sampleName: '[Nome de exemplo]',
    previewLoading: 'A carregar a pré-visualização…',
    previewFailed: 'Não foi possível carregar a pré-visualização.',
    channels: 'Canais',
    rules: 'Regras de envio',
    rulesReminders:
      'Os lembretes seguem pelos canais do convite que ainda podem ser usados para cada convidado. O SMS e o WhatsApp são ativados em separado. Se não for possível enviar o lembrete por SMS ou WhatsApp, pode seguir por e-mail, se disponível.',
    rulesBefore:
      'Os convidados que vêm recebem um e-mail se o endereço puder ser usado. Com a opção de envio para o telemóvel ativa, também podem receber uma mensagem, mesmo sem endereço de e-mail. Segue por WhatsApp se o número o permitir e o convidado tiver dado o seu consentimento, ou por SMS se o número o permitir.',
    rulesReceipts: 'Em Mensagens, pode ver a quem chegou cada mensagem.',
    whenBefore:
      'O envio está previsto para a véspera do evento às {{time}}, no fuso horário do evento. Se um convidado confirmar depois desse envio e antes de o evento começar, recebe o e-mail ao confirmar, mesmo no próprio dia, se o endereço puder ser usado. Se puder receber uma mensagem pela opção paga, esta pode seguir entre as {{windowStart}} e as {{windowEnd}} no seu fuso horário, assim que houver créditos suficientes. Se não puder seguir antes de o evento começar, expira.',
    offReminders: 'Desativar os lembretes de resposta?',
    offLead: 'Os envios abaixo serão cancelados.',
    beforeStays: '«Antes de ir» continuará ativado.',
    remindersStay: 'Os lembretes de resposta continuarão ativados.',
    creditsRow: 'Créditos insuficientes para as mensagens pagas de {{date}}',
    estimates: 'As estimativas incluem todos os lembretes pendentes.',
    hiddenLinks: 'As ligações privadas estão ocultas nesta pré-visualização.',
    keepOn: 'Manter ativo',
    sentOn: 'Enviado em {{date}}',
    waiting_one: '{{count, number}} envio pendente',
    requestedNext_one: '{{count, number}} lembrete pedido · {{date}}',
    waiting_other: '{{count, number}} envios pendentes',
    requestedNext_other: '{{count, number}} lembretes pedidos · {{date}}',
    waiting_many: '{{count, number}} de envios pendentes',
    requestedNext_many: '{{count, number}} de lembretes pedidos · {{date}}',
    noneWaiting: 'Não há envios pendentes',
    nextOn: 'Próximo envio: {{date}}',
    notAllowed: 'A sua função não inclui a permissão necessária para isto.',
    eventState: 'O estado do evento não o permite.',
    stillOn: 'Não foi guardado. A opção «{{option}}» continua ativada. Tente novamente em Canais.',
    stillOff:
      'Não foi guardado. A opção «{{option}}» continua desativada. Tente novamente em Canais.',
    smsNotAllowedOff: 'O envio por SMS continua desativado. É necessária permissão para o ativar.',
    smsNotAllowedOn: 'O envio por SMS continua ativado. É necessária permissão para o desativar.',
    whatsAppNotAllowedOff: 'O WhatsApp continua desativado. É necessária permissão para o ativar.',
    whatsAppNotAllowedOn: 'O WhatsApp continua ativado. É necessária permissão para o desativar.',
    bothNotAllowedOff:
      'O envio por SMS e WhatsApp continua desativado. É necessária permissão para o ativar.',
    bothNotAllowedOn:
      'O envio por SMS e WhatsApp continua ativado. É necessária permissão para o desativar.',
    noticeOn: '{{message}}: a opção «{{option}}» continua ativada.',
    noticeOff: '{{message}}: a opção «{{option}}» continua desativada.',
    previewSaid: 'Pré-visualização, {{message}}',
    channelsSaid: 'Canais, {{message}}, {{waiting}}',
  },
} as const;

export const STORY_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = {
  en: { ...STORY.en, ...WHO_WORDS.en },
  es: { ...STORY.es, ...WHO_WORDS.es },
  fr: { ...STORY.fr, ...WHO_WORDS.fr },
  pt: { ...STORY.pt, ...WHO_WORDS.pt },
};

const APP = { en, es, fr, pt } as const;

type Base<Key> = Key extends `${infer Name}_${'one' | 'many' | 'other'}` ? Name : Key;
export type StoryKey = Base<keyof (typeof STORY)['en'] | keyof (typeof WHO_WORDS)['en']>;

/** The words this demo brings. `t` is left for the app's own, so that a key asked of it is one the app has. */
export function story(t: Say, key: StoryKey, values?: Record<string, unknown>): string {
  return t(`automatic.${key}`, values);
}

/** What the API says to a guest: ask it of the guest's own speech, never the host's. */
export function sendWord(t: Say, key: SendKey, values?: Record<string, unknown>): string {
  return t(`send.${key}`, values);
}

export interface Speech {
  language: Language;
  locale: string;
  i18n: i18n;
  t: Say;
}

const wordsOf = (language: Language) => ({
  ...APP[language],
  automatic: STORY_WORDS[language],
  send: SEND_WORDS[language],
});
const made = new Map<Language, Speech>();

/** It holds English beside the language asked for: the frame round these screens asks it for its words in English. */
export function speechIn(language: Language): Speech {
  const known = made.get(language);
  if (known != null) return known;
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: {
      en: { translation: wordsOf('en') },
      [language]: { translation: wordsOf(language) },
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

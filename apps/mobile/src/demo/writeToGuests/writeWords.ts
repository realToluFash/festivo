import { followNumberLocales, followPluralLocales, followValueStops } from '@soirely/domain';
import { type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import { EVENT, type EventFacts } from './writeSample.ts';

export const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

export function languageOf(value: string | undefined): Language {
  return LANGUAGES.find((language) => language === value) ?? 'en';
}

/** The story's words (sc-202234). Every other word here is the app's own, read from its catalogue. */
const STORY = {
  en: {
    write: 'Write to guests',
    by: 'By',
    title: 'Message title',
    titleTooLong: 'Shorten the message title to {{count, number}} characters or fewer.',
    makeLive: 'Make live to message guests',
    filter: 'Filter guests…',
    filterLine: 'By reply, group, invitation or contact details',
    nothingSent: 'Nothing has been sent yet.',
    onPage: 'The message appears on each guest’s page.',
    onPageWith: 'The message appears on each guest’s page, with a notice by {{channels}}.',
    onTheirPage: 'The message appears on their page.',
    onTheirPageWith: 'The message appears on their page, with a notice by {{channels}}.',
    allScope: 'All guests can include guests who are not coming or have not been invited yet.',
    goesOnTheirPage: 'Your message goes on their page.',
    toldOnTheirPage: 'Soirely tells them it is there by {{channels}}.',
    notToldOnTheirPage:
      'Soirely sends no notice. They only see the message if they open their page.',
    theirPageAndEmail: 'Page and email · {{count, number}}',
    theirPageOnly: 'Page only · {{count, number}}',
    pageAndEmail: 'Page and email · {{count, number}}',
    pageOnly: 'Page only · {{count, number}}',
    pageOnlyAlone: 'Page only',
    noAddress: 'No email address, so no email notice goes to {{name}}.',
    total_one: '{{count, number}} guest in total',
    total_other: '{{count, number}} guests in total',
    cannotUndo_one:
      'You have 10 seconds to cancel. After that, sending to {{count, number}} guest cannot be undone.',
    cannotUndo_other:
      'You have 10 seconds to cancel. After that, sending to {{count, number}} guests cannot be undone.',
    sendTo_one: 'Send to {{count, number}} guest',
    sendTo_other: 'Send to {{count, number}} guests',
    people_one: '{{count, number}} person',
    people_other: '{{count, number}} people',
    counting: 'To {{audience}} · {{guestCount}} · Not sent yet',
    countingSaid: 'To {{audience}}. {{guestCount}}. Not sent yet.',
    countedAt: '{{guestCount}} · as of {{time}}',
    countedAtSaid: '{{guestCount}}. Count as of {{time}}.',
    countedOn: '{{guestCount}} · as of {{day}} at {{time}}',
    countedOnSaid: '{{guestCount}}. Count as of {{day}} at {{time}}.',
    recounts: 'The count updates when you reconnect.',
    stillOffline: 'Still offline',
    offlineAt: 'Offline, as of {{time}}',
    offlineOn: 'Offline, as of {{day}} at {{time}}',
    toBand: 'Goes to the offline banner.',
    checksAgain: 'Soirely checks who matches again when the message goes.',
    toSelected_one: 'To {{count, number}} selected guest',
    toSelected_other: 'To {{count, number}} selected guests',
    toMatching: 'To guests matching {{conditions}}',
    bySms: '{{count, number}} of {{total, number}} planned by SMS',
    byWhatsApp: '{{count, number}} of {{total, number}} planned by WhatsApp',
    byBoth: '{{smsCount, number}} planned by SMS · {{whatsAppCount, number}} planned by WhatsApp',
    nobodyYet: 'Nobody will get a notice yet.',
    covers_one: '{{count, number}} credit covers {{coveredNotices}}.',
    covers_other: '{{count, number}} credits cover {{coveredNotices}}.',
    coveredSms_one: '{{count, number}} SMS message',
    coveredSms_other: '{{count, number}} SMS messages',
    coveredWhatsApp_one: '{{count, number}} WhatsApp message',
    coveredWhatsApp_other: '{{count, number}} WhatsApp messages',
    goes: 'Goes {{when}}.',
    firstMessage: 'Something to tell your guests?',
    aLink: 'A link.',
    anEmailAddress: 'An email address.',
    aLongWord: 'A long word.',
    saveChangesTo: 'Save your changes to “{{subject}}”?',
    saveChanges: 'Save your changes?',
    goesEitherWay: 'It goes {{date}} at {{time}} either way.',
    toAll: 'To All guests · {{guestCount}}',
    toNamed: 'To {{audience}} · {{guestCount}}',
    toTicked_one: 'To {{count, number}} selected guest',
    toTicked_other: 'To {{count, number}} selected guests',
    toFiltered_one: 'To {{count, number}} matching guest',
    toFiltered_other: 'To {{count, number}} matching guests',
    toFilter: 'To filtered guests',
    changeOne: 'To {{name}}, change recipient',
    scheduleUnsure: 'We could not confirm whether Soirely scheduled your message.',
    scheduleStillUnsure: 'We still cannot confirm whether Soirely scheduled your message.',
    sendWaiting: 'Waiting for confirmation…',
    sendClosedUnread: 'Your message can no longer be cancelled. We could not load its status.',
  },
  es: {
    write: 'Escribir a los invitados',
    by: 'Por',
    title: 'Título del mensaje',
    titleTooLong: 'Acorte el título del mensaje a {{count, number}} caracteres como máximo.',
    makeLive: 'Publique el evento para escribir a los invitados',
    filter: 'Filtrar invitados…',
    filterLine: 'Por respuesta, grupo, invitación o datos de contacto',
    nothingSent: 'Aún no se ha enviado nada.',
    onPage: 'El mensaje aparece en la página de cada invitado.',
    onPageWith: 'El mensaje aparece en la página de cada invitado, con un aviso por {{channels}}.',
    onTheirPage: 'El mensaje aparece en su página.',
    onTheirPageWith: 'El mensaje aparece en su página, con un aviso por {{channels}}.',
    allScope:
      '«Todos los invitados» puede incluir a personas que no vienen o a las que aún no se ha invitado.',
    goesOnTheirPage: 'El mensaje aparece en su página.',
    toldOnTheirPage: 'Soirely le envía un aviso por {{channels}}.',
    notToldOnTheirPage: 'Soirely no envía ningún aviso. El mensaje solo se ve al abrir su página.',
    theirPageAndEmail: 'En su página y por correo electrónico · {{count, number}}',
    theirPageOnly: 'Solo en su página · {{count, number}}',
    pageAndEmail: 'En su página y por correo electrónico · {{count, number}}',
    pageOnly: 'Solo en su página · {{count, number}}',
    pageOnlyAlone: 'Solo en su página',
    noAddress:
      'Sin dirección de correo electrónico, {{name}} no recibirá un aviso por correo electrónico.',
    total_one: '{{count, number}} invitado en total',
    total_other: '{{count, number}} invitados en total',
    total_many: '{{count, number}} de invitados en total',
    cannotUndo_one:
      'Tiene 10 segundos para cancelar. Pasado ese plazo, el envío a {{count, number}} invitado no se puede deshacer.',
    cannotUndo_other:
      'Tiene 10 segundos para cancelar. Pasado ese plazo, el envío a {{count, number}} invitados no se puede deshacer.',
    cannotUndo_many:
      'Tiene 10 segundos para cancelar. Pasado ese plazo, el envío a {{count, number}} de invitados no se puede deshacer.',
    sendTo_one: 'Enviar a {{count, number}} invitado',
    sendTo_other: 'Enviar a {{count, number}} invitados',
    sendTo_many: 'Enviar a {{count, number}} de invitados',
    people_one: '{{count, number}} persona',
    people_other: '{{count, number}} personas',
    people_many: '{{count, number}} de personas',
    counting: 'Para: {{audience}} · {{guestCount}} · Aún sin enviar',
    countingSaid: 'Para: {{audience}}. {{guestCount}}. Aún sin enviar.',
    countedAt: '{{guestCount}} · actualizado: {{time}}',
    countedAtSaid: '{{guestCount}}. Recuento actualizado a las {{time}}.',
    countedOn: '{{guestCount}} · actualizado: {{day}}, {{time}}',
    countedOnSaid: '{{guestCount}}. Recuento actualizado: {{day}}, {{time}}.',
    recounts: 'El recuento se actualiza al recuperar la conexión.',
    stillOffline: 'Sigue sin conexión',
    offlineAt: 'Sin conexión. Actualizado: {{time}}',
    offlineOn: 'Sin conexión. Actualizado: {{day}}, {{time}}',
    toBand: 'Va al aviso de falta de conexión.',
    checksAgain: 'En el momento del envío, Soirely vuelve a comprobar quién cumple los criterios.',
    toSelected_one: 'Para {{count, number}} invitado seleccionado',
    toSelected_other: 'Para {{count, number}} invitados seleccionados',
    toSelected_many: 'Para {{count, number}} de invitados seleccionados',
    toMatching: 'Para los invitados que cumplen estos criterios: {{conditions}}',
    bySms: '{{count, number}} de {{total, number}} con aviso previsto por SMS',
    byWhatsApp: '{{count, number}} de {{total, number}} con aviso previsto por WhatsApp',
    byBoth:
      '{{smsCount, number}} con aviso previsto por SMS · {{whatsAppCount, number}} con aviso previsto por WhatsApp',
    nobodyYet: 'Nadie recibirá un aviso por ahora.',
    covers_one: '{{count, number}} crédito cubre {{coveredNotices}}.',
    covers_other: '{{count, number}} créditos cubren {{coveredNotices}}.',
    covers_many: '{{count, number}} de créditos cubren {{coveredNotices}}.',
    coveredSms_one: '{{count, number}} SMS',
    coveredSms_other: '{{count, number}} SMS',
    coveredSms_many: '{{count, number}} de SMS',
    coveredWhatsApp_one: '{{count, number}} mensaje de WhatsApp',
    coveredWhatsApp_other: '{{count, number}} mensajes de WhatsApp',
    coveredWhatsApp_many: '{{count, number}} de mensajes de WhatsApp',
    goes: 'Se enviará el {{when}}.',
    firstMessage: '¿Algo que contar a sus invitados?',
    aLink: 'Un enlace.',
    anEmailAddress: 'Una dirección de correo electrónico.',
    aLongWord: 'Una palabra larga.',
    saveChangesTo: '¿Guardar los cambios en «{{subject}}»?',
    saveChanges: '¿Guardar los cambios?',
    goesEitherWay: 'En ambos casos, se enviará el {{date}} a las {{time}}.',
    toAll: 'Para: Todos · {{guestCount}}',
    toNamed: 'Para: {{audience}} · {{guestCount}}',
    toTicked_one: 'Para: {{count, number}} seleccionado',
    toTicked_other: 'Para: {{count, number}} seleccionados',
    toTicked_many: 'Para: {{count, number}} seleccionados',
    toFiltered_one: 'Para {{count, number}} invitado del filtro',
    toFiltered_other: 'Para {{count, number}} invitados del filtro',
    toFiltered_many: 'Para {{count, number}} de invitados del filtro',
    toFilter: 'Para: Invitados con filtro',
    changeOne: 'Para {{name}}, cambiar de destinatario',
    scheduleUnsure: 'No se ha podido confirmar si Soirely ha programado su mensaje.',
    scheduleStillUnsure: 'Aún no se puede confirmar si Soirely ha programado su mensaje.',
    sendWaiting: 'Esperando confirmación…',
    sendClosedUnread: 'Ya no se puede cancelar su mensaje. No se ha podido consultar su estado.',
  },
  fr: {
    write: 'Écrire aux invités',
    by: 'Par',
    title: 'Titre du message',
    titleTooLong: 'Raccourcissez le titre du message à {{count, number}} caractères maximum.',
    makeLive: 'Publiez l’événement pour écrire aux invités',
    filter: 'Filtrer les invités…',
    filterLine: 'Par réponse, groupe, invitation ou coordonnées',
    nothingSent: 'Rien n’a encore été envoyé.',
    onPage: 'Le message s’affiche sur la page de chaque invité.',
    onPageWith:
      'Le message s’affiche sur la page de chaque invité, avec une notification par {{channels}}.',
    onTheirPage: 'Le message s’affiche sur sa page.',
    onTheirPageWith: 'Le message s’affiche sur sa page, avec une notification par {{channels}}.',
    allScope:
      '«\u00a0Tous les invités\u00a0» peut inclure des personnes qui ne viennent pas ou qui n’ont pas encore été invitées.',
    goesOnTheirPage: 'Votre message s’affiche sur sa page.',
    toldOnTheirPage: 'Soirely l’en informe par {{channels}}.',
    notToldOnTheirPage:
      'Soirely n’envoie aucune notification. Le message ne s’affiche que si la personne ouvre sa page.',
    theirPageAndEmail: 'Sur sa page et par e-mail · {{count, number}}',
    theirPageOnly: 'Uniquement sur sa page · {{count, number}}',
    pageAndEmail: 'Sur leur page et par e-mail · {{count, number}}',
    pageOnly: 'Uniquement sur leur page · {{count, number}}',
    pageOnlyAlone: 'Uniquement sur leur page',
    noAddress: 'Sans adresse e-mail, {{name}} ne recevra pas de notification par e-mail.',
    total_one: '{{count, number}} invité au total',
    total_other: '{{count, number}} invités au total',
    total_many: '{{count, number}} d’invités au total',
    cannotUndo_one:
      'Vous avez 10 secondes pour annuler. Passé ce délai, l’envoi à {{count, number}} invité ne pourra plus être annulé.',
    cannotUndo_other:
      'Vous avez 10 secondes pour annuler. Passé ce délai, l’envoi à {{count, number}} invités ne pourra plus être annulé.',
    cannotUndo_many:
      'Vous avez 10 secondes pour annuler. Passé ce délai, l’envoi à {{count, number}} d’invités ne pourra plus être annulé.',
    sendTo_one: 'Envoyer à {{count, number}} invité',
    sendTo_other: 'Envoyer à {{count, number}} invités',
    sendTo_many: 'Envoyer à {{count, number}} d’invités',
    people_one: '{{count, number}} personne',
    people_other: '{{count, number}} personnes',
    people_many: '{{count, number}} de personnes',
    counting: 'À\u00a0: {{audience}} · {{guestCount}} · Pas encore envoyé',
    countingSaid: 'À\u00a0: {{audience}}. {{guestCount}}. Pas encore envoyé.',
    countedAt: '{{guestCount}} · mis à jour à {{time}}',
    countedAtSaid: '{{guestCount}}. Décompte mis à jour à {{time}}.',
    countedOn: '{{guestCount}} · mis à jour le {{day}} à {{time}}',
    countedOnSaid: '{{guestCount}}. Décompte mis à jour le {{day}} à {{time}}.',
    recounts: 'Le décompte s’actualise au retour de la connexion.',
    stillOffline: 'Toujours hors ligne',
    offlineAt: 'Hors ligne, mis à jour à {{time}}',
    offlineOn: 'Hors ligne, mis à jour le {{day}} à {{time}}',
    toBand: 'Accède au bandeau hors ligne.',
    checksAgain:
      'Au moment de l’envoi, Soirely vérifie à nouveau quels invités correspondent aux critères.',
    toSelected_one: 'À {{count, number}} invité sélectionné',
    toSelected_other: 'À {{count, number}} invités sélectionnés',
    toSelected_many: 'À {{count, number}} d’invités sélectionnés',
    toMatching: 'Aux invités qui répondent aux critères suivants\u00a0: {{conditions}}',
    bySms: '{{count, number}} sur {{total, number}} avec notification prévue par SMS',
    byWhatsApp: '{{count, number}} sur {{total, number}} avec notification prévue par WhatsApp',
    byBoth:
      '{{smsCount, number}} avec notification prévue par SMS · {{whatsAppCount, number}} avec notification prévue par WhatsApp',
    nobodyYet: 'Personne ne recevra de notification pour le moment.',
    covers_one: '{{count, number}} crédit couvre {{coveredNotices}}.',
    covers_other: '{{count, number}} crédits couvrent {{coveredNotices}}.',
    covers_many: '{{count, number}} de crédits couvrent {{coveredNotices}}.',
    coveredSms_one: '{{count, number}} SMS',
    coveredSms_other: '{{count, number}} SMS',
    coveredSms_many: '{{count, number}} de SMS',
    coveredWhatsApp_one: '{{count, number}} message WhatsApp',
    coveredWhatsApp_other: '{{count, number}} messages WhatsApp',
    coveredWhatsApp_many: '{{count, number}} de messages WhatsApp',
    goes: 'Envoi prévu le {{when}}.',
    firstMessage: 'Un message pour vos invités\u00a0?',
    aLink: 'Un lien.',
    anEmailAddress: 'Une adresse e-mail.',
    aLongWord: 'Un mot long.',
    saveChangesTo: 'Enregistrer les modifications du message «\u00a0{{subject}}\u00a0»\u00a0?',
    saveChanges: 'Enregistrer les modifications\u00a0?',
    goesEitherWay: 'Dans les deux cas, l’envoi reste prévu le {{date}} à {{time}}.',
    toAll: 'À\u00a0: Tous · {{guestCount}}',
    toNamed: 'À\u00a0: {{audience}} · {{guestCount}}',
    toTicked_one: 'À {{count, number}} invité sélectionné',
    toTicked_other: 'À {{count, number}} invités sélectionnés',
    toTicked_many: 'À {{count, number}} d’invités sélectionnés',
    toFiltered_one: 'À {{count, number}} invité filtré',
    toFiltered_other: 'À {{count, number}} invités filtrés',
    toFiltered_many: 'À {{count, number}} d’invités filtrés',
    toFilter: 'À\u00a0: Invités filtrés',
    changeOne: 'À {{name}}, modifier le destinataire',
    scheduleUnsure: 'Nous n’avons pas pu vérifier si Soirely a programmé votre message.',
    scheduleStillUnsure: 'Nous ne savons toujours pas si Soirely a programmé votre message.',
    sendWaiting: 'En attente de confirmation…',
    sendClosedUnread:
      'Votre message ne peut plus être annulé. Nous n’avons pas pu consulter son statut.',
  },
  pt: {
    write: 'Escrever aos convidados',
    by: 'Por',
    title: 'Título da mensagem',
    titleTooLong: 'Encurte o título da mensagem para um máximo de {{count, number}} caracteres.',
    makeLive: 'Publique o evento para escrever aos convidados',
    filter: 'Filtrar convidados…',
    filterLine: 'Por resposta, grupo, convite ou dados de contacto',
    nothingSent: 'Ainda não foi enviado nada.',
    onPage: 'A mensagem aparece na página de cada convidado.',
    onPageWith: 'A mensagem aparece na página de cada convidado, com um aviso por {{channels}}.',
    onTheirPage: 'A mensagem aparece na sua página.',
    onTheirPageWith: 'A mensagem aparece na sua página, com um aviso por {{channels}}.',
    allScope:
      '«Todos os convidados» pode incluir pessoas que não vêm ou que ainda não foram convidadas.',
    goesOnTheirPage: 'A mensagem aparece na sua página.',
    toldOnTheirPage: 'A Soirely envia-lhe um aviso por {{channels}}.',
    notToldOnTheirPage:
      'A Soirely não envia nenhum aviso. A mensagem só fica visível ao abrir a sua página.',
    theirPageAndEmail: 'Na sua página e por e-mail · {{count, number}}',
    theirPageOnly: 'Só na sua página · {{count, number}}',
    pageAndEmail: 'Na página de cada um e por e-mail · {{count, number}}',
    pageOnly: 'Só na página de cada um · {{count, number}}',
    pageOnlyAlone: 'Só na página de cada um',
    noAddress: 'Sem endereço de e-mail, {{name}} não receberá um aviso por e-mail.',
    total_one: '{{count, number}} convidado no total',
    total_other: '{{count, number}} convidados no total',
    total_many: '{{count, number}} de convidados no total',
    cannotUndo_one:
      'Tem 10 segundos para cancelar. Após esse prazo, o envio a {{count, number}} convidado não pode ser anulado.',
    cannotUndo_other:
      'Tem 10 segundos para cancelar. Após esse prazo, o envio a {{count, number}} convidados não pode ser anulado.',
    cannotUndo_many:
      'Tem 10 segundos para cancelar. Após esse prazo, o envio a {{count, number}} de convidados não pode ser anulado.',
    sendTo_one: 'Enviar a {{count, number}} convidado',
    sendTo_other: 'Enviar a {{count, number}} convidados',
    sendTo_many: 'Enviar a {{count, number}} de convidados',
    people_one: '{{count, number}} pessoa',
    people_other: '{{count, number}} pessoas',
    people_many: '{{count, number}} de pessoas',
    counting: 'Para: {{audience}} · {{guestCount}} · Ainda por enviar',
    countingSaid: 'Para: {{audience}}. {{guestCount}}. Ainda por enviar.',
    countedAt: '{{guestCount}} · atualizado: {{time}}',
    countedAtSaid: '{{guestCount}}. Contagem atualizada às {{time}}.',
    countedOn: '{{guestCount}} · atualizado: {{day}}, {{time}}',
    countedOnSaid: '{{guestCount}}. Contagem atualizada: {{day}}, {{time}}.',
    recounts: 'A contagem é atualizada quando a ligação é restabelecida.',
    stillOffline: 'Continua sem ligação',
    offlineAt: 'Sem ligação. Atualizado: {{time}}',
    offlineOn: 'Sem ligação. Atualizado: {{day}}, {{time}}',
    toBand: 'Vai para o aviso de falta de ligação.',
    checksAgain: 'No momento do envio, a Soirely volta a verificar quem cumpre os critérios.',
    toSelected_one: 'Para {{count, number}} convidado selecionado',
    toSelected_other: 'Para {{count, number}} convidados selecionados',
    toSelected_many: 'Para {{count, number}} de convidados selecionados',
    toMatching: 'Para os convidados que cumprem estes critérios: {{conditions}}',
    bySms: '{{count, number}} de {{total, number}} com aviso previsto por SMS',
    byWhatsApp: '{{count, number}} de {{total, number}} com aviso previsto por WhatsApp',
    byBoth:
      '{{smsCount, number}} com aviso previsto por SMS · {{whatsAppCount, number}} com aviso previsto por WhatsApp',
    nobodyYet: 'Por agora, ninguém receberá um aviso.',
    covers_one: '{{count, number}} crédito cobre {{coveredNotices}}.',
    covers_other: '{{count, number}} créditos cobrem {{coveredNotices}}.',
    covers_many: '{{count, number}} de créditos cobrem {{coveredNotices}}.',
    coveredSms_one: '{{count, number}} SMS',
    coveredSms_other: '{{count, number}} SMS',
    coveredSms_many: '{{count, number}} de SMS',
    coveredWhatsApp_one: '{{count, number}} mensagem de WhatsApp',
    coveredWhatsApp_other: '{{count, number}} mensagens de WhatsApp',
    coveredWhatsApp_many: '{{count, number}} de mensagens de WhatsApp',
    goes: 'Envio previsto para {{when}}.',
    firstMessage: 'Algo a partilhar com os convidados?',
    aLink: 'Uma ligação.',
    anEmailAddress: 'Um endereço de e-mail.',
    aLongWord: 'Uma palavra comprida.',
    saveChangesTo: 'Guardar as alterações à mensagem «{{subject}}»?',
    saveChanges: 'Guardar as alterações?',
    goesEitherWay: 'Em ambos os casos, o envio mantém-se agendado para {{date}} às {{time}}.',
    toAll: 'Para: Todos · {{guestCount}}',
    toNamed: 'Para: {{audience}} · {{guestCount}}',
    toTicked_one: 'Para: {{count, number}} selecionado',
    toTicked_other: 'Para: {{count, number}} selecionados',
    toTicked_many: 'Para: {{count, number}} selecionados',
    toFiltered_one: 'Para {{count, number}} convidado do filtro',
    toFiltered_other: 'Para {{count, number}} convidados do filtro',
    toFiltered_many: 'Para {{count, number}} de convidados do filtro',
    toFilter: 'Para: Convidados com filtro',
    changeOne: 'Para {{name}}, alterar o destinatário',
    scheduleUnsure: 'Não foi possível confirmar se a Soirely agendou a sua mensagem.',
    scheduleStillUnsure: 'Ainda não se sabe se a Soirely agendou a sua mensagem.',
    sendWaiting: 'A aguardar confirmação…',
    sendClosedUnread:
      'Já não é possível cancelar a sua mensagem. Não foi possível consultar o seu estado.',
  },
} as const;

/** The email a guest gets, in their own language: the API's words, which the app's catalogue does not hold. */
const NOTICE = {
  en: {
    subject: '{{event}}: a message from {{hosts}}',
    dear: 'Dear {{greeting}},',
    body: '{{hosts}} sent you a message about {{event}}. It is on your page.',
    button: 'Read it on your page',
  },
  es: {
    subject: '{{event}}: un mensaje de {{hosts}}',
    dear: 'Hola, {{greeting}}:',
    body: 'Tiene un mensaje de {{hosts}} sobre el evento {{event}}. Está en su página.',
    button: 'Leerlo en su página',
  },
  fr: {
    subject: '{{event}}\u00a0: un message signé {{hosts}}',
    dear: 'Bonjour {{greeting}},',
    body: 'Vous avez reçu un message envoyé par {{hosts}} au sujet de l’événement {{event}}. Il vous attend sur votre page.',
    button: 'Le lire sur votre page',
  },
  pt: {
    subject: '{{event}}: uma mensagem de {{hosts}}',
    dear: 'Olá, {{greeting}},',
    body: 'Recebeu uma mensagem da parte de {{hosts}} sobre o evento {{event}}. Está na sua página.',
    button: 'Ler na sua página',
  },
} as const;

export const STORY_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = STORY;
export const NOTICE_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = NOTICE;

const APP = { en, es, fr, pt };

export type Say = (key: string, values?: Record<string, unknown>) => string;

type WithoutForm<Key> = Key extends `${infer Base}_${'one' | 'other' | 'many'}` ? Base : Key;

/** The story's words and the email's have lookups of their own: `t` is for words the app already has. */
export function story(
  t: Say,
  key: WithoutForm<keyof typeof STORY.en>,
  values?: Record<string, unknown>,
): string {
  return t(`writing.${key}`, values);
}

export function noticeWord(
  t: Say,
  key: keyof typeof NOTICE.en,
  values?: Record<string, unknown>,
): string {
  return t(`notice.${key}`, values);
}

export interface Speech {
  language: Language;
  locale: string;
  i18n: i18n;
  t: Say;
  event: EventFacts;
}

const made = new Map<Language, Speech>();

/** An instance of its own, so that the demo can be read in a language the device is not in. */
export function speechIn(language: Language, event: EventFacts = EVENT): Speech {
  const speech = made.get(language) ?? begun(language);

  return event === speech.event ? speech : { ...speech, event };
}

function begun(language: Language): Speech {
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: {
      [language]: {
        translation: { ...APP[language], writing: STORY[language], notice: NOTICE[language] },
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
    event: EVENT,
  };
  made.set(language, speech);

  return speech;
}

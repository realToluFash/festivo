import { GREET_AS_MAXIMUM, GUEST_NAME_MAXIMUM, type Problem } from '@soirely/domain';

import type { Base, Language, Say } from '../addingGuests/addingGuestsWords.ts';

const FORM = {
  en: {
    who: 'Who',
    contact: 'Contact',
    companion: 'Companion',
    paste: 'Paste',
    nameEnough: 'A full name is enough.',
    sendsNothing: 'Adding a guest sends no message or invitation.',
    nameTip: 'Help with the full name',
    allergiesFirst: 'Allergies show first on every list.',
    showAll: 'Show all {{count, number}}',
    showFewer: 'Show fewer',
    unnamed: 'Companion with no name yet',
    unnamedNth: 'Companion with no name yet · {{nth, number}}',
    companionMayBeBlank: 'Leave blank if you do not know the name yet.',
    removedNamed: '{{name}} removed.',
    removedUnnamed: 'Companion removed.',
    missing_one: '{{count, number}} required field is missing',
    missing_other: '{{count, number}} required fields are missing',
    alsoFix: 'Also fix: {{fields, list}}.',
    offlineDetail: 'Your details are kept in this form. Tap ‘Add’ when you are back online.',
    added_one: 'Added {{name}} and {{count, number}} companion.',
    added_other: 'Added {{name}} and {{count, number}} companions.',
    checking: 'Checking whether {{name}} was added…',
    retrying: 'Retrying the save for {{name}}…',
    kept: 'Your details are kept here.',
    unknownTitle: 'Could not confirm whether {{name}} was added',
    unknownLine:
      'Your details are kept here. Check again before starting a new entry for this guest.',
    checkAgain: 'Check again',
    retrySave: 'Retry save',
    retrySaid: 'Retry save',
    retryLine:
      'Retry save uses the same details. If the guest was already added, they will not be added again.',
    whatYouSent: 'What you sent',
    leaveTitle: 'Leave before confirming the save?',
    leaveLine: 'Soirely could not confirm whether {{name}} was added. You can stay to check again.',
    stay: 'Stay',
    leave: 'Leave',
    leftAlone: '{{name}} · Sent at {{time}}',
    leftWith_one: '{{name}} and {{count, number}} companion · Sent at {{time}}',
    leftWith_other: '{{name}} and {{count, number}} companions · Sent at {{time}}',
    notAdded: '{{name}} was not added.',
    nothingSaved: 'Sent at {{time}}. Nothing was saved.',
    namelessAlone: 'Add guest · No companions · Sent at {{time}}',
    namelessWith_one: 'Add guest · {{count, number}} companion · Sent at {{time}}',
    namelessWith_other: 'Add guest · {{count, number}} companions · Sent at {{time}}',
    namelessNotAdded: 'The guest was not added.',
    namelessNothingSaved: 'Nothing was saved.',
    namelessAloneSaid: '{{action}}, Add guest, no companions, sent at {{time}}',
    namelessWithSaid_one: '{{action}}, Add guest, {{count, number}} companion, sent at {{time}}',
    namelessWithSaid_other: '{{action}}, Add guest, {{count, number}} companions, sent at {{time}}',
    leftAloneSaid: '{{action}}, {{name}}, sent at {{time}}',
    leftWithSaid_one: '{{action}}, {{name}} and {{count, number}} companion, sent at {{time}}',
    leftWithSaid_other: '{{action}}, {{name}} and {{count, number}} companions, sent at {{time}}',
    show: 'Show on guest list',
    showSaid: 'Show {{name}} on the guest list',
  },
  es: {
    nameEnough: 'Basta con el nombre completo.',
    sendsNothing: 'Al añadir a un invitado, no se envían mensajes ni invitaciones.',
    companionMayBeBlank: 'Si aún no sabe el nombre, déjelo en blanco.',
    removedNamed: 'Se ha quitado a {{name}}.',
    removedUnnamed: 'Se ha quitado un acompañante.',
    offlineDetail:
      'Sus datos siguen en este formulario. Toque «Añadir» cuando vuelva a tener conexión.',
    added_one: 'Se ha añadido a {{name}} y a {{count, number}} acompañante.',
    added_other: 'Se ha añadido a {{name}} y a {{count, number}} acompañantes.',
    added_many: 'Se ha añadido a {{name}} y a {{count, number}} de acompañantes.',
    who: 'Quién',
    contact: 'Contacto',
    companion: 'Acompañante',
    paste: 'Pegar',
    nameTip: 'Ayuda sobre el nombre completo',
    allergiesFirst: 'Las alergias aparecen primero en todas las listas.',
    showAll: 'Ver los {{count, number}}',
    showFewer: 'Ver menos',
    unnamed: 'Acompañante sin nombre',
    unnamedNth: 'Acompañante sin nombre · {{nth, number}}',
    missing_one: 'Falta {{count, number}} campo obligatorio',
    missing_other: 'Faltan {{count, number}} campos obligatorios',
    missing_many: 'Faltan {{count, number}} campos obligatorios',
    alsoFix: 'Corrija también: {{fields, list}}.',
    checking: 'Comprobando si se ha añadido a {{name}}…',
    retrying: 'Volviendo a intentar guardar los datos de {{name}}…',
    kept: 'Los datos se conservan aquí.',
    unknownTitle: 'No se ha podido confirmar si se añadió a {{name}}',
    unknownLine:
      'Los datos se conservan aquí. Vuelva a comprobar el resultado antes de crear otra ficha para esta persona.',
    checkAgain: 'Comprobar de nuevo',
    retrySave: 'Volver a guardar',
    retrySaid: 'Volver a guardar',
    retryLine:
      'Al volver a guardar, se usan los mismos datos. Si ya se añadió a esta persona, no se añadirá otra vez.',
    whatYouSent: 'Datos enviados',
    leaveTitle: '¿Salir antes de confirmar que se ha guardado?',
    leaveLine:
      'Soirely no ha podido confirmar si se añadió a {{name}}. Puede quedarse para volver a comprobarlo.',
    stay: 'Quedarse',
    leave: 'Salir',
    leftAlone: '{{name}} · Envío a las {{time}}',
    leftWith_one: '{{name}} y {{count, number}} acompañante · Envío a las {{time}}',
    leftWith_other: '{{name}} y {{count, number}} acompañantes · Envío a las {{time}}',
    leftWith_many: '{{name}} y {{count, number}} de acompañantes · Envío a las {{time}}',
    notAdded: 'No se ha añadido a {{name}}.',
    nothingSaved: 'Envío a las {{time}}. No se ha guardado nada.',
    namelessAlone: 'Añadir invitado · Sin acompañantes · Envío a las {{time}}',
    namelessWith_one: 'Añadir invitado · {{count, number}} acompañante · Envío a las {{time}}',
    namelessWith_other: 'Añadir invitado · {{count, number}} acompañantes · Envío a las {{time}}',
    namelessWith_many: 'Añadir invitado · {{count, number}} de acompañantes · Envío a las {{time}}',
    namelessNotAdded: 'No se ha añadido a nadie.',
    namelessNothingSaved: 'No se ha guardado nada.',
    namelessAloneSaid: '{{action}}, Añadir invitado, sin acompañantes, envío a las {{time}}',
    namelessWithSaid_one:
      '{{action}}, Añadir invitado, {{count, number}} acompañante, envío a las {{time}}',
    namelessWithSaid_other:
      '{{action}}, Añadir invitado, {{count, number}} acompañantes, envío a las {{time}}',
    namelessWithSaid_many:
      '{{action}}, Añadir invitado, {{count, number}} de acompañantes, envío a las {{time}}',
    leftAloneSaid: '{{action}}, {{name}}, envío a las {{time}}',
    leftWithSaid_one: '{{action}}, {{name}} y {{count, number}} acompañante, envío a las {{time}}',
    leftWithSaid_other:
      '{{action}}, {{name}} y {{count, number}} acompañantes, envío a las {{time}}',
    leftWithSaid_many:
      '{{action}}, {{name}} y {{count, number}} de acompañantes, envío a las {{time}}',
    show: 'Ver en la lista',
    showSaid: 'Ver a {{name}} en la lista',
  },
  fr: {
    nameEnough: 'Le nom complet suffit.',
    sendsNothing: 'L’ajout n’envoie ni message ni invitation.',
    companionMayBeBlank: 'Nom encore inconnu\u00a0? Laissez le champ vide.',
    removedNamed: 'Vous avez retiré {{name}}.',
    removedUnnamed: 'Vous avez retiré un accompagnant.',
    offlineDetail:
      'Vos informations restent dans ce formulaire. Touchez «\u00a0Ajouter\u00a0» une fois la connexion rétablie.',
    added_one: 'Vous avez ajouté {{name}} et {{count, number}} accompagnant.',
    added_other: 'Vous avez ajouté {{name}} et {{count, number}} accompagnants.',
    added_many: 'Vous avez ajouté {{name}} et {{count, number}} d’accompagnants.',
    who: 'Identité',
    contact: 'Coordonnées',
    companion: 'Accompagnant',
    paste: 'Coller',
    nameTip: 'Aide sur le nom complet',
    allergiesFirst: 'Les allergies apparaissent en premier sur chaque liste.',
    showAll: 'Voir les {{count, number}}',
    showFewer: 'Afficher moins',
    unnamed: 'Accompagnant sans nom',
    unnamedNth: 'Accompagnant sans nom · {{nth, number}}',
    missing_one: 'Il manque {{count, number}} champ obligatoire',
    missing_other: 'Il manque {{count, number}} champs obligatoires',
    missing_many: 'Il manque {{count, number}} champs obligatoires',
    alsoFix: 'Corrigez aussi\u00a0: {{fields, list}}.',
    checking: 'Nous vérifions si l’ajout a abouti pour {{name}}…',
    retrying: 'Nouvelle tentative d’enregistrement pour {{name}}…',
    kept: 'Les informations saisies restent ici.',
    unknownTitle: 'Impossible de confirmer l’ajout pour {{name}}',
    unknownLine:
      'Les informations saisies restent ici. Vérifiez à nouveau avant de créer une autre fiche pour cette personne.',
    checkAgain: 'Vérifier à nouveau',
    retrySave: 'Réessayer',
    retrySaid: 'Réessayer l’enregistrement',
    retryLine:
      'Si vous réessayez, les mêmes informations seront utilisées. Si cet envoi a déjà ajouté la personne à la liste, elle ne sera pas ajoutée une seconde fois.',
    whatYouSent: 'Informations envoyées',
    leaveTitle: 'Quitter avant la confirmation de l’enregistrement\u00a0?',
    leaveLine:
      'Soirely n’a pas pu confirmer l’ajout pour {{name}}. Vous pouvez rester pour vérifier à nouveau.',
    stay: 'Rester',
    leave: 'Quitter',
    leftAlone: '{{name}} · Envoi à {{time}}',
    leftWith_one: '{{name}} et {{count, number}} accompagnant · Envoi à {{time}}',
    leftWith_other: '{{name}} et {{count, number}} accompagnants · Envoi à {{time}}',
    leftWith_many: '{{name}} et {{count, number}} d’accompagnants · Envoi à {{time}}',
    notAdded: 'Ajout non effectué pour {{name}}.',
    nothingSaved: 'Envoi à {{time}}. Rien n’a été enregistré.',
    namelessAlone: 'Ajouter un invité · Sans accompagnant · Envoi à {{time}}',
    namelessWith_one: 'Ajouter un invité · {{count, number}} accompagnant · Envoi à {{time}}',
    namelessWith_other: 'Ajouter un invité · {{count, number}} accompagnants · Envoi à {{time}}',
    namelessWith_many: 'Ajouter un invité · {{count, number}} d’accompagnants · Envoi à {{time}}',
    namelessNotAdded: 'L’ajout n’a pas abouti.',
    namelessNothingSaved: 'Rien n’a été enregistré.',
    namelessAloneSaid: '{{action}}, Ajouter un invité, sans accompagnant, envoi à {{time}}',
    namelessWithSaid_one:
      '{{action}}, Ajouter un invité, {{count, number}} accompagnant, envoi à {{time}}',
    namelessWithSaid_other:
      '{{action}}, Ajouter un invité, {{count, number}} accompagnants, envoi à {{time}}',
    namelessWithSaid_many:
      '{{action}}, Ajouter un invité, {{count, number}} d’accompagnants, envoi à {{time}}',
    leftAloneSaid: '{{action}}, {{name}}, envoi à {{time}}',
    leftWithSaid_one: '{{action}}, {{name}} et {{count, number}} accompagnant, envoi à {{time}}',
    leftWithSaid_other: '{{action}}, {{name}} et {{count, number}} accompagnants, envoi à {{time}}',
    leftWithSaid_many:
      '{{action}}, {{name}} et {{count, number}} d’accompagnants, envoi à {{time}}',
    show: 'Voir dans la liste',
    showSaid: 'Voir {{name}} dans la liste',
  },
  pt: {
    nameEnough: 'Basta o nome completo.',
    sendsNothing: 'Ao adicionar um convidado, não são enviadas mensagens nem convites.',
    companionMayBeBlank: 'Se ainda não souber o nome, deixe em branco.',
    removedNamed: 'Removeu {{name}}.',
    removedUnnamed: 'Removeu um acompanhante.',
    offlineDetail:
      'Os dados ficam neste formulário. Toque em «Adicionar» quando voltar a ter ligação.',
    added_one: 'Adicionou {{name}} e {{count, number}} acompanhante.',
    added_other: 'Adicionou {{name}} e {{count, number}} acompanhantes.',
    added_many: 'Adicionou {{name}} e {{count, number}} de acompanhantes.',
    who: 'Identificação',
    contact: 'Contacto',
    companion: 'Acompanhante',
    paste: 'Colar',
    nameTip: 'Ajuda sobre o nome completo',
    allergiesFirst: 'As alergias aparecem primeiro em todas as listas.',
    showAll: 'Ver os {{count, number}}',
    showFewer: 'Ver menos',
    unnamed: 'Acompanhante sem nome',
    unnamedNth: 'Acompanhante sem nome · {{nth, number}}',
    missing_one: 'Falta preencher {{count, number}} campo obrigatório',
    missing_other: 'Falta preencher {{count, number}} campos obrigatórios',
    missing_many: 'Falta preencher {{count, number}} campos obrigatórios',
    alsoFix: 'Corrija também: {{fields, list}}.',
    checking: 'A verificar se a adição de {{name}} foi concluída…',
    retrying: 'A tentar guardar de novo os dados de {{name}}…',
    kept: 'Os dados introduzidos ficam aqui.',
    unknownTitle: 'Não foi possível confirmar a adição de {{name}}',
    unknownLine:
      'Os dados introduzidos ficam aqui. Volte a verificar o resultado antes de criar outra ficha para esta pessoa.',
    checkAgain: 'Verificar de novo',
    retrySave: 'Voltar a guardar',
    retrySaid: 'Voltar a guardar',
    retryLine:
      'A nova tentativa usa os mesmos dados. Se esta submissão já tiver adicionado a pessoa à lista, não será criada uma segunda entrada.',
    whatYouSent: 'Dados enviados',
    leaveTitle: 'Sair antes de confirmar que os dados foram guardados?',
    leaveLine:
      'A Soirely não conseguiu confirmar a adição de {{name}}. Pode ficar para voltar a verificar.',
    stay: 'Ficar',
    leave: 'Sair',
    leftAlone: '{{name}} · Envio às {{time}}',
    leftWith_one: '{{name}} e {{count, number}} acompanhante · Envio às {{time}}',
    leftWith_other: '{{name}} e {{count, number}} acompanhantes · Envio às {{time}}',
    leftWith_many: '{{name}} e {{count, number}} de acompanhantes · Envio às {{time}}',
    notAdded: 'Não foi possível adicionar {{name}}.',
    nothingSaved: 'Envio às {{time}}. Nada foi guardado.',
    namelessAlone: 'Adicionar convidado · Sem acompanhantes · Hora de envio: {{time}}',
    namelessWith_one:
      'Adicionar convidado · {{count, number}} acompanhante · Hora de envio: {{time}}',
    namelessWith_other:
      'Adicionar convidado · {{count, number}} acompanhantes · Hora de envio: {{time}}',
    namelessWith_many:
      'Adicionar convidado · {{count, number}} de acompanhantes · Hora de envio: {{time}}',
    namelessNotAdded: 'Não foi adicionado ninguém.',
    namelessNothingSaved: 'Nada foi guardado.',
    namelessAloneSaid:
      '{{action}}, Adicionar convidado, sem acompanhantes, hora de envio: {{time}}',
    namelessWithSaid_one:
      '{{action}}, Adicionar convidado, {{count, number}} acompanhante, hora de envio: {{time}}',
    namelessWithSaid_other:
      '{{action}}, Adicionar convidado, {{count, number}} acompanhantes, hora de envio: {{time}}',
    namelessWithSaid_many:
      '{{action}}, Adicionar convidado, {{count, number}} de acompanhantes, hora de envio: {{time}}',
    leftAloneSaid: '{{action}}, {{name}}, envio às {{time}}',
    leftWithSaid_one: '{{action}}, {{name}} e {{count, number}} acompanhante, envio às {{time}}',
    leftWithSaid_other: '{{action}}, {{name}} e {{count, number}} acompanhantes, envio às {{time}}',
    leftWithSaid_many:
      '{{action}}, {{name}} e {{count, number}} de acompanhantes, envio às {{time}}',
    show: 'Ver na lista',
    showSaid: 'Ver {{name}} na lista',
  },
} as const;

export const SETTLED = FORM;

export const FORM_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = {
  en: FORM.en,
  es: FORM.es,
  fr: FORM.fr,
  pt: FORM.pt,
};

export function formSays(
  t: Say,
  key: Base<keyof (typeof FORM)['en']>,
  values?: Record<string, unknown>,
): string {
  return t(`form.${key}`, values);
}

/** The app's label without the "1 of 3" it ends in, which this form does not count. */
export function companionNameLabel(t: Say): string {
  return t('guestList.companionName', { nth: 1, total: 1 }).split(',')[0] ?? '';
}

export function addedLine(t: Say, name: string, companions: number): string {
  return companions === 0
    ? t('guestList.justAdded', { name })
    : formSays(t, 'added', { name, count: companions });
}

/** Whose save nobody confirmed, and when it was sent. */
/** One guest's save. It has no name once the app no longer holds it, and is then called by the way it was made. */
export interface SentGuest {
  name: string | null;
  companions: number;
  time: string;
}

export function sentLine(t: Say, { name, companions: count, time }: SentGuest): string {
  if (name == null)
    return formSays(t, count === 0 ? 'namelessAlone' : 'namelessWith', { count, time });

  return formSays(t, count === 0 ? 'leftAlone' : 'leftWith', { name, count, time });
}

/** The same, after the word of the button that is for it. */
export function sentSaid(
  t: Say,
  action: string,
  { name, companions: count, time }: SentGuest,
): string {
  if (name == null)
    return formSays(t, count === 0 ? 'namelessAloneSaid' : 'namelessWithSaid', {
      action,
      count,
      time,
    });

  return formSays(t, count === 0 ? 'leftAloneSaid' : 'leftWithSaid', {
    action,
    name,
    count,
    time,
  });
}

export function removedLine(t: Say, name: string): string {
  return name.trim() === ''
    ? formSays(t, 'removedUnnamed')
    : formSays(t, 'removedNamed', { name: name.trim() });
}

export function discardLine(t: Say, name: string): string {
  return name.trim() === ''
    ? t('eventEdit.discardLine')
    : t('guestList.discardLine', { name: name.trim() });
}

/** The catalogue's one line, as the two the notice stands them on. */
export function toFixWords(t: Say, count: number): { title: string; body: string } {
  const [title = '', body = ''] = t('guestNeeds.toFix', { count }).split(/\.\s+/u);

  return { title, body };
}

/** `country` is its name in the language shown. */
export function problemLine(t: Say, problem: Problem, country: string): string {
  if (typeof problem === 'object') return problem.refused;
  if (problem === 'blank') return t('guestList.blankName');
  if (problem === 'tooLong') return t('guestList.nameTooLong', { most: GUEST_NAME_MAXIMUM });
  if (problem === 'greetAsTooLong')
    return t('guestList.greetAsTooLong', { count: GREET_AS_MAXIMUM });
  if (problem === 'emailShape') return t('forms.emailShape');
  if (problem === 'noCountry') return t('forms.countryBlank');

  return t(problem === 'phoneTooShort' ? 'verifyPhone.tooShort' : 'verifyPhone.tooLong', {
    country,
  });
}

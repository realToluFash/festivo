import { GREET_AS_MAXIMUM, GUEST_NAME_MAXIMUM, type Problem } from '@soirely/domain';

import type { Base, Language, Say } from '../addingGuests/addingGuestsWords.ts';

/** The four languages hold what sc-190495 settled. A key only English has is still to be written in the other three. */
const FORM = {
  en: {
    who: 'Who',
    contact: 'Contact',
    companion: 'Companion',
    paste: 'Paste',
    nameEnough: 'A full name is enough.',
    sendsNothing: 'Adding a guest sends no message or invitation.',
    nameTip: 'About Full name',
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
    alsoFix: 'Also fix: {{fields}}.',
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
    retryLine:
      'Retry save uses the same details. If the guest was already added, they will not be added again.',
    whatYouSent: 'What you sent',
    leaveTitle: 'Leave before confirming the save?',
    leaveLine: 'Soirely could not confirm whether {{name}} was added. You can stay to check again.',
    stay: 'Stay',
    leave: 'Leave',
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
  },
} as const;

export const SETTLED = FORM;

export const FORM_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = {
  en: FORM.en,
  es: { ...FORM.en, ...FORM.es },
  fr: { ...FORM.en, ...FORM.fr },
  pt: { ...FORM.en, ...FORM.pt },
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

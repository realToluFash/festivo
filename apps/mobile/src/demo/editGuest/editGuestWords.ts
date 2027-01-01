import type { Base, Language, Say } from '../addingGuests/addingGuestsWords.ts';

const EDIT = {
  en: {
    choose:
      'Choose for each field below, or for all of them here. Nothing is saved until you tap ‘Save’.',
    left_one: '{{count, number}} field left to choose',
    left_other: '{{count, number}} fields left to choose',
    allChosen: 'Every field is chosen. Tap ‘Save’ to save this guest.',
    carried:
      'Nothing you changed clashes with it. Their changes are in this form, with yours. Tap ‘Save’ to save this guest.',
    theirs: 'Their version',
    useThis: 'Use this',
    empty: 'Empty',
    usingTheirs: 'Using their version',
    keepingMine: 'Keeping yours',
    change: 'Change',
    compared: '{{field}}. Your version: {{mine}}. Their version: {{theirs}}.',
    useSaid: 'Use this, their version of {{field}}: {{value}}',
    keepSaid: 'Keep mine, your version of {{field}}: {{value}}',
    chosenSaid: '{{field}}. {{choice}}: {{value}}',
    changeSaid: 'Change, your choice for {{field}}',
  },
  es: {
    choose:
      'Elija en cada campo de abajo, o aquí para todos. No se guarda nada hasta que toque «Guardar».',
    left_one: 'Queda {{count, number}} campo por elegir',
    left_other: 'Quedan {{count, number}} campos por elegir',
    left_many: 'Quedan {{count, number}} de campos por elegir',
    allChosen: 'Ya ha elegido en todos los campos. Toque «Guardar» para guardar los datos.',
    carried:
      'No afecta a nada de lo que usted ha cambiado. El formulario reúne esos cambios y los suyos. Toque «Guardar» para guardar los datos.',
    theirs: 'Versión guardada',
    useThis: 'Usar esta',
    empty: 'Vacío',
    usingTheirs: 'Se usa la versión guardada',
    keepingMine: 'Se mantiene la suya',
    change: 'Cambiar',
    compared: '{{field}}. Su versión: {{mine}}. Versión guardada: {{theirs}}.',
    useSaid: 'Usar esta, versión guardada de {{field}}: {{value}}',
    keepSaid: 'Mantener la mía, su versión de {{field}}: {{value}}',
    chosenSaid: '{{field}}. {{choice}}: {{value}}',
    changeSaid: 'Cambiar lo elegido en {{field}}',
  },
  fr: {
    choose:
      'Choisissez pour chaque champ ci-dessous, ou ici pour tous. Rien n’est enregistré tant que vous n’avez pas touché « Enregistrer ».',
    left_one: '{{count, number}} champ à choisir',
    left_other: '{{count, number}} champs à choisir',
    left_many: '{{count, number}} de champs à choisir',
    allChosen: 'Tous les champs sont choisis. Touchez « Enregistrer » pour enregistrer.',
    carried:
      'Cela ne touche à rien de ce que vous avez modifié. Le formulaire réunit ses modifications et les vôtres. Touchez « Enregistrer » pour enregistrer.',
    theirs: 'Sa version',
    useThis: 'Prendre celle-ci',
    empty: 'Vide',
    usingTheirs: 'Sa version est prise',
    keepingMine: 'La vôtre est gardée',
    change: 'Changer',
    compared: '{{field}}. Votre version : {{mine}}. Sa version : {{theirs}}.',
    useSaid: 'Prendre celle-ci, sa version de {{field}} : {{value}}',
    keepSaid: 'Garder la mienne, votre version de {{field}} : {{value}}',
    chosenSaid: '{{field}}. {{choice}} : {{value}}',
    changeSaid: 'Changer votre choix pour {{field}}',
  },
  pt: {
    choose:
      'Escolha em cada campo abaixo, ou aqui para todos. Nada é guardado até tocar em «Guardar».',
    left_one: 'Falta escolher {{count, number}} campo',
    left_other: 'Falta escolher {{count, number}} campos',
    left_many: 'Falta escolher {{count, number}} de campos',
    allChosen: 'Já escolheu em todos os campos. Toque em «Guardar» para guardar os dados.',
    carried:
      'Não afeta nada do que alterou. O formulário junta essas alterações e as suas. Toque em «Guardar» para guardar os dados.',
    theirs: 'Versão guardada',
    useThis: 'Usar esta',
    empty: 'Vazio',
    usingTheirs: 'A usar a versão guardada',
    keepingMine: 'A manter a sua',
    change: 'Alterar',
    compared: '{{field}}. A sua versão: {{mine}}. Versão guardada: {{theirs}}.',
    useSaid: 'Usar esta, versão guardada de {{field}}: {{value}}',
    keepSaid: 'Manter a minha, a sua versão de {{field}}: {{value}}',
    chosenSaid: '{{field}}. {{choice}}: {{value}}',
    changeSaid: 'Alterar a escolha em {{field}}',
  },
} as const;

export const EDIT_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = EDIT;

export function editSays(
  t: Say,
  key: Base<keyof (typeof EDIT)['en']>,
  values?: Record<string, unknown>,
): string {
  return t(`edit.${key}`, values);
}

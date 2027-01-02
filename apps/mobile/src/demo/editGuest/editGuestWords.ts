import type { Base, Language, Say } from '../addingGuests/addingGuestsWords.ts';

const EDIT = {
  en: {
    heading: 'Someone else changed this guest.',
    choose:
      'Choose a version for each field below, or make one choice for all remaining fields. Nothing is saved until you tap ‘Save’.',
    left_one: '{{count, number}} field still needs a choice',
    left_other: '{{count, number}} fields still need a choice',
    allChosen: 'Review your choices, then tap ‘Save’.',
    carried: 'The form includes both sets of changes. Review them, then tap ‘Save’.',
    theirs: 'Saved version',
    useThis: 'Use this',
    empty: 'Empty',
    usingTheirs: 'Using the saved version',
    keepingMine: 'Keeping yours',
    change: 'Change',
    compared: '{{field}}. Your version: {{mine}}. Saved version: {{theirs}}.',
    useSaid: 'Use this. {{field}}. Saved version: {{value}}.',
    keepSaid: 'Keep mine. {{field}}. Your version: {{value}}.',
    chosenSaid: '{{field}}. {{choice}}: {{value}}',
    changeSaid: 'Change your choice for {{field}}',
  },
  es: {
    heading: 'Otra persona ha cambiado los datos de este invitado.',
    choose:
      'Elija una versión en cada campo o haga la misma elección para todos los campos pendientes. No se guarda nada hasta que toque «Guardar».',
    left_one: 'Falta elegir la versión en {{count, number}} campo',
    left_other: 'Falta elegir la versión en {{count, number}} campos',
    left_many: 'Falta elegir la versión en {{count, number}} de campos',
    allChosen: 'Revise sus elecciones y toque «Guardar».',
    carried:
      'El formulario reúne sus cambios y los de la otra persona. Revíselos y toque «Guardar».',
    theirs: 'Versión guardada',
    useThis: 'Usar esta',
    empty: 'Vacío',
    usingTheirs: 'Se usa la versión guardada',
    keepingMine: 'Se mantiene su versión',
    change: 'Cambiar',
    compared: '{{field}}. Su versión: {{mine}}. Versión guardada: {{theirs}}.',
    useSaid: 'Usar esta. {{field}}. Versión guardada: {{value}}.',
    keepSaid: 'Mantener la mía. {{field}}. Su versión: {{value}}.',
    chosenSaid: '{{field}}. {{choice}}: {{value}}',
    changeSaid: 'Cambiar la elección para {{field}}',
  },
  fr: {
    heading: 'Quelqu’un d’autre a modifié les informations de cet invité.',
    choose:
      'Choisissez une version pour chaque champ ou faites le même choix pour tous les champs restants. Rien n’est enregistré avant d’appuyer sur « Enregistrer ».',
    left_one: 'Version à choisir pour {{count, number}} champ',
    left_other: 'Version à choisir pour {{count, number}} champs',
    left_many: 'Version à choisir pour {{count, number}} de champs',
    allChosen: 'Vérifiez vos choix, puis touchez « Enregistrer ».',
    carried:
      'Le formulaire reprend vos modifications et celles de l’autre personne. Vérifiez-les, puis touchez « Enregistrer ».',
    theirs: 'Version enregistrée',
    useThis: 'Prendre celle-ci',
    empty: 'Vide',
    usingTheirs: 'Version enregistrée retenue',
    keepingMine: 'Votre version conservée',
    change: 'Changer',
    compared: '{{field}}. Votre version : {{mine}}. Version enregistrée : {{theirs}}.',
    useSaid: 'Prendre celle-ci. {{field}}. Version enregistrée : {{value}}.',
    keepSaid: 'Garder la mienne. {{field}}. Votre version : {{value}}.',
    chosenSaid: '{{field}}. {{choice}} : {{value}}',
    changeSaid: 'Changer votre choix pour {{field}}',
  },
  pt: {
    heading: 'Outra pessoa alterou os dados deste convidado.',
    choose:
      'Escolha uma versão para cada campo ou faça a mesma escolha para todos os campos que faltam. Nada é guardado até tocar em «Guardar».',
    left_one: 'Falta escolher a versão em {{count, number}} campo',
    left_other: 'Falta escolher a versão em {{count, number}} campos',
    left_many: 'Falta escolher a versão em {{count, number}} de campos',
    allChosen: 'Reveja as suas escolhas e toque em «Guardar».',
    carried:
      'O formulário inclui as suas alterações e as da outra pessoa. Reveja-as e toque em «Guardar».',
    theirs: 'Versão guardada',
    useThis: 'Usar esta',
    empty: 'Vazio',
    usingTheirs: 'A usar a versão guardada',
    keepingMine: 'A manter a sua versão',
    change: 'Alterar',
    compared: '{{field}}. A sua versão: {{mine}}. Versão guardada: {{theirs}}.',
    useSaid: 'Usar esta. {{field}}. Versão guardada: {{value}}.',
    keepSaid: 'Manter a minha. {{field}}. A sua versão: {{value}}.',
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

import i18next, { type i18n } from 'i18next';

/** ux's French stand-ins, to test the room each label has. They are not [l10n]'s words. */
const FR = {
  title: 'Placer à partir d’une liste',
  close: 'Fermer',
  stepPaste: 'Coller',
  stepCheck: 'Vérifier',
  label: 'La liste des tables',
  intro:
    'Collez la liste des tables que vous avez déjà. Vous la vérifiez ensuite, et personne n’est placé avant que vous n’appuyiez sur Placer.',
  hint: 'Au choix : le nom d’une table, puis ses personnes sur les lignes suivantes ; « Table 4 : Ada Obi, Tunde Bello » sur une seule ligne ; ou deux colonnes copiées d’un tableur, le nom et la table. Jusqu’à 1 000 personnes.',
  privacy: 'La liste est lue dans ce navigateur. Elle n’est jamais envoyée ni conservée.',
  read: 'Lire la liste',
  nothing: 'Rien à lire. Collez au moins une table et un nom.',
  look_one: '1 ligne est à vérifier',
  look_other: '{{count}} lignes sont à vérifier',
  lookSub: 'Réglez-les d’abord. Personne n’est placé avant que vous n’appuyiez sur Placer.',
  secLook: 'À vérifier',
  secLeft: 'Laissées de côté',
  open: 'À vérifier',
  settled: 'Réglé',
  line: 'Ligne {{n}}',
  lineUnder: 'Ligne {{n}}, sous « {{table}} »',
  sharedTitle_other: '{{count}} personnes portent ce nom',
  sharedLine: 'Laquelle est sur la liste ?',
  leaveOne: 'Laisser de côté',
  headingTitle: 'Aucune table du plan ne porte ce nom',
  headingLine_other:
    '{{count}} personnes sont en dessous. Choisissez une seule table pour toutes, ou laissez-les toutes de côté.',
  tableFor_other: 'Table pour les {{count}} personnes',
  choose: 'Choisir une table',
  leaveAll_other: 'Les laisser toutes les {{count}} de côté',
  nobodyTitle: 'Personne sur la liste des invités ne porte ce nom',
  nobodyLine:
    'Choisissez la personne, laissez la ligne de côté, ou indiquez que c’est le nom d’une table.',
  who: 'Qui est-ce ?',
  whoHint: 'Saisissez un nom de la liste des invités.',
  isHeading: 'C’est le nom d’une table',
  alone: 'Sans accompagnant',
  companionOf: 'Accompagne {{name}}',
  noSeat: 'Pas encore de place',
  isNew: 'Nouvelle place',
  followsHeld: 'En attente, absent de la liste, placé avec {{name}}',
  after_other: '{{n}} chaises sur {{count}} prises ensuite',
  whyNotComing: 'Absent, donc sans place',
  chairs_other: '{{count}} chaises, {{free}} libres',
  left_other: '{{count}} lignes sont encore à vérifier.',
  next: 'Aller à la suivante',
  back: 'Retour',
  seat_other: 'Placer {{count}} invités',
} as const;

export type ListLang = 'en' | 'fr';

/** The product's words, English unless a state asks for the stand-ins; its own store, so they never reach the product. */
export function listWords(lang: ListLang): i18n {
  const words = i18next.cloneInstance({ lng: lang, forkResourceStore: true });

  if (lang === 'fr') words.addResourceBundle('fr', 'translation', { seatFromList: FR }, true, true);
  return words;
}

/** Start from an earlier schedule's words (sc-206154). The French is a placeholder that tests length; the linguist owns it. */
const EN = {
  title: 'Start from an earlier schedule',
  schedule: 'Schedule',
  intro:
    'Its items come across on this event’s dates and times. Nothing is added until you press Add.',
  weddings: 'Weddings',
  otherEvents: 'Other events',
  noType: 'This event’s type is Other, so every earlier schedule is listed, most recent first.',
  items: (n: number) => (n === 1 ? '1 item' : `${n} items`),
  listLoading: 'Loading earlier schedules…',
  listFailed: 'The earlier schedules did not load. Check your connection and try again.',
  none: 'No earlier schedule to start from',
  noneLine:
    'None of the earlier events you can open has a schedule. Add the first item on Schedule instead.',
  back: 'Back to schedule',
  tryAgain: 'Try again',
  choose: 'Choose an event to see its schedule on this event’s times.',
  previewLoading: 'Loading its schedule…',
  previewFailed: 'This schedule did not load. Nothing was changed.',
  stays: (source: string) =>
    `Owner names, notes, links and press history stay with ${source}. Every item you add is hidden from guests until you show it.`,
  notFinished: 'This event is not finished, so each item comes at its planned length.',
  minutes: (n: number) => `${n} min`,
  noLength: 'No length',
  planned: (n: number) => `Planned ${n} min`,
  notPlanned: 'No length planned',
  ran: (n: number) => `ran ${n} min`,
  asRan: (n: number) => `Lasts ${n} min, as it ran`,
  wasPlanned: (n: number) => `planned ${n} min`,
  wasNotPlanned: 'no length planned',
  takeRan: (n: number) => `Use ${n} min`,
  takeRanFor: (n: number, title: string) => `Use ${n} min for ${title}`,
  goBack: (n: number) => `Go back to ${n} min`,
  goBackFor: (n: number, title: string) => `Go back to ${n} min for ${title}`,
  goBackNone: 'Go back to no length',
  goBackNoneFor: (title: string) => `Go back to no length for ${title}`,
  overruns: (n: number, next: string) => `Now ends ${n} min after ${next} starts`,
  overrunsSaid: (title: string, line: string) => `${title}: ${line}.`,
  notAdding: 'Not added',
  fixed: 'Fixed time',
  leftOut: 'Left out',
  leftOutLine: 'Left out:',
  reason: {
    outside: 'it starts outside the event’s times',
    limits: 'it breaks the schedule’s limits',
  },
  allLeftOut: 'Nothing to add',
  allLeftOutLine: 'Every item was left out. Choose another event, or go back to Schedule.',
  add: (n: number) => (n === 1 ? 'Add 1 item' : `Add ${n} items`),
  addNone: 'Add items',
  tickOne: 'Tick at least one item to add.',
  adding: 'Adding…',
  added: (n: number) => (n === 1 ? '1 item added.' : `${n} items added.`),
  notAdded: 'Not added. Nothing was changed. Try again.',
  changed:
    'The schedule or this event’s times changed while you were choosing, so nothing was added. This is the new preview.',
  gone: 'That schedule can no longer be opened, so nothing was added. Choose another event.',
  filled:
    'Someone else added to this schedule while you were choosing, so nothing was added from the earlier event.',
};

export type StartWords = typeof EN;

const FR: StartWords = {
  title: 'Partir d’un programme précédent',
  schedule: 'Programme',
  intro:
    'Ses éléments sont repris aux dates et heures de cet événement. Rien n’est ajouté avant que vous n’appuyiez sur Ajouter.',
  weddings: 'Mariages',
  otherEvents: 'Autres événements',
  noType:
    'Cet événement est de type Autre : tous les programmes précédents sont affichés, du plus récent au plus ancien.',
  items: (n) => (n < 2 ? `${n} élément` : `${n} éléments`),
  listLoading: 'Chargement des programmes précédents…',
  listFailed:
    'Les programmes précédents ne se sont pas chargés. Vérifiez votre connexion et réessayez.',
  none: 'Aucun programme précédent à reprendre',
  noneLine:
    'Aucun des événements précédents que vous pouvez ouvrir n’a de programme. Ajoutez plutôt le premier élément dans Programme.',
  back: 'Retour au programme',
  tryAgain: 'Réessayer',
  choose: 'Choisissez un événement pour voir son programme aux heures de celui-ci.',
  previewLoading: 'Chargement de son programme…',
  previewFailed: 'Ce programme ne s’est pas chargé. Rien n’a été modifié.',
  stays: (source) =>
    `Les noms des responsables, les notes, les liens et l’historique des actions restent avec ${source}. Chaque élément ajouté est masqué aux invités jusqu’à ce que vous l’affichiez.`,
  notFinished: 'Cet événement n’est pas terminé : chaque élément est repris avec sa durée prévue.',
  minutes: (n) => `${n} min`,
  noLength: 'Sans durée',
  planned: (n) => `Prévu ${n} min`,
  notPlanned: 'Aucune durée prévue',
  ran: (n) => `a duré ${n} min`,
  asRan: (n) => `Dure ${n} min, sa durée réelle`,
  wasPlanned: (n) => `prévu ${n} min`,
  wasNotPlanned: 'aucune durée prévue',
  takeRan: (n) => `Utiliser ${n} min`,
  takeRanFor: (n, title) => `Utiliser ${n} min pour ${title}`,
  goBack: (n) => `Revenir à ${n} min`,
  goBackFor: (n, title) => `Revenir à ${n} min pour ${title}`,
  goBackNone: 'Revenir à aucune durée',
  goBackNoneFor: (title) => `Revenir à aucune durée pour ${title}`,
  overruns: (n, next) => `Se termine désormais ${n} min après le début de ${next}`,
  overrunsSaid: (title, line) => `${title} : ${line}.`,
  notAdding: 'Non ajouté',
  fixed: 'Heure fixe',
  leftOut: 'Écartés',
  leftOutLine: 'Écarté :',
  reason: {
    outside: 'il commence en dehors des horaires de l’événement',
    limits: 'il dépasse les limites du programme',
  },
  allLeftOut: 'Rien à ajouter',
  allLeftOutLine:
    'Tous les éléments ont été écartés. Choisissez un autre événement ou revenez au programme.',
  add: (n) => (n < 2 ? `Ajouter ${n} élément` : `Ajouter ${n} éléments`),
  addNone: 'Ajouter des éléments',
  tickOne: 'Cochez au moins un élément à ajouter.',
  adding: 'Ajout…',
  added: (n) => (n < 2 ? `${n} élément ajouté.` : `${n} éléments ajoutés.`),
  notAdded: 'Rien n’a été ajouté ni modifié. Réessayez.',
  changed:
    'Le programme ou les horaires de cet événement ont changé pendant votre choix : rien n’a été ajouté. Voici le nouvel aperçu.',
  gone: 'Ce programme ne peut plus être ouvert : rien n’a été ajouté. Choisissez un autre événement.',
  filled:
    'Quelqu’un d’autre a ajouté un élément à ce programme pendant votre choix : rien n’a été ajouté depuis l’événement précédent.',
};

export const startWords = (locale: string): StartWords => (locale.startsWith('fr') ? FR : EN);

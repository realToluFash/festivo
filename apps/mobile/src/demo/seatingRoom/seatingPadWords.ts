const ENGLISH = {
  seatsInRoom: 'Seats in the room',
  shapeAndSeats: 'Shape and seats',
  rotate: 'Rotate',
  seatGuests: 'Seat guests',
  clearSeats: 'Clear seats',
  goBack_one: '{{count, number}} guest goes back to Without a seat.',
  goBack_other: '{{count, number}} guests go back to Without a seat.',
  guestGoesBack: '{{name}} goes back to Without a seat.',
  copyEmpty: 'The new table will have no guests seated.',
  tableDeleted_one: '{{table}} deleted. {{count, number}} guest is back in Without a seat.',
  tableDeleted_other: '{{table}} deleted. {{count, number}} guests are back in Without a seat.',
  deletedAlone: '{{table}} deleted.',
  backInTray_one: '{{count, number}} guest is back in Without a seat.',
  backInTray_other: '{{count, number}} guests are back in Without a seat.',
  chooseHere: 'Choose a guest for this seat.',
  barAbove: 'Add your first table, row or seat from the bar above.',
  smallMap: 'Where this part is in the room',
} as const;

/** The iPad's lines that nobody has translated yet: they stand in English in all four, as the list for the linguist says. */
export const PAD_WAITING = ENGLISH;

/** Settled in all four already: the website's menu and the API's own refusals. */
export const PAD_ENGLISH = {
  ...ENGLISH,
  makeSpace: 'Make a wheelchair space',
  shapeRound: 'Round',
  shapeRectangular: 'Rectangular',
  shapeHead: 'Head',
  shapeCocktail: 'Cocktail',
  freeOf_one: '{{count, number}} free',
  freeOf_other: '{{count, number}} free',
  itemsOutside_one: '{{count, number}} item sits outside {{width}} × {{length}}. Move it first.',
  itemsOutside_other:
    '{{count, number}} items sit outside {{width}} × {{length}}. Move them first.',
  belowSeated_one: '{{count, number}} guest is seated here. Move them first, or keep {{seats}}.',
  belowSeated_other:
    '{{count, number}} guests are seated here. Move them first, or keep {{seats}}.',
  pastEnd: '{{name}} is in seat {{seat, number}}. Move them first, or keep {{seats}}.',
  tableNameTaken: 'This plan already has a table called {{name}}.',
  rowNameTaken: 'This plan already has a row labelled {{name}}.',
  seatNameTaken: 'This plan already has a seat called {{name}}.',
  rowBlank: 'Enter a label for the row.',
  nameLong_one: 'Use {{count, number}} character or fewer.',
  nameLong_other: 'Use {{count, number}} characters or fewer.',
} as const;

const es = {
  ...ENGLISH,
  makeSpace: 'Dejar espacio para silla de ruedas',
  shapeRound: 'Redonda',
  shapeRectangular: 'Rectangular',
  shapeHead: 'Presidencial',
  shapeCocktail: 'Cóctel',
  freeOf_one: '{{count, number}} libre',
  freeOf_many: '{{count, number}} libres',
  freeOf_other: '{{count, number}} libres',
  itemsOutside_one:
    '{{count, number}} elemento quedaría fuera de una sala de {{width}} × {{length}}. Muévalo primero.',
  itemsOutside_many:
    '{{count, number}} de elementos quedarían fuera de una sala de {{width}} × {{length}}. Muévalos primero.',
  itemsOutside_other:
    '{{count, number}} elementos quedarían fuera de una sala de {{width}} × {{length}}. Muévalos primero.',
  belowSeated_one:
    '{{count, number}} invitado tiene asiento aquí. Muévalo primero o mantenga {{seats}}.',
  belowSeated_many:
    '{{count, number}} de invitados tienen asiento aquí. Muévalos primero o mantenga {{seats}}.',
  belowSeated_other:
    '{{count, number}} invitados tienen asiento aquí. Muévalos primero o mantenga {{seats}}.',
  pastEnd: '{{name}} ocupa el asiento {{seat, number}}. Libérelo primero o mantenga {{seats}}.',
  tableNameTaken: 'Este plano ya tiene una mesa llamada {{name}}.',
  rowNameTaken: 'Este plano ya tiene una fila con la etiqueta {{name}}.',
  seatNameTaken: 'Este plano ya tiene un asiento llamado {{name}}.',
  rowBlank: 'Indique una etiqueta para la fila.',
  nameLong_one: 'Use {{count, number}} carácter como máximo.',
  nameLong_other: 'Use {{count, number}} caracteres como máximo.',
} as const;

const fr = {
  ...ENGLISH,
  makeSpace: 'Faire de la place pour un fauteuil roulant',
  shapeRound: 'Ronde',
  shapeRectangular: 'Rectangulaire',
  shapeHead: 'D’honneur',
  shapeCocktail: 'Mange-debout',
  freeOf_one: '{{count, number}} libre',
  freeOf_many: '{{count, number}} libres',
  freeOf_other: '{{count, number}} libres',
  itemsOutside_one:
    '{{count, number}} élément se trouverait hors d’une salle de {{width}} × {{length}}. Déplacez-le d’abord.',
  itemsOutside_many:
    '{{count, number}} d’éléments se trouveraient hors d’une salle de {{width}} × {{length}}. Déplacez-les d’abord.',
  itemsOutside_other:
    '{{count, number}} éléments se trouveraient hors d’une salle de {{width}} × {{length}}. Déplacez-les d’abord.',
  belowSeated_one:
    '{{count, number}} invité a une place ici. Déplacez-le d’abord ou gardez {{seats}}.',
  belowSeated_many:
    '{{count, number}} d’invités ont une place ici. Déplacez-les d’abord ou gardez {{seats}}.',
  belowSeated_other:
    '{{count, number}} invités ont une place ici. Déplacez-les d’abord ou gardez {{seats}}.',
  pastEnd: '{{name}} occupe la place {{seat, number}}. Libérez-la d’abord ou gardez {{seats}}.',
  tableNameTaken: 'Ce plan a déjà une table nommée {{name}}.',
  rowNameTaken: 'Ce plan a déjà une rangée avec le libellé {{name}}.',
  seatNameTaken: 'Ce plan a déjà une place nommée {{name}}.',
  rowBlank: 'Indiquez un libellé pour la rangée.',
  nameLong_one: 'Utilisez {{count, number}} caractère maximum.',
  nameLong_other: 'Utilisez {{count, number}} caractères maximum.',
} as const;

const pt = {
  ...ENGLISH,
  makeSpace: 'Deixar espaço para cadeira de rodas',
  shapeRound: 'Redonda',
  shapeRectangular: 'Retangular',
  shapeHead: 'De honra',
  shapeCocktail: 'Cocktail',
  freeOf_one: '{{count, number}} livre',
  freeOf_many: '{{count, number}} livres',
  freeOf_other: '{{count, number}} livres',
  itemsOutside_one:
    '{{count, number}} elemento ficaria fora de uma sala de {{width}} × {{length}}. Mova-o primeiro.',
  itemsOutside_many:
    '{{count, number}} de elementos ficariam fora de uma sala de {{width}} × {{length}}. Mova-os primeiro.',
  itemsOutside_other:
    '{{count, number}} elementos ficariam fora de uma sala de {{width}} × {{length}}. Mova-os primeiro.',
  belowSeated_one:
    '{{count, number}} convidado tem lugar aqui. Mude-o primeiro ou mantenha {{seats}}.',
  belowSeated_many:
    '{{count, number}} de convidados têm lugar aqui. Mude-os primeiro ou mantenha {{seats}}.',
  belowSeated_other:
    '{{count, number}} convidados têm lugar aqui. Mude-os primeiro ou mantenha {{seats}}.',
  pastEnd: '{{name}} ocupa o lugar {{seat, number}}. Liberte-o primeiro ou mantenha {{seats}}.',
  tableNameTaken: 'Este plano já tem uma mesa chamada {{name}}.',
  rowNameTaken: 'Este plano já tem uma fila com a etiqueta {{name}}.',
  seatNameTaken: 'Este plano já tem um lugar chamado {{name}}.',
  rowBlank: 'Indique uma etiqueta para a fila.',
  nameLong_one: 'Use {{count, number}} caráter, no máximo.',
  nameLong_other: 'Use {{count, number}} caracteres, no máximo.',
} as const;

export const PAD_TRANSLATED = { es, fr, pt };

import {
  PLAN_NAMES,
  type ContactNumber,
  GUEST_NAME_MAXIMUM,
  MOST_PICKED,
  followNumberLocales,
  followPluralLocales,
  followValueStops,
  formatEventShortDay,
  listFormat,
} from '@soirely/domain';
import { type i18n, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { contactNumberLabel } from '../../contactNumberLabel.ts';
import { FORM_WORDS, formSays, sentLine, sentSaid } from '../addGuest/guestFormWords.ts';
import { writtenTime } from '../clock.ts';
import { EDIT_WORDS } from '../editGuest/editGuestWords.ts';
import type { ListEntry, Match, Problems, RemoveSaid, Row, Summary } from './addingGuestsRules.ts';
import { type Part, type Rest, nextIn, spanOf, waitingIn } from './addingGuestsRest.ts';
import { ORG_COUNTRY } from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import {
  type ReadAt,
  type SentDay,
  type Unsure,
  type UnsureBatch,
  type UnsureGuest,
  sentOn,
} from './addingGuestsUnsure.ts';

export const LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

export function languageOf(value: string | undefined): Language {
  return LANGUAGES.find((language) => language === value) ?? 'en';
}

/** The story's words. Everything else on these screens is the app's own and is read from its catalogue. */
const STORY = {
  en: {
    readsContacts:
      'Soirely reads all the contacts on your phone to show them in a list. Only the contact details of people you tick are sent to Soirely.',
    include: 'Include anyway',
    includeSaid: 'Include {{name}} anyway',
    listedOut:
      'This name appears on the guest list. This contact is left out unless you tick ‘Include anyway’.',
    listedIn:
      'This name appears on the guest list. This contact will be added as a separate guest.',
    fromContacts_one: '{{count, number}} person from your contacts.',
    fromContacts_other: '{{count, number}} people from your contacts.',
    fromPaste_one: '{{count, number}} guest from your pasted list.',
    fromPaste_other: '{{count, number}} guests from your pasted list.',
    nothingUntil: 'Nothing is added until you tap ‘{{addLabel}}’.',
    onTheList: 'On the list: {{details}}',
    same: 'Same name',
    sameCount: 'Same name in this pick: {{count, number}}',
    sameOut: 'Row {{row, number}} has the same name. Tick ‘Include anyway’ to add this contact.',
    sameIn:
      'Row {{row, number}} has the same name. This contact will be added as a separate guest.',
    people: '{{people}}: {{guests}} and {{places}}.',
    peopleCount_one: '{{count, number}} person',
    peopleCount_other: '{{count, number}} people',
    guestCount_one: '{{count, number}} guest',
    guestCount_other: '{{count, number}} guests',
    placeCount_one: '{{count, number}} place for a companion',
    placeCount_other: '{{count, number}} places for companions',
    next: 'Next',
    nextSaid: 'Next row to fix',
    skip: 'Skip to end of list',
    unconfirmed: 'Soirely could not confirm the save.',
    retry: 'Tap ‘{{addLabel}}’ again to retry the same save. Nobody will be added twice.',
    noRetry: 'You can return to Guests without sending another save request.',
    returnToGuests: 'Return to Guests',
    leaveTitle: 'Leave this review?',
    leaveLine:
      'Soirely still cannot confirm the save. Leaving this review sends no further save request.',
    leaveWaiting_one:
      'If you leave, {{count, number}} contact still to review will be removed from your selection.',
    leaveWaiting_other:
      'If you leave, {{count, number}} contacts still to review will be removed from your selection.',
    onList: 'Name on guest list',
    listedCount: 'Guest list matches: {{count, number}}',
    removeNameAndRow: 'Remove {{name}}, row {{row, number}}',
    removeRow: 'Remove row {{row, number}}',
    removedName: '{{name}} removed.',
    removedRow: 'Row {{row, number}} removed.',
    removedNameAndRow: '{{name}}, row {{row, number}}, removed.',
    undoName: 'Undo removing {{name}}',
    undoRow: 'Undo removing row {{row, number}}',
    undoNameAndRow: 'Undo removing {{name}}, row {{row, number}}',
    leftOut_one: '{{count, number}} reviewed row left out.',
    leftOut_other: '{{count, number}} reviewed rows left out.',
    toReview_one: '{{count, number}} of the {{picked, number}} you picked is still to review.',
    toReview_other: '{{count, number}} of the {{picked, number}} you picked are still to review.',
    reviewNext_one: 'Review the next {{count, number}}',
    reviewNext_other: 'Review the next {{count, number}}',
    whileOpen: 'You can review the rest while this event is open on this device.',
    atATime: 'You can add up to {{limit, number}} at a time.',
    showing_one:
      'Showing the first {{shown, number}} of {{picked, number}}. Add these, then review the last one.',
    showing_other:
      'Showing the first {{shown, number}} of {{picked, number}}. Add these, then review the remaining {{count, number}}.',
    last_one: 'The last of the {{picked, number}} you picked.',
    last_other: 'The last {{count, number}} of the {{picked, number}} you picked.',
    range: 'Reviewing {{start, number}}–{{end, number}} of {{picked, number}}.',
    afterThis: 'Next to review after this save: {{left, number}}.',
    discardRest: 'Guests already added stay on the guest list. The rest stay in your contacts.',
    makeRoom_one: 'Make room for {{count, number}} more to add these.',
    makeRoom_other: 'Make room for {{count, number}} more to add these.',
    noRoomLeft: 'No room left on your plan after these.',
    raisedUntil: 'Friday 18 Dec at 23:59 GMT',
    lost: 'Soirely could not confirm a save.',
    whenToday: 'at {{time}}',
    whenYesterday: 'yesterday at {{time}}',
    whenBefore: 'on {{date}} at {{time}}',
    checkedAt: 'Checked at {{time}}. Still unconfirmed.',
    checkedSaid: '{{summary}}. Still unconfirmed.',
    checkNow: 'Check now',
    checkAgain: 'Check again',
    checking: 'Checking…',
    contactsNotSaved: 'From contacts, sent {{when}}. Nothing was saved.',
    pastedNotSaved: 'From a pasted list, sent {{when}}. Nothing was saved.',
    reviewAgain: 'Review again',
    contactsSent_one: '{{count, number}} guest from contacts, sent {{when}}.',
    contactsSent_other: '{{count, number}} guests from contacts, sent {{when}}.',
    pastedSent_one: '{{count, number}} guest from a pasted list, sent {{when}}.',
    pastedSent_other: '{{count, number}} guests from a pasted list, sent {{when}}.',
    notAdded_one: 'That guest was not added.',
    notAdded_other: 'Those {{count, number}} guests were not added.',
    dayUp: 'Soirely could not confirm this save.',
    dayUpLine: 'Check the guest list before adding anyone again.',
    dismiss: 'Dismiss',
    dayUpSaid: '{{title}} {{summary}}. {{guidance}}',
    actionSaid: '{{action}}, {{summary}}',
    matchingSaid: '{{baseLabel}}, notice {{position, number}} of {{total, number}}',
    contactsSaid_one: '{{count, number}} guest from contacts, sent {{when}}',
    contactsSaid_other: '{{count, number}} guests from contacts, sent {{when}}',
    pastedSaid_one: '{{count, number}} guest from a pasted list, sent {{when}}',
    pastedSaid_other: '{{count, number}} guests from a pasted list, sent {{when}}',
  },
  es: {
    readsContacts:
      'Soirely lee todos los contactos de su móvil para mostrarlos en una lista. Solo se envían a Soirely los datos de contacto de las personas que marque.',
    include: 'Incluir de todos modos',
    includeSaid: 'Incluir a {{name}} de todos modos',
    listedOut:
      'Este nombre figura en la lista de invitados. Si no marca «Incluir de todos modos», se omitirá este contacto.',
    listedIn:
      'Este nombre figura en la lista de invitados. Este contacto se añadirá como un invitado más.',
    fromContacts_one: '{{count, number}} persona de sus contactos.',
    fromContacts_other: '{{count, number}} personas de sus contactos.',
    fromPaste_one: '{{count, number}} invitado en la lista pegada.',
    fromPaste_other: '{{count, number}} invitados en la lista pegada.',
    nothingUntil: 'No se añadirá a nadie hasta que pulse «{{addLabel}}».',
    onTheList: 'En la lista: {{details}}',
    same: 'Mismo nombre',
    sameCount: 'Mismo nombre en la selección: {{count, number}}',
    sameOut:
      'La fila {{row, number}} tiene el mismo nombre. Marque «Incluir de todos modos» para añadir este contacto.',
    sameIn:
      'La fila {{row, number}} tiene el mismo nombre. Este contacto se añadirá como un invitado más.',
    people: '{{people}}: {{guests}} y {{places}}.',
    peopleCount_one: '{{count, number}} persona',
    peopleCount_other: '{{count, number}} personas',
    guestCount_one: '{{count, number}} invitado',
    guestCount_other: '{{count, number}} invitados',
    placeCount_one: '{{count, number}} plaza para un acompañante',
    placeCount_other: '{{count, number}} plazas para acompañantes',
    next: 'Siguiente',
    nextSaid: 'Siguiente fila por corregir',
    skip: 'Ir al final de la lista',
    unconfirmed: 'Soirely no ha podido confirmar si se ha guardado la lista.',
    retry:
      'Vuelva a pulsar «{{addLabel}}» para repetir el mismo envío. No se añadirá a nadie dos veces.',
    noRetry: 'Puede volver a Invitados sin volver a enviar la solicitud.',
    returnToGuests: 'Volver a Invitados',
    leaveTitle: '¿Salir de la revisión?',
    leaveLine:
      'Soirely sigue sin poder confirmar si se ha guardado la lista. Salir de la revisión no enviará otra solicitud.',
    leaveWaiting_one:
      'Si sale, se quitará de la selección {{count, number}} contacto pendiente de revisar.',
    leaveWaiting_many:
      'Si sale, se quitarán de la selección {{count, number}} de contactos pendientes de revisar.',
    leaveWaiting_other:
      'Si sale, se quitarán de la selección {{count, number}} contactos pendientes de revisar.',
    onList: 'Nombre en la lista',
    listedCount: 'Coincidencias con la lista: {{count, number}}',
    removeNameAndRow: 'Quitar a {{name}}, fila {{row, number}}',
    removeRow: 'Quitar la fila {{row, number}}',
    removedName: 'Se ha quitado a {{name}}.',
    removedRow: 'Se ha quitado la fila {{row, number}}.',
    removedNameAndRow: 'Se ha quitado a {{name}} (fila {{row, number}}).',
    undoName: 'Deshacer la retirada de {{name}}',
    undoRow: 'Deshacer la retirada de la fila {{row, number}}',
    undoNameAndRow: 'Deshacer la retirada de {{name}}, fila {{row, number}}',
    leftOut_one: 'Se ha omitido {{count, number}} fila revisada.',
    leftOut_many: 'Se han omitido {{count, number}} de filas revisadas.',
    leftOut_other: 'Se han omitido {{count, number}} filas revisadas.',
    toReview_one:
      'Queda por revisar {{count, number}} de las {{picked, number}} personas que eligió.',
    toReview_other:
      'Quedan por revisar {{count, number}} de las {{picked, number}} personas que eligió.',
    reviewNext_one: 'Revisar la siguiente',
    reviewNext_other: 'Revisar las {{count, number}} siguientes',
    whileOpen: 'Puede revisar el resto mientras este evento siga abierto en este dispositivo.',
    atATime: 'Puede añadir hasta {{limit, number}} a la vez.',
    showing_one:
      'Se muestran las primeras {{shown, number}} de {{picked, number}}. Añádalas y luego revise la última.',
    showing_other:
      'Se muestran las primeras {{shown, number}} de {{picked, number}}. Añádalas y luego revise las {{count, number}} restantes.',
    last_one: 'La última de las {{picked, number}} personas que eligió.',
    last_other: 'Las últimas {{count, number}} de las {{picked, number}} personas que eligió.',
    range:
      'En revisión: de la {{start, number}} a la {{end, number}} de {{picked, number}} personas.',
    afterThis: 'Por revisar después de guardar: {{left, number}}.',
    discardRest:
      'Los invitados ya añadidos siguen en la lista de invitados. El resto sigue en sus contactos.',
    makeRoom_one: 'Libere {{count, number}} plaza para añadir a estas personas.',
    makeRoom_many: 'Libere {{count, number}} de plazas para añadir a estas personas.',
    makeRoom_other: 'Libere {{count, number}} plazas para añadir a estas personas.',
    noRoomLeft: 'Si las añade, no quedarán plazas en su plan.',
    raisedUntil: 'viernes, 18 dic a las 23:59 GMT',
    lost: 'Soirely no ha podido confirmar si se han guardado los datos.',
    whenToday: 'a las {{time}}',
    whenYesterday: 'ayer a las {{time}}',
    whenBefore: 'el {{date}} a las {{time}}',
    checkedAt: 'Comprobado a las {{time}}. El guardado sigue sin confirmarse.',
    checkedSaid: '{{summary}}. El guardado sigue sin confirmarse.',
    checkNow: 'Comprobar ahora',
    checkAgain: 'Volver a comprobar',
    checking: 'Comprobando…',
    contactsNotSaved: 'Envío desde sus contactos {{when}}. No se ha guardado nada.',
    pastedNotSaved: 'Envío desde una lista pegada {{when}}. No se ha guardado nada.',
    reviewAgain: 'Revisar de nuevo',
    contactsSent_one: '{{count, number}} invitado de sus contactos. Envío {{when}}.',
    contactsSent_many: '{{count, number}} de invitados de sus contactos. Envío {{when}}.',
    contactsSent_other: '{{count, number}} invitados de sus contactos. Envío {{when}}.',
    pastedSent_one: '{{count, number}} invitado de una lista pegada. Envío {{when}}.',
    pastedSent_many: '{{count, number}} de invitados de una lista pegada. Envío {{when}}.',
    pastedSent_other: '{{count, number}} invitados de una lista pegada. Envío {{when}}.',
    notAdded_one: 'No se ha añadido a ese invitado.',
    notAdded_many: 'No se ha añadido a nadie de ese envío ({{count, number}}).',
    notAdded_other: 'No se ha añadido a esos {{count, number}} invitados.',
    dayUp: 'Soirely no ha podido confirmar si se han guardado los datos.',
    dayUpLine: 'Compruebe la lista de invitados antes de volver a añadir a nadie.',
    dismiss: 'Descartar',
    dayUpSaid: '{{title}} {{summary}}. {{guidance}}',
    actionSaid: '{{action}}, {{summary}}',
    matchingSaid: '{{baseLabel}}, aviso {{position, number}} de {{total, number}}',
    contactsSaid_one: '{{count, number}} invitado de sus contactos, envío {{when}}',
    contactsSaid_many: '{{count, number}} de invitados de sus contactos, envío {{when}}',
    contactsSaid_other: '{{count, number}} invitados de sus contactos, envío {{when}}',
    pastedSaid_one: '{{count, number}} invitado de una lista pegada, envío {{when}}',
    pastedSaid_many: '{{count, number}} de invitados de una lista pegada, envío {{when}}',
    pastedSaid_other: '{{count, number}} invitados de una lista pegada, envío {{when}}',
  },
  fr: {
    readsContacts:
      'Soirely lit tous les contacts de votre téléphone pour les afficher dans une liste. Seules les coordonnées des personnes que vous cochez sont envoyées à Soirely.',
    include: 'Inclure quand même',
    includeSaid: 'Inclure {{name}} quand même',
    listedOut:
      'Ce nom figure sur la liste des invités. Ce contact sera ignoré sauf si vous cochez «\u00a0Inclure quand même\u00a0».',
    listedIn:
      'Ce nom figure sur la liste des invités. Ce contact sera ajouté comme un nouvel invité.',
    fromContacts_one: '{{count, number}} personne de vos contacts.',
    fromContacts_other: '{{count, number}} personnes de vos contacts.',
    fromPaste_one: '{{count, number}} invité dans la liste collée.',
    fromPaste_other: '{{count, number}} invités dans la liste collée.',
    nothingUntil: 'L’ajout se fait uniquement lorsque vous appuyez sur «\u00a0{{addLabel}}\u00a0».',
    onTheList: 'Sur la liste\u00a0: {{details}}',
    same: 'Même nom',
    sameCount: 'Même nom dans la sélection\u00a0: {{count, number}}',
    sameOut:
      'La ligne {{row, number}} porte le même nom. Cochez «\u00a0Inclure quand même\u00a0» pour ajouter ce contact.',
    sameIn:
      'La ligne {{row, number}} porte le même nom. Ce contact sera ajouté comme un nouvel invité.',
    people: '{{people}}\u00a0: {{guests}} et {{places}}.',
    peopleCount_one: '{{count, number}} personne',
    peopleCount_other: '{{count, number}} personnes',
    guestCount_one: '{{count, number}} invité',
    guestCount_other: '{{count, number}} invités',
    placeCount_one: '{{count, number}} place pour un accompagnant',
    placeCount_other: '{{count, number}} places pour les accompagnants',
    next: 'Suivante',
    nextSaid: 'Ligne suivante à corriger',
    skip: 'Aller en fin de liste',
    unconfirmed: 'Soirely n’a pas pu confirmer l’ajout.',
    retry:
      'Appuyez à nouveau sur «\u00a0{{addLabel}}\u00a0» pour relancer le même ajout. Personne ne sera ajouté deux fois.',
    noRetry: 'Vous pouvez revenir à la liste des invités sans relancer l’ajout.',
    returnToGuests: 'Revenir aux invités',
    leaveTitle: 'Quitter la vérification\u00a0?',
    leaveLine:
      'Soirely ne peut toujours pas confirmer l’ajout. Quitter la vérification ne relancera pas l’ajout.',
    leaveWaiting_one:
      'Si vous quittez, {{count, number}} contact restant à vérifier sera retiré de votre sélection.',
    leaveWaiting_many:
      'Si vous quittez, {{count, number}} de contacts restant à vérifier seront retirés de votre sélection.',
    leaveWaiting_other:
      'Si vous quittez, {{count, number}} contacts restant à vérifier seront retirés de votre sélection.',
    onList: 'Nom sur la liste',
    listedCount: 'Noms trouvés sur la liste\u00a0: {{count, number}}',
    removeNameAndRow: 'Retirer {{name}}, ligne {{row, number}}',
    removeRow: 'Retirer la ligne {{row, number}}',
    removedName: 'Vous avez retiré {{name}}.',
    removedRow: 'Vous avez retiré la ligne {{row, number}}.',
    removedNameAndRow: 'Vous avez retiré {{name}} (ligne {{row, number}}).',
    undoName: 'Annuler le retrait de {{name}}',
    undoRow: 'Annuler le retrait de la ligne {{row, number}}',
    undoNameAndRow: 'Annuler le retrait de {{name}}, ligne {{row, number}}',
    leftOut_one: '{{count, number}} ligne vérifiée a été écartée.',
    leftOut_many: '{{count, number}} de lignes vérifiées ont été écartées.',
    leftOut_other: '{{count, number}} lignes vérifiées ont été écartées.',
    toReview_one:
      'Il reste {{count, number}} personne à vérifier sur les {{picked, number}} choisies.',
    toReview_many:
      'Il reste {{count, number}} de personnes à vérifier sur les {{picked, number}} choisies.',
    toReview_other:
      'Il reste {{count, number}} personnes à vérifier sur les {{picked, number}} choisies.',
    reviewNext_one: 'Vérifier la suivante',
    reviewNext_other: 'Vérifier les {{count, number}} suivantes',
    whileOpen: 'Vous pouvez vérifier le reste tant que cet événement est ouvert sur cet appareil.',
    atATime: 'Vous pouvez en ajouter jusqu’à {{limit, number}} à la fois.',
    showing_one:
      'Les {{shown, number}} premières sur {{picked, number}} sont affichées. Ajoutez-les, puis vérifiez la dernière.',
    showing_other:
      'Les {{shown, number}} premières sur {{picked, number}} sont affichées. Ajoutez-les, puis vérifiez les {{count, number}} restantes.',
    last_one: 'La dernière des {{picked, number}} personnes choisies.',
    last_other: 'Les {{count, number}} dernières sur les {{picked, number}} personnes choisies.',
    range: 'Vérification des contacts {{start, number}} à {{end, number}} sur {{picked, number}}.',
    afterThis: 'Reste à vérifier après cet ajout\u00a0: {{left, number}}.',
    discardRest:
      'Les personnes déjà ajoutées restent sur la liste des invités. Les autres restent dans vos contacts.',
    makeRoom_one: 'Libérez {{count, number}} place pour ajouter ces personnes.',
    makeRoom_many: 'Libérez {{count, number}} de places pour ajouter ces personnes.',
    makeRoom_other: 'Libérez {{count, number}} places pour ajouter ces personnes.',
    noRoomLeft: 'Après cet ajout, il ne restera aucune place dans votre forfait.',
    raisedUntil: 'vendredi 18 déc. à 23:59 GMT',
    lost: 'Soirely n’a pas pu confirmer un ajout.',
    whenToday: 'à {{time}}',
    whenYesterday: 'hier à {{time}}',
    whenBefore: 'le {{date}} à {{time}}',
    checkedAt: 'Vérification à {{time}}. L’ajout reste à confirmer.',
    checkedSaid: '{{summary}}. L’ajout reste à confirmer.',
    checkNow: 'Vérifier maintenant',
    checkAgain: 'Vérifier à nouveau',
    checking: 'Vérification…',
    contactsNotSaved: 'Envoi depuis les contacts {{when}}. Rien n’a été ajouté.',
    pastedNotSaved: 'Envoi depuis une liste collée {{when}}. Rien n’a été ajouté.',
    reviewAgain: 'Reprendre la vérification',
    contactsSent_one: '{{count, number}} invité issu des contacts. Envoi {{when}}.',
    contactsSent_many: '{{count, number}} d’invités issus des contacts. Envoi {{when}}.',
    contactsSent_other: '{{count, number}} invités issus des contacts. Envoi {{when}}.',
    pastedSent_one: '{{count, number}} invité issu d’une liste collée. Envoi {{when}}.',
    pastedSent_many: '{{count, number}} d’invités issus d’une liste collée. Envoi {{when}}.',
    pastedSent_other: '{{count, number}} invités issus d’une liste collée. Envoi {{when}}.',
    notAdded_one: 'Cet invité n’a pas été ajouté.',
    notAdded_many: 'Aucun invité de cet envoi n’a été ajouté ({{count, number}}).',
    notAdded_other: 'Ces {{count, number}} invités n’ont pas été ajoutés.',
    dayUp: 'Soirely n’a pas pu confirmer cet ajout.',
    dayUpLine: 'Vérifiez la liste des invités avant d’ajouter à nouveau qui que ce soit.',
    dismiss: 'Écarter',
    dayUpSaid: '{{title}} {{summary}}. {{guidance}}',
    actionSaid: '{{action}}, {{summary}}',
    matchingSaid: '{{baseLabel}}, avis {{position, number}} sur {{total, number}}',
    contactsSaid_one: '{{count, number}} invité issu des contacts, envoi {{when}}',
    contactsSaid_many: '{{count, number}} d’invités issus des contacts, envoi {{when}}',
    contactsSaid_other: '{{count, number}} invités issus des contacts, envoi {{when}}',
    pastedSaid_one: '{{count, number}} invité issu d’une liste collée, envoi {{when}}',
    pastedSaid_many: '{{count, number}} d’invités issus d’une liste collée, envoi {{when}}',
    pastedSaid_other: '{{count, number}} invités issus d’une liste collée, envoi {{when}}',
  },
  pt: {
    readsContacts:
      'A Soirely lê todos os contactos do seu telemóvel para os mostrar numa lista. Só são enviados à Soirely os dados de contacto das pessoas que marcar.',
    include: 'Incluir na mesma',
    includeSaid: 'Incluir {{name}} na mesma',
    listedOut:
      'Este nome consta da lista de convidados. Este contacto fica de fora se não marcar «Incluir na mesma».',
    listedIn:
      'Este nome consta da lista de convidados. Este contacto será adicionado como um novo convidado.',
    fromContacts_one: '{{count, number}} pessoa dos seus contactos.',
    fromContacts_other: '{{count, number}} pessoas dos seus contactos.',
    fromPaste_one: '{{count, number}} convidado na lista colada.',
    fromPaste_other: '{{count, number}} convidados na lista colada.',
    nothingUntil: 'Nada é adicionado até tocar em «{{addLabel}}».',
    onTheList: 'Na lista: {{details}}',
    same: 'Mesmo nome',
    sameCount: 'Mesmo nome na seleção: {{count, number}}',
    sameOut:
      'A linha {{row, number}} tem o mesmo nome. Marque «Incluir na mesma» para adicionar este contacto.',
    sameIn:
      'A linha {{row, number}} tem o mesmo nome. Este contacto será adicionado como um novo convidado.',
    people: '{{people}}: {{guests}} e {{places}}.',
    peopleCount_one: '{{count, number}} pessoa',
    peopleCount_other: '{{count, number}} pessoas',
    guestCount_one: '{{count, number}} convidado',
    guestCount_other: '{{count, number}} convidados',
    placeCount_one: '{{count, number}} lugar para um acompanhante',
    placeCount_other: '{{count, number}} lugares para acompanhantes',
    next: 'Seguinte',
    nextSaid: 'Próxima linha a corrigir',
    skip: 'Ir para o fim da lista',
    unconfirmed: 'A Soirely não conseguiu confirmar se a lista foi guardada.',
    retry:
      'Volte a tocar em «{{addLabel}}» para repetir o mesmo envio. Ninguém será adicionado duas vezes.',
    noRetry: 'Pode voltar a Convidados sem voltar a enviar o pedido.',
    returnToGuests: 'Voltar a Convidados',
    leaveTitle: 'Sair da revisão?',
    leaveLine:
      'A Soirely continua sem poder confirmar se a lista foi guardada. Sair da revisão não volta a enviar o pedido.',
    leaveWaiting_one: 'Se sair, {{count, number}} contacto por rever será retirado da seleção.',
    leaveWaiting_many:
      'Se sair, {{count, number}} de contactos por rever serão retirados da seleção.',
    leaveWaiting_other:
      'Se sair, {{count, number}} contactos por rever serão retirados da seleção.',
    onList: 'Nome na lista',
    listedCount: 'Nomes encontrados na lista: {{count, number}}',
    removeNameAndRow: 'Remover {{name}}, linha {{row, number}}',
    removeRow: 'Remover a linha {{row, number}}',
    removedName: 'Removeu {{name}}.',
    removedRow: 'Removeu a linha {{row, number}}.',
    removedNameAndRow: 'Removeu {{name}} (linha {{row, number}}).',
    undoName: 'Anular a remoção de {{name}}',
    undoRow: 'Anular a remoção da linha {{row, number}}',
    undoNameAndRow: 'Anular a remoção de {{name}}, linha {{row, number}}',
    leftOut_one: 'Ficou de fora {{count, number}} linha revista.',
    leftOut_many: 'Ficaram de fora {{count, number}} de linhas revistas.',
    leftOut_other: 'Ficaram de fora {{count, number}} linhas revistas.',
    toReview_one: 'Falta rever {{count, number}} das {{picked, number}} pessoas que escolheu.',
    toReview_other: 'Faltam rever {{count, number}} das {{picked, number}} pessoas que escolheu.',
    reviewNext_one: 'Rever a seguinte',
    reviewNext_other: 'Rever as {{count, number}} seguintes',
    whileOpen: 'Pode rever o resto enquanto este evento estiver aberto neste dispositivo.',
    atATime: 'Pode adicionar até {{limit, number}} de cada vez.',
    showing_one:
      'São apresentadas as primeiras {{shown, number}} de {{picked, number}}. Adicione-as e depois reveja a última.',
    showing_other:
      'São apresentadas as primeiras {{shown, number}} de {{picked, number}}. Adicione-as e depois reveja as {{count, number}} restantes.',
    last_one: 'A última das {{picked, number}} pessoas que escolheu.',
    last_other: 'As últimas {{count, number}} das {{picked, number}} pessoas que escolheu.',
    range: 'Em revisão: contactos {{start, number}} a {{end, number}} de {{picked, number}}.',
    afterThis: 'Por rever após guardar: {{left, number}}.',
    discardRest:
      'Os convidados já adicionados ficam na lista de convidados. As restantes pessoas ficam nos seus contactos.',
    makeRoom_one: 'Liberte {{count, number}} lugar para adicionar estas pessoas.',
    makeRoom_many: 'Liberte {{count, number}} de lugares para adicionar estas pessoas.',
    makeRoom_other: 'Liberte {{count, number}} lugares para adicionar estas pessoas.',
    noRoomLeft: 'Se as adicionar, não ficarão lugares no seu plano.',
    raisedUntil: 'sexta-feira, 18/12 às 23:59 GMT',
    lost: 'A Soirely não conseguiu confirmar se os dados foram guardados.',
    whenToday: 'às {{time}}',
    whenYesterday: 'ontem às {{time}}',
    whenBefore: 'em {{date}} às {{time}}',
    checkedAt: 'Verificação às {{time}}. Ainda não há confirmação.',
    checkedSaid: '{{summary}}. Ainda não há confirmação.',
    checkNow: 'Verificar agora',
    checkAgain: 'Voltar a verificar',
    checking: 'A verificar…',
    contactsNotSaved: 'Envio a partir dos contactos {{when}}. Não foi guardado nada.',
    pastedNotSaved: 'Envio a partir de uma lista colada {{when}}. Não foi guardado nada.',
    reviewAgain: 'Voltar a rever',
    contactsSent_one: '{{count, number}} convidado dos contactos. Envio {{when}}.',
    contactsSent_many: '{{count, number}} de convidados dos contactos. Envio {{when}}.',
    contactsSent_other: '{{count, number}} convidados dos contactos. Envio {{when}}.',
    pastedSent_one: '{{count, number}} convidado de uma lista colada. Envio {{when}}.',
    pastedSent_many: '{{count, number}} de convidados de uma lista colada. Envio {{when}}.',
    pastedSent_other: '{{count, number}} convidados de uma lista colada. Envio {{when}}.',
    notAdded_one: 'Esse convidado não foi adicionado.',
    notAdded_many: 'Não foi adicionado ninguém desse envio ({{count, number}}).',
    notAdded_other: 'Esses {{count, number}} convidados não foram adicionados.',
    dayUp: 'A Soirely não conseguiu confirmar se os dados foram guardados.',
    dayUpLine: 'Consulte a lista de convidados antes de voltar a adicionar alguém.',
    dismiss: 'Dispensar',
    dayUpSaid: '{{title}} {{summary}}. {{guidance}}',
    actionSaid: '{{action}}, {{summary}}',
    matchingSaid: '{{baseLabel}}, aviso {{position, number}} de {{total, number}}',
    contactsSaid_one: '{{count, number}} convidado dos contactos, envio {{when}}',
    contactsSaid_many: '{{count, number}} de convidados dos contactos, envio {{when}}',
    contactsSaid_other: '{{count, number}} convidados dos contactos, envio {{when}}',
    pastedSaid_one: '{{count, number}} convidado de uma lista colada, envio {{when}}',
    pastedSaid_many: '{{count, number}} de convidados de uma lista colada, envio {{when}}',
    pastedSaid_other: '{{count, number}} convidados de uma lista colada, envio {{when}}',
  },
} as const;

export const STORY_WORDS = STORY;

const APP = { en, es, fr, pt } as const;

function wordsOf(language: Language) {
  const app = APP[language];

  return {
    ...app,
    plan: { ...app.plan, name: PLAN_NAMES[language] },
    adding: STORY[language],
    form: FORM_WORDS[language],
    edit: EDIT_WORDS[language],
  };
}

export type Say = (key: string, values?: Record<string, unknown>) => string;

export type Base<Key> = Key extends `${infer Name}_${'one' | 'many' | 'other'}` ? Name : Key;

/** The words this demo brings. `t` is left for the app's own, so that a key asked of it is one the app has. */
export function story(
  t: Say,
  key: Base<keyof (typeof STORY)['en']>,
  values?: Record<string, unknown>,
): string {
  return t(`adding.${key}`, values);
}

export interface Speech {
  language: Language;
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
      en: { translation: wordsOf('en') },
      [language]: { translation: wordsOf(language) },
    },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(i18n.services.pluralResolver);
  if (i18n.services.formatter != null) {
    followNumberLocales(i18n.services.formatter);
    i18n.services.formatter.addCached('list', (locale) => {
      const list = listFormat(locale, { type: 'conjunction' });

      return (items: string[]) => list.format(items);
    });
  }
  followValueStops(i18n.services.interpolator);
  const speech: Speech = {
    language,
    i18n,
    t: (key, values) => String(i18n.t(key, values ?? {})),
  };
  made.set(language, speech);

  return speech;
}

export function titleOf(t: Say, source: Source): string {
  return t(source === 'pasted' ? 'pastedGuests.title' : 'fromContacts.title');
}

/** At nobody to add the button still says Add guest, as the boards draw it. */
export function addLabel(t: Say, guests: number): string {
  return t('fromContacts.add', { count: Math.max(1, guests) });
}

export function nobodyLeft(t: Say, source: Source): string {
  return t(source === 'pasted' ? 'pastedGuests.allRemoved' : 'fromContacts.allRemoved');
}

/** Which of a longer pick a review holds: the first of it says how the rest will come, and a later one only where it stands. */
export function partWords(t: Say, part: Part): { title: string | null; line: string } | null {
  const { start, end, picked, after } = spanOf(part);
  if (start === 1)
    return after === 0
      ? null
      : {
          title: story(t, 'atATime', { limit: MOST_PICKED }),
          line: `${story(t, 'showing', { shown: end, picked, count: after })} ${story(t, 'whileOpen')}`,
        };

  return {
    title: null,
    line:
      after === 0
        ? story(t, 'last', { count: end - start + 1, picked })
        : `${story(t, 'range', { start, end, picked })} ${story(t, 'afterThis', { left: after })}`,
  };
}

export interface NoticeWords {
  title: string;
  action: string;
}

/** What one review of a longer pick came to, and who is left of it. */
export function restWords(t: Say, rest: Rest): NoticeWords & { line: string } {
  const { leftOut, added, people } = rest;

  return {
    title: t('fromContacts.added', { count: added }),
    action: story(t, 'reviewNext', { count: nextIn(rest) }),
    line: [
      leftOut > 0 ? story(t, 'leftOut', { count: leftOut }) : null,
      story(t, 'toReview', { count: waitingIn(rest), picked: people.length }),
      story(t, 'whileOpen'),
    ]
      .filter((part) => part != null)
      .join(' '),
  };
}

const REGION: Readonly<Record<Language, string>> = {
  en: 'en-GB',
  es: 'es-ES',
  fr: 'fr-FR',
  pt: 'pt-PT',
};
const WHEN = { today: 'whenToday', yesterday: 'whenYesterday', before: 'whenBefore' } as const;

/** When a save was sent, by the event's calendar and clock. */
export interface SentWhen {
  day: SentDay;
  time: string;
  when: string;
}

interface UnsureSaid {
  /** What was sent, and when. */
  sent: string;
  /** The same, as it is said aloud. */
  summary: string;
  refused: NoticeWords & { lines: string[] };
}

function batchSaid(t: Say, { batch, source, draft }: UnsureBatch, { when }: SentWhen): UnsureSaid {
  const count = batch.rows.length;
  const pasted = source === 'pasted';

  return {
    sent: story(t, pasted ? 'pastedSent' : 'contactsSent', { count, when }),
    summary: story(t, pasted ? 'pastedSaid' : 'contactsSaid', { count, when }),
    refused: {
      title: story(t, 'notAdded', { count }),
      lines: [story(t, pasted ? 'pastedNotSaved' : 'contactsNotSaved', { when })],
      action: draft == null ? t('guestList.addGuest') : story(t, 'reviewAgain'),
    },
  };
}

function guestSaid(t: Say, { sent: { draft }, named }: UnsureGuest, when: SentWhen): UnsureSaid {
  const name = named ? draft.fullName.trim() : null;
  const guest = { name, companions: draft.companions.items.length, ...when };
  const sent = sentLine(t, guest);

  return {
    sent,
    summary: sentSaid(t, guest),
    refused: {
      ...(name == null
        ? {
            title: formSays(t, 'namelessNotAdded'),
            lines: [sent, formSays(t, 'namelessNothingSaved')],
          }
        : {
            title: formSays(t, 'notAdded', { name }),
            lines: [formSays(t, 'nothingSaved', { when: when.when })],
          }),
      action: t('guestList.addGuest'),
    },
  };
}

export interface UnsureWords extends NoticeWords {
  lines: string[];
  /** Which save it is, as it is said aloud. */
  summary: string;
}

/** A save nobody confirmed: which it was, and what is known of it. */
export function unsureWords(t: Say, language: Language, one: Unsure, at: ReadAt): UnsureWords {
  const { sentAt, checkedAt, stands } = one;
  const locale = REGION[language];
  const time = writtenTime(sentAt, locale, at.timeZone);
  const date = formatEventShortDay(sentAt, at.timeZone, locale, true);
  const whenOn = (day: SentDay) => ({ day, time, when: story(t, WHEN[day], { time, date }) });
  const saidOn = (day: SentDay) =>
    'sent' in one ? guestSaid(t, one, whenOn(day)) : batchSaid(t, one, whenOn(day));
  const { sent, summary, refused } = saidOn(sentOn(one, at));
  if (stands === 'notSaved') return { ...refused, summary };
  if (stands === 'expired')
    return {
      title: story(t, 'dayUp'),
      lines: [sent, story(t, 'dayUpLine')],
      action: story(t, 'dismiss'),
      summary,
    };
  const checks = checkedAt == null ? 'checkNow' : 'checkAgain';

  return {
    title: story(t, 'lost'),
    lines: [
      sent,
      ...(checkedAt == null
        ? []
        : [story(t, 'checkedAt', { time: writtenTime(checkedAt, locale, at.timeZone) })]),
    ],
    action: story(t, stands === 'checking' ? 'checking' : checks),
    summary,
  };
}

export interface ToldAs extends UnsureWords {
  /** What its button is called. */
  called: string;
  /** Said once a check has found nothing more. */
  checked: string;
  /** The whole of it, read out as one. */
  whole: string;
}

/** Each notice's words, as they stand together: those whose buttons would be called the same say which of them each is. */
export function toldAs(t: Say, language: Language, all: readonly Unsure[], at: ReadAt): ToldAs[] {
  const told = all.map((one) => unsureWords(t, language, one, at));
  /** A guest without a name is told by "Add guest", which a refusal's button says already. */
  const nameOf = ({ action, summary }: UnsureWords) =>
    summary.startsWith(`${action},`) ? summary : story(t, 'actionSaid', { action, summary });
  const names = told.map(nameOf);

  return told.map((words, nth) => {
    const { title, lines, summary } = words;
    const same = names.flatMap((name, other) => (name === names[nth] ? [other] : []));
    const which =
      same.length === 1
        ? summary
        : story(t, 'matchingSaid', {
            baseLabel: summary,
            position: same.indexOf(nth) + 1,
            total: same.length,
          });

    return {
      ...words,
      called: nameOf({ ...words, summary: which }),
      checked: story(t, 'checkedSaid', { summary: which }),
      whole:
        all[nth]?.stands === 'expired'
          ? story(t, 'dayUpSaid', { title, summary, guidance: story(t, 'dayUpLine') })
          : [title, ...lines].join(' '),
    };
  });
}

export function introOf(t: Say, source: Source, rows: number, guests: number): string {
  const first = story(t, source === 'pasted' ? 'fromPaste' : 'fromContacts', {
    count: rows,
  });

  return guests === 0
    ? first
    : `${first} ${story(t, 'nothingUntil', { addLabel: addLabel(t, guests) })}`;
}

export function peopleLine(t: Say, summary: Summary): string | null {
  return summary.places === 0
    ? null
    : story(t, 'people', {
        people: story(t, 'peopleCount', { count: summary.people }),
        guests: story(t, 'guestCount', { count: summary.guests }),
        places: story(t, 'placeCount', { count: summary.places }),
      });
}

export function summaryLine(t: Say, summary: Summary): string | null {
  const parts = [
    summary.fix > 0 ? t('fromContacts.toFixCount', { count: summary.fix }) : null,
    summary.listed > 0 ? story(t, 'listedCount', { count: summary.listed }) : null,
    summary.same > 0 ? story(t, 'sameCount', { count: summary.same }) : null,
  ].filter((part) => part != null);

  return parts.length === 0 ? null : parts.join(' · ');
}

export function noticeOf(t: Say, match: Match, included: boolean): string {
  if (match.kind === 'list') return story(t, included ? 'listedIn' : 'listedOut');

  return story(t, included ? 'sameIn' : 'sameOut', { row: match.firstRow });
}

/** A guest's entry is one line; a companion's is their name over whose companion they are. */
export function entryOf(t: Say, entry: ListEntry): { name: string | null; line: string } {
  if (entry.kind === 'companion')
    return { name: entry.name, line: t('guestList.guestOf', { host: entry.host }) };
  const details = [entry.name, t(`guestList.reply.${entry.state}`), entry.group]
    .filter((part) => part != null)
    .join(' · ');

  return { name: null, line: story(t, 'onTheList', { details }) };
}

export function removeWords(t: Say, said: RemoveSaid): string {
  if (said.kind === 'name') return t('fromContacts.removeRow', { name: said.name });
  if (said.kind === 'row') return story(t, 'removeRow', { row: said.row });

  return story(t, 'removeNameAndRow', { name: said.name, row: said.row });
}

export function removedWords(t: Say, said: RemoveSaid): { line: string; undo: string } {
  const [line, undo] = (
    {
      name: ['removedName', 'undoName'],
      row: ['removedRow', 'undoRow'],
      nameAndRow: ['removedNameAndRow', 'undoNameAndRow'],
    } as const
  )[said.kind];

  return { line: story(t, line, { ...said }), undo: story(t, undo, { ...said }) };
}

export function numberLabel(t: Say, source: Source, one: ContactNumber, at: number): string {
  return source === 'pasted'
    ? t('pastedGuests.numberInLine', { index: at + 1 })
    : contactNumberLabel(one, t);
}

export function numberLine(t: Say, source: Source, row: Row, at: number): string | null {
  const one = row.numbers[at];
  if (one == null || row.numbers.length < 2) return null;

  return t(source === 'pasted' ? 'pastedGuests.numberOf' : 'fromContacts.numberOf', {
    label: numberLabel(t, source, one, at),
    index: at + 1,
    count: row.numbers.length,
  });
}

export interface ProblemLines {
  name: string | null;
  number: string | null;
  email: string | null;
}

export function problemLines(
  t: Say,
  problems: Problems,
  countryName: (code: string) => string,
  country: string,
): ProblemLines {
  return {
    name:
      problems.name === 'blank'
        ? t('fromContacts.nameBlank')
        : problems.name === 'tooLong'
          ? t('guestList.nameTooLong', { most: GUEST_NAME_MAXIMUM })
          : null,
    number: problems.number
      ? t('fromContacts.unreadable', { country: countryName(country || ORG_COUNTRY) })
      : null,
    email: problems.email ? t('forms.emailShape') : null,
  };
}

export interface RowPlace {
  /** What follows a field's own label, kept on one line. */
  shown: string;
  /** The field's name for a screen reader, which starts with the words shown. */
  said: (label: string) => string;
}

/** In one column a row's name can be out of view when one of its fields takes focus, so each field says whose it is. */
export function placeOf(t: Say, name: string, index: number, count: number): RowPlace {
  const place = t('fromContacts.ofPicked', { index, count });

  return {
    shown: `\u00a0· ${place.replaceAll(' ', '\u00a0')}`,
    said: (label) => [label, place, name.trim()].filter((part) => part !== '').join(', '),
  };
}

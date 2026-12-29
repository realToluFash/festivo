import type { Language } from '../addingGuests/addingGuestsWords.ts';

/** What Make live does, as settled on 29 Dec (sc-209435). The app's catalogue has the earlier sentence until the feature is built. */
export const CONFIRM_LINE: Record<Language, string> = {
  en: 'Guests with a personal link can see the event. The organiser sends invitations separately. The event can’t go back to being a draft.',
  es: 'Los invitados podrán ver el evento con su enlace personal. Quien organiza envía las invitaciones por separado. El evento no puede volver a ser un borrador.',
  fr: 'Les invités pourront voir l’événement avec leur lien personnel. L’organisateur envoie les invitations à part. L’événement ne peut pas redevenir un brouillon.',
  pt: 'Os convidados podem ver o evento com a sua ligação pessoal. Quem organiza envia os convites à parte. O evento não pode voltar a ser um rascunho.',
};

/** Where a word wider than its line breaks, as the linguist settled it. */
export const BREAKS: Record<Language, readonly string[]> = {
  en: [],
  es: ['invitacio|nes'],
  fr: ['L’organi|sateur', 'L’évé|nement', 'l’évé|nement'],
  pt: [],
};

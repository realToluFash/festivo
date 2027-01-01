import type { Condition } from './messagesTo.ts';

/** The condition on a party's open meal choices (sc-216614): its words, its sample states, and what To does without menu.read and guests.read. */
export const MEAL_GROUP = 'Guests who still owe a meal choice (sc-216614)';

export const MEAL_STATES = [
  { key: 'mealOption', name: 'The option in Add a condition' },
  { key: 'mealSeeWho', name: 'Its chip, the count and See who' },
  { key: 'mealGroup', name: 'With Is in group, from a saved audience' },
  { key: 'mealNobody', name: 'Nobody matches' },
  {
    key: 'mealNoAccess',
    name: 'Messaging access alone: neither the option nor its saved audience',
  },
  { key: 'mealLost', name: 'Access lost, the picker open' },
  { key: 'mealLostSend', name: 'Access lost, Send refused' },
  { key: 'mealNobodyDue', name: 'Nobody matched when it was due' },
] as const;

export type MealState = (typeof MEAL_STATES)[number]['key'];
export type MealLang = 'en' | 'es' | 'fr' | 'pt';

/** The states each language's words are checked in, at the picker's 360 px. */
export const MEAL_LANG_STATES: readonly MealState[] = [
  'mealOption',
  'mealSeeWho',
  'mealLost',
  'mealLostSend',
];

export const MEAL_LANGS = [
  { lang: 'es', name: 'Spanish' },
  { lang: 'fr', name: 'French' },
  { lang: 'pt', name: 'Portuguese' },
] as const;

/** l10n's words (#216718). The option and its chip share one. */
export const MEAL_WORDS: Record<MealLang, { option: string; refusal: string }> = {
  en: {
    option: 'Has a meal choice pending in their party',
    refusal:
      'You need access to guests’ meal choices to use this condition. Choose another audience.',
  },
  es: {
    option: 'Tiene una elección de menú pendiente en su invitación',
    refusal:
      'Para usar esta condición, necesita acceso a las elecciones de menú de los invitados. Elija otro público.',
  },
  fr: {
    option: 'A un choix de menu en attente sur son invitation',
    refusal:
      'Vous devez avoir accès aux choix de menu des invités pour utiliser cette condition. Choisissez une autre audience.',
  },
  pt: {
    option: 'Tem uma escolha de refeição por fazer no mesmo convite',
    refusal:
      'Para usar esta condição, precisa de acesso às escolhas de refeição dos convidados. Escolha outro público.',
  },
};

export function isMealState(state: string | null): state is MealState {
  return MEAL_STATES.some((one) => one.key === state);
}

export function readsMeals(state: string | null): boolean {
  return state !== 'mealNoAccess' && state !== 'mealLost' && state !== 'mealLostSend';
}

export function asksMeals(conditions: readonly Condition[]): boolean {
  return conditions.includes('mealPending');
}

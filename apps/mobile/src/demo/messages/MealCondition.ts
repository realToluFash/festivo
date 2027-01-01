import type { Condition } from './ToSample.ts';

/** The condition on a party's open meal choices (sc-216614): its words, its sample states, and what To does without menu.read and guests.read. */
export type MealLanguage = 'en' | 'es' | 'fr' | 'pt';

/** l10n's words (#216718). The option and its chip share one. */
export const MEAL_WORDS: Record<MealLanguage, { option: string; refusal: string }> = {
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

/** The states whose words are checked in each language, on an iPhone SE. */
const WORDED = ['mealOption', 'mealSeeWho', 'mealLost', 'mealLostSend'] as const;

type Worded = (typeof WORDED)[number];
type Suffix = 'Es' | 'Fr' | 'Pt';

const LANGUAGES: Record<Suffix, { language: MealLanguage; name: string }> = {
  Es: { language: 'es', name: 'Spanish' },
  Fr: { language: 'fr', name: 'French' },
  Pt: { language: 'pt', name: 'Portuguese' },
};

export const MEAL_TO_STATES = [
  'mealOption',
  'mealSeeWho',
  'mealGroup',
  'mealNobody',
  'mealNoAccess',
  'mealLost',
  'mealLostSend',
  'mealOptionEs',
  'mealSeeWhoEs',
  'mealLostEs',
  'mealLostSendEs',
  'mealOptionFr',
  'mealSeeWhoFr',
  'mealLostFr',
  'mealLostSendFr',
  'mealOptionPt',
  'mealSeeWhoPt',
  'mealLostPt',
  'mealLostSendPt',
] as const;

export type MealToState = (typeof MEAL_TO_STATES)[number];
export type MealBase = Exclude<MealToState, `${Worded}${Suffix}`>;

export const MEAL_NOBODY_DUE = 'mealNobodyDue';

export type MealState = MealToState | typeof MEAL_NOBODY_DUE;

export const MEAL_GROUP =
  'Guests who still owe a meal choice (sc-216614) · phone, tablet portrait and landscape';

const TITLES: Record<MealBase, readonly [string, string]> = {
  mealOption: ['a meal choice pending, the option', 'In Add a condition, after Not sure yet'],
  mealSeeWho: ['a meal choice pending, See who', 'Its chip, 7 guests, and who they are'],
  mealGroup: [
    'a meal choice pending, with a group',
    'From the saved audience Family, meal still to choose: 2 guests',
  ],
  mealNobody: ['a meal choice pending, nobody', 'With Work: Nobody matches, and no See who'],
  mealNoAccess: [
    'a meal choice pending, Messaging access alone',
    'Neither the option nor the saved audience that holds it',
  ],
  mealLost: [
    'a meal choice pending, access lost',
    'The refusal in place of the count; the chip stays until removed',
  ],
  mealLostSend: [
    'a meal choice pending, access lost, Send refused',
    'The refusal beside Send; To with no number, Preview off, the words kept',
  ],
};

function wordedOf(state: MealToState): { base: MealBase; suffix: Suffix | null } {
  for (const suffix of ['Es', 'Fr', 'Pt'] as const) {
    const base = WORDED.find((one) => `${one}${suffix}` === state);
    if (base != null) return { base, suffix };
  }

  return { base: state as MealBase, suffix: null };
}

/** The state a language's board is of, and the language its words are in. */
export function mealStateOf(state: MealToState): { base: MealBase; language: MealLanguage } {
  const { base, suffix } = wordedOf(state);

  return { base, language: suffix == null ? 'en' : LANGUAGES[suffix].language };
}

export const MEAL_BOARDS = {
  ...(Object.fromEntries(
    MEAL_TO_STATES.map((state) => {
      const { base, suffix } = wordedOf(state);
      const [title, what] = TITLES[base];

      return [state, [suffix == null ? title : `${title}, in ${LANGUAGES[suffix].name}`, what]];
    }),
  ) as unknown as Record<MealToState, readonly [string, string]>),
  [MEAL_NOBODY_DUE]: [
    'a meal choice pending, nobody matched when it was due',
    'Sent nothing; greyed, no actions, no Who it reached; in Done',
  ],
} satisfies Record<MealState, readonly [string, string]>;

export function isMealToState(state: string | null): state is MealToState {
  return MEAL_TO_STATES.some((one) => one === state);
}

export function isMealState(state: string | null): state is MealState {
  return state === MEAL_NOBODY_DUE || isMealToState(state);
}

export function asksMeals(conditions: readonly Condition[]): boolean {
  return conditions.includes('mealPending');
}

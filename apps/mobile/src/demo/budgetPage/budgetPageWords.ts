import {
  followNumberLocales,
  followPluralLocales,
  followValueStops,
  formattingLocale,
} from '@soirely/domain';
import { type i18n, type TFunction, createInstance } from 'i18next';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import type { Language } from '../writeToGuests/writeWords.ts';

export type { Language } from '../writeToGuests/writeWords.ts';

/** The spoken Undo is linguist's (#227709). The rest is what the API writes: who marked a payment first, and a reminder's own lines. */
const STORY = {
  en: {
    undoSaid: 'Undo marking as paid: {{vendor}}, {{what}}',
    alreadyPaidBy: '{{name}} has already marked this paid, so nothing has changed.',
    reminderTitle_one: '1 payment overdue, {{count, number}} due in the next 3 days',
    reminderTitle_other: '1 payment overdue, {{count, number}} due in the next 3 days',
    reminderDue: 'due {{date}}',
    reminderWasDue: 'was due {{date}}',
    reminderRow: '{{vendor}} · {{event}} · {{amount}} · {{when}}',
    reminderLastRow: '{{row}} · Overdue · last reminder',
    reminderLast: 'This is the last reminder about {{vendor}}: {{what}}.',
  },
  es: {
    undoSaid: 'Deshacer el registro del pago: {{vendor}}, {{what}}',
    alreadyPaidBy: '{{name}} ya lo había marcado como pagado, así que no ha cambiado nada.',
    reminderTitle_one: '1 pago atrasado, {{count, number}} vence en los próximos 3 días',
    reminderTitle_other: '1 pago atrasado, {{count, number}} vencen en los próximos 3 días',
    reminderDue: 'vence el {{date}}',
    reminderWasDue: 'venció el {{date}}',
    reminderRow: '{{vendor}} · {{event}} · {{amount}} · {{when}}',
    reminderLastRow: '{{row}} · Atrasado · último recordatorio',
    reminderLast: 'Este es el último recordatorio sobre {{vendor}}: {{what}}.',
  },
  fr: {
    undoSaid: 'Annuler l’enregistrement du règlement\u00a0: {{vendor}}, {{what}}',
    alreadyPaidBy: '{{name}} l’a déjà marqué comme réglé\u00a0: rien n’a changé.',
    reminderTitle_one:
      '1 paiement en retard, {{count, number}} à régler dans les 3 prochains jours',
    reminderTitle_other:
      '1 paiement en retard, {{count, number}} à régler dans les 3 prochains jours',
    reminderDue: 'à régler le {{date}}',
    reminderWasDue: 'dû le {{date}}',
    reminderRow: '{{vendor}} · {{event}} · {{amount}} · {{when}}',
    reminderLastRow: '{{row}} · En retard · dernier rappel',
    reminderLast: 'C’est le dernier rappel concernant {{vendor}}\u00a0: {{what}}.',
  },
  pt: {
    undoSaid: 'Anular a marcação como pago: {{vendor}}, {{what}}',
    alreadyPaidBy: '{{name}} já o tinha marcado como pago, por isso nada mudou.',
    reminderTitle_one: '1 pagamento em atraso, {{count, number}} vence nos próximos 3 dias',
    reminderTitle_other: '1 pagamento em atraso, {{count, number}} vencem nos próximos 3 dias',
    reminderDue: 'vence a {{date}}',
    reminderWasDue: 'venceu a {{date}}',
    reminderRow: '{{vendor}} · {{event}} · {{amount}} · {{when}}',
    reminderLastRow: '{{row}} · Em atraso · último lembrete',
    reminderLast: 'Este é o último lembrete sobre {{vendor}}: {{what}}.',
  },
} as const;

export const STORY_WORDS: Readonly<Record<Language, Readonly<Record<string, string>>>> = STORY;

const APP = { en, es, fr, pt } as const;

export interface Speech {
  language: Language;
  locale: string;
  i18n: i18n;
  t: TFunction;
}

type Plain<K> = K extends `${infer Base}_one` ? Base : K extends `${string}_other` ? never : K;

export function story(
  { i18n }: Speech,
  key: Plain<keyof typeof STORY.en>,
  values: Record<string, unknown> = {},
): string {
  return String(i18n.t(`budgetPage.${key}`, values));
}

const made = new Map<string, Speech>();

/** A device's region writes its days as it does and never its amounts, which follow the language. */
export function speechIn(language: Language, region: string | null = null): Speech {
  const key = `${language}-${region ?? ''}`;
  const known = made.get(key);
  if (known != null) return known;
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: { [language]: { translation: { ...APP[language], budgetPage: STORY[language] } } },
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  followPluralLocales(i18n.services.pluralResolver);
  if (i18n.services.formatter != null) followNumberLocales(i18n.services.formatter);
  followValueStops(i18n.services.interpolator);
  const locale =
    region == null ? LOCALE[language] : formattingLocale(language, `${language}-${region}`);
  const speech = { language, locale, i18n, t: i18n.t };
  made.set(key, speech);

  return speech;
}

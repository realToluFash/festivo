import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import type { TrayStage, Waiter } from './HowItsGoingModel.ts';

/** The Sections card in the product's own words for each language, so a row without counts can be read in all four (sc-223966). */
const SERVICE = { en: en.service, es: es.service, fr: fr.service, pt: pt.service } as const;

export type SectionsLang = keyof typeof SERVICE;

export const SECTIONS_LANGS = ['en', 'es', 'fr', 'pt'] as const;

const STAGE: Record<TrayStage, keyof typeof en.service.stage> = {
  Dishing: 'dishing',
  Checked: 'checked',
  'On its way': 'onItsWay',
};

function fill(phrase: string, values: Record<string, string | number>): string {
  return phrase.replace(/\{\{(\w+)(?:, number)?\}\}/gu, (_, name: string) => String(values[name]));
}

export function sectionsLangOf(raw: string | null | undefined): SectionsLang {
  return SECTIONS_LANGS.find((lang) => lang === raw) ?? 'en';
}

export function sectionWords(lang: SectionsLang) {
  const { going, queue, room, stage, team } = SERVICE[lang];
  const one = (n: number) => new Intl.PluralRules(lang).select(n) === 'one';

  return {
    heading: going.sections,
    meta: going.sectionsMeta,
    nobody: going.nobodyOnIt,
    behind: room.behind,
    selected: queue.selected,
    asWell: team.asWell,
    paused: going.paused,
    pause: going.pause,
    pauseLabel: (name: string, table: string) => fill(going.pauseLabel, { name, table }),
    show: (section: string) => fill(queue.showSection, { section }),
    /** With nobody on it, the chip alone says so. */
    title: (section: string, n: number) =>
      n === 0
        ? section
        : fill(room.sectionLine, {
            section,
            people: fill(one(n) ? going.people_one : going.people_other, { count: n }),
          }),
    served: (served: number, due: number) => fill(going.servedOf, { served, due }),
    leftEach: (count: number) =>
      fill(one(count) ? going.leftEach_one : going.leftEach_other, { count }),
    waiter: ({ name, tray }: Pick<Waiter, 'name' | 'tray'>) =>
      tray == null
        ? fill(going.noTray, { name })
        : fill(going.waiterTray, {
            name,
            table: tray.table,
            plates: fill(one(tray.plates) ? going.plates_one : going.plates_other, {
              count: tray.plates,
            }),
            stage: stage[STAGE[tray.stage]],
          }),
  };
}

export type SectionWords = ReturnType<typeof sectionWords>;

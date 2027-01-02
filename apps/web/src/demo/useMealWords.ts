import { narrowLocale } from '@soirely/domain';
import { useSearchParams } from 'react-router';

import { MEAL_WORDS, type MealLang, isMealLang } from './messagesMeal.ts';

/** The meal condition's words in `?locale=`'s language, English without it, so they can be checked in the 360 px picker (sc-216614). */
export function useMealWords(): { lang: MealLang; option: string; refusal: string } {
  const [params] = useSearchParams();
  const asked = params.get('locale');
  const narrowed = asked == null ? 'en' : narrowLocale(asked);
  const lang = isMealLang(narrowed) ? narrowed : 'en';

  return { lang, ...MEAL_WORDS[lang] };
}

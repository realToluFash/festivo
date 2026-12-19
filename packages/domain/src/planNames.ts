import en from '../../../services/api/translations/plan.en.json';
import es from '../../../services/api/translations/plan.es.json';
import fr from '../../../services/api/translations/plan.fr.json';
import pt from '../../../services/api/translations/plan.pt.json';

function planNames(catalogue: typeof en) {
  return {
    free: catalogue['plan.name.free'],
    solo: catalogue['plan.name.solo'],
    agency: catalogue['plan.name.agency'],
    enterprise: catalogue['plan.name.enterprise'],
  } as const;
}

export const PLAN_NAMES = {
  en: planNames(en),
  es: planNames(es),
  fr: planNames(fr),
  pt: planNames(pt),
} as const;

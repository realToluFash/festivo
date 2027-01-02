import { useLocalSearchParams } from 'expo-router';

import { BudgetPageScreen } from '../../src/demo/budgetPage/BudgetPageScreen.tsx';
import { useLanguageUnder } from '../../src/demo/overviewStages/useBehind.ts';

export default function DemoBudgetPage() {
  const { state, words, region, n } = useLocalSearchParams<{
    state?: string;
    words?: string;
    region?: string;
    n?: string;
  }>();
  const key = typeof state === 'string' ? state : undefined;
  const language = useLanguageUnder(typeof words === 'string' ? words : undefined);
  const where = typeof region === 'string' ? region : null;

  return (
    <BudgetPageScreen
      key={`${key}.${language}.${where}.${n ?? ''}`}
      state={key}
      language={language}
      region={where}
    />
  );
}

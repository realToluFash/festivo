import { useLocalSearchParams } from 'expo-router';

import { RecoveryScreen } from '../../src/demo/hoursRecovery/RecoveryScreen.tsx';
import { recoveryStateOf } from '../../src/demo/hoursRecovery/recoveryRules.ts';
import { languageOf } from '../../src/demo/hoursRecovery/recoveryWords.ts';

export default function DemoHoursRecovery() {
  const { state, lang } = useLocalSearchParams<{ state?: string; lang?: string }>();
  const start = { state: recoveryStateOf(state), language: languageOf(lang) };

  return <RecoveryScreen key={JSON.stringify(start)} {...start} />;
}

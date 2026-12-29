import { useLocalSearchParams } from 'expo-router';

import { RequiredFieldsScreen } from '../../src/demo/requiredFields/RequiredFieldsScreen.tsx';
import { formOf, stateOf } from '../../src/demo/requiredFields/requiredFieldsRules.ts';

export default function DemoRequiredFields() {
  const { form, state } = useLocalSearchParams<{ form?: string; state?: string }>();
  const start = { form: formOf(form), state: stateOf(state) };

  return <RequiredFieldsScreen key={JSON.stringify(start)} {...start} />;
}

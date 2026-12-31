import { useLocalSearchParams } from 'expo-router';

import { DatePickerDemo } from '../../src/demo/datePicker/DatePickerDemo.tsx';
import { stateKeyOf } from '../../src/demo/datePicker/datePickerStates.ts';
import { languageOf } from '../../src/demo/writeToGuests/writeWords.ts';

export default function DemoDatePicker() {
  const { state, words, n } =
    useLocalSearchParams<Partial<Record<'state' | 'words' | 'n', string>>>();
  const key = stateKeyOf(state);
  const language = languageOf(words);

  return <DatePickerDemo key={`${key}.${language}.${n ?? ''}`} state={key} language={language} />;
}

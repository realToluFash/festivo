import { useLocalSearchParams } from 'expo-router';

import { ChangeNoteMarksScreen } from '../../src/demo/changeNoteMarks/ChangeNoteMarksScreen.tsx';
import {
  channelsOf,
  languageOf,
  seenOf,
  widthOf,
} from '../../src/demo/changeNoteMarks/changeNoteMarksRules.ts';

export default function DemoChangeNoteMarks() {
  const { width, lang, channels, seen } = useLocalSearchParams<{
    width?: string;
    lang?: string;
    channels?: string;
    seen?: string;
  }>();
  const start = {
    width: widthOf(width),
    language: languageOf(lang),
    channels: channelsOf(channels),
    seen: seenOf(seen),
  };

  return <ChangeNoteMarksScreen key={JSON.stringify(start)} start={start} />;
}

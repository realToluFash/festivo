import { useLocalSearchParams } from 'expo-router';

import { TABS } from '../../src/components/TodayCover.tsx';
import { TextSizeScreen } from '../../src/demo/textSize/TextSizeScreen.tsx';
import {
  languageOf,
  organisationOf,
  partOf,
  textSizeOf,
  weekStateOf,
  widthOf,
} from '../../src/demo/textSize/textSizeRules.ts';

export default function DemoTextSize() {
  const { size, lang, org, width, email, bold, tab, part, week } = useLocalSearchParams<{
    size?: string;
    lang?: string;
    org?: string;
    width?: string;
    email?: string;
    bold?: string;
    tab?: string;
    part?: string;
    week?: string;
  }>();
  const start = {
    size: textSizeOf(size),
    language: languageOf(lang),
    organisation: organisationOf(org),
    width: widthOf(width),
    longEmail: email === 'long',
    bold: bold === 'on',
    at: TABS.find(([name]) => name === tab)?.[0] ?? 'Today',
    part: partOf(part),
    week: weekStateOf(week),
  };

  return <TextSizeScreen key={JSON.stringify(start)} start={start} />;
}

import { useLocalSearchParams } from 'expo-router';

import { NoticeButtonSizeScreen } from '../../src/demo/noticeButtonSize/NoticeButtonSizeScreen.tsx';
import {
  drawnAsOf,
  languageOf,
  stateOf,
} from '../../src/demo/noticeButtonSize/noticeButtonSizeRules.ts';

export default function DemoNoticeButtonSize() {
  const { state, lang, as } = useLocalSearchParams<{
    state?: string;
    lang?: string;
    as?: string;
  }>();
  const start = { state: stateOf(state), language: languageOf(lang), as: drawnAsOf(as) };

  return <NoticeButtonSizeScreen key={JSON.stringify(start)} start={start} />;
}

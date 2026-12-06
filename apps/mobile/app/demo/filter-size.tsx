import { useLocalSearchParams } from 'expo-router';

import { FilterSizeScreen } from '../../src/demo/filterSize/FilterSizeScreen.tsx';
import {
  FILTER_LANGUAGES,
  FILTER_LEVELS,
  FILTER_PICKS,
  FILTER_SIZES,
  FILTER_WIDTHS,
  keyOf,
} from '../../src/demo/filterSize/filterSizeRules.ts';

export default function DemoFilterSize() {
  const { width, size, lang, picks, level } = useLocalSearchParams<{
    width?: string;
    size?: string;
    lang?: string;
    picks?: string;
    level?: string;
  }>();
  const start = {
    width: keyOf(FILTER_WIDTHS, width, 'device'),
    size: keyOf(FILTER_SIZES, size, 'device'),
    language: keyOf(FILTER_LANGUAGES, lang, 'en'),
    picks: keyOf(FILTER_PICKS, picks, 'none'),
    level: keyOf(FILTER_LEVELS, level, 'top'),
  };

  return <FilterSizeScreen key={JSON.stringify(start)} start={start} />;
}

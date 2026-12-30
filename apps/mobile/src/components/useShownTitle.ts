import { useRoute } from 'expo-router';
import { useEffect } from 'react';

import { showTitle } from '../kit/shownTitles.ts';

/** Says what this screen shows at its top, so an event opened over it names it on its ‹ (sc-108272). */
export function useShownTitle(title: string | null): void {
  const { key } = useRoute();

  useEffect(() => showTitle(key, title), [key, title]);
}

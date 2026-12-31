import { router, useNavigation } from 'expo-router';
import { useEffect } from 'react';

import { openedFrom, screenUnder } from './openedFrom.ts';

/** Keeps a top screen within reach of the events opened over it. */
export function useKeptUnder(): void {
  const navigation = useNavigation();
  useEffect(
    () =>
      openedFrom.keep({
        under: () => screenUnder(navigation.getState()?.routes ?? []),
        back: (pages) => router.dismiss(pages),
      }),
    [navigation],
  );
}

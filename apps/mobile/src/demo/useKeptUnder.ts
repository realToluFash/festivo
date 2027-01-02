import { router, useNavigation } from 'expo-router';
import { useEffect } from 'react';

import { openedFrom, screenUnder, upTo } from './openedFrom.ts';

/** Keeps a top screen within reach of the events opened over it. */
export function useKeptUnder(): void {
  const navigation = useNavigation();
  useEffect(() => {
    const routes = (page?: string) => upTo(navigation.getState()?.routes ?? [], page);

    return openedFrom.keep({
      routes,
      under: (page) => screenUnder(routes(page)),
      back: (pages) => router.dismiss(pages),
    });
  }, [navigation]);
}

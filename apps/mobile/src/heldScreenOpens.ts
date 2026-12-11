import { type Href, router } from 'expo-router';
import { useEffect } from 'react';

import { takeHeldScreen } from './heldScreen.ts';

/** In the signed-in frame, as a push tapped signed out opens: past any gate, over where sign-in landed, so Back returns there (sc-149971). */
export function useHeldScreen(userId: string | undefined): void {
  useEffect(() => {
    if (userId == null) return;
    const screen = takeHeldScreen();
    if (screen != null) router.push(screen as Href);
  }, [userId]);
}

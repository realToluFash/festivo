import { Redirect, useLocalSearchParams } from 'expo-router';

import { GuestAppScreen, isGuestScreen } from '../../../src/demo/guestApp/GuestAppScreen.tsx';
import type { GuestParams } from '../../../src/demo/guestApp/guestNav.ts';

export default function GuestAppRoute() {
  const { screen, ...params } = useLocalSearchParams<GuestParams & { screen: string }>();
  if (!isGuestScreen(screen)) return <Redirect href="/demo/guest-app" />;

  return <GuestAppScreen screen={screen} params={params} />;
}

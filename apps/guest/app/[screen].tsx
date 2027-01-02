import { Redirect, useLocalSearchParams } from 'expo-router';

import { GuestAppScreen, isGuestScreen } from '../src/screens/Screens.tsx';
import type { GuestParams } from '../src/state/nav.ts';

export default function ScreenRoute() {
  const { screen, ...params } = useLocalSearchParams<GuestParams & { screen: string }>();
  if (!isGuestScreen(screen)) return <Redirect href="/" />;

  return <GuestAppScreen screen={screen} params={params} />;
}

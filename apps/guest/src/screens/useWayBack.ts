import { useRoute } from 'expo-router';
import { useNavigationState } from 'expo-router/react-navigation';

import { back, type GuestScreen } from '../state/nav.ts';
import { wayBack } from '../state/wayBack.ts';

export function useWayBack(otherwise: GuestScreen): { label: string; onPress: () => void } {
  const { key } = useRoute();
  const label = useNavigationState(({ routes }) => wayBack(routes, key, otherwise));

  return { label, onPress: () => back(otherwise) };
}

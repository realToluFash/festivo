import { router, useLocalSearchParams, useNavigation } from 'expo-router';

import { HowServiceWentScreen } from '../../../src/components/HowServiceWentScreen.tsx';
import { goUpToEvent } from '../../../src/kit/upToEvent.ts';

/** /events/<id>/how-service-went (sc-4029): the night's figures, opened from Overview once service has ended. */
export default function EventHowServiceWent() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const navigation = useNavigation();

  return <HowServiceWentScreen eventId={id} onBack={() => goUpToEvent(navigation, router, id)} />;
}

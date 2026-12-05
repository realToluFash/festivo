import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { ServiceTabs } from '../../../src/components/ServiceTabs.tsx';
import { opensOn, SERVICE_TAB } from '../../../src/kit/serviceTabs.ts';

/** /events/<id>/floor (sc-4021): Floor for whoever works it, with Service beside it for service.manage (sc-4009); ?from=overview or night names the way back (sc-98893), and ?tab=service opens on Service (sc-114856). */
export default function EventFloor() {
  const params = useLocalSearchParams<{ id?: string; from?: string; [SERVICE_TAB]?: string }>();
  const { id = '', from } = params;
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/events/[id]', params: { id } });
  }, [id]);

  return (
    <ServiceTabs
      eventId={id}
      onBack={back}
      from={from === 'overview' || from === 'night' ? from : null}
      opensOn={opensOn(params[SERVICE_TAB])}
    />
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { MyNightScreen } from '../../../src/components/MyNightScreen.tsx';
import { ASK_ON_ARRIVAL, REMINDER_DAY } from '../../../src/kit/cantMakeIt.ts';

/** /events/<id>/my-night (sc-3915): a person's whole night, opened over the event's Overview by Your night; from S3, `day` names the reminder's day and `ask` its Can't make it (sc-112423). */
export default function EventMyNight() {
  const params =
    useLocalSearchParams<
      Partial<Record<'id' | typeof REMINDER_DAY | typeof ASK_ON_ARRIVAL, string>>
    >();
  const id = params.id ?? '';
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/events/[id]', params: { id } });
  }, [id]);

  return (
    <MyNightScreen
      eventId={id}
      onBack={back}
      day={params[REMINDER_DAY]}
      ask={params[ASK_ON_ARRIVAL] === '1'}
    />
  );
}

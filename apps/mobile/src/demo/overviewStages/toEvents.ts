import { type Href, router } from 'expo-router';

import { eventsBehind } from '../eventsHome/eventsBehind.ts';
import { EVENTS_HREF } from './overviewStagesRules.ts';

export function toEvents(): void {
  if (!eventsBehind.goBack()) router.dismissTo(EVENTS_HREF as Href);
}

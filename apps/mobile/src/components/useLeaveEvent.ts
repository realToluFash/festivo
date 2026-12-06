import { router, useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { type EventPageUnder, eventLeave, eventPageUnder, leaveLabel } from '../kit/eventBack.ts';
import { backToEvents } from '../kit/eventTop.ts';
import { SEARCH_HREF, SEARCH_OPENED_WITH } from '../kit/searchLinks.ts';
import { titleShown } from '../kit/shownTitles.ts';

/** The event's ‹, one for its page and for the pages pushed inside it (sc-129079): named for the screen behind the event and going back to it. `opened` is the event's page itself; without it, the event's page is found under this one. */
export function useLeaveEvent(
  eventId: string,
  opened?: { searched: string | undefined; copiedFrom: string | undefined },
) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const stack = navigation.getState();
  const routes = stack?.routes ?? [];
  const index = stack?.index ?? 0;
  const page: EventPageUnder | null =
    opened == null ? eventPageUnder(routes, index, eventId) : { at: index, ...opened };
  const { behind, original, go } = eventLeave(routes, index, page, titleShown);

  const onPress = () => {
    if (go.way === 'pop') {
      if (go.count > 1) router.dismiss(go.count);
      else if (router.canGoBack()) router.back();
      else backToEvents(router);
    } else if (go.way === 'open') {
      const href = `/events/${encodeURIComponent(go.eventId)}` as const;

      if (go.replaces) router.replace(href);
      else router.dismissTo(href);
    } else if (go.way === 'search') {
      const href = { pathname: SEARCH_HREF, params: { [SEARCH_OPENED_WITH]: go.term } } as const;

      if (go.replaces) router.replace(href);
      else router.dismissTo(href);
    } else backToEvents(router);
  };

  return { behind, back: leaveLabel(behind, original, (key) => t(key)), onPress };
}

import { type Href, router } from 'expo-router';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import type { Anchor } from '../../components/Summary.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { bellOpens } from '../events/opener.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { measuredUnder } from '../measuredUnder.ts';
import { openOnceSettled } from '../menuSettles.ts';
import { BellPlace } from '../messages/BellPlace.tsx';
import { SAMPLE_EVENT_ID } from '../messages/MessagesSample.ts';
import { withOver } from '../openedFrom.ts';
import { useKeptUnder } from '../useKeptUnder.ts';
import { ANOTHER, keepAnother } from './anotherEvent.ts';
import { guestsHref } from './overviewStagesLinks.ts';
import { eventHref } from './overviewStagesRules.ts';
import { TOLD } from './overviewStagesSample.ts';
import { visitNow } from './overviewStagesVisit.ts';
import { useEventWays, useToGuests } from './useEventWays.ts';

const MENU_AFTER_MS = 300;

export interface StageBell {
  onBell: () => void;
  bellRef: RefObject<ViewInstance | null>;
  place: ReactNode;
  /** The phone's list stands over the page, and the ways back close it. */
  covered: (() => void) | null;
}

/** The bell of an event's pages. On a phone its list stays under what it opens, so ‹ there reads Notifications and comes back to it. An iPad's closes: another event is opened over this one and ‹ reads Event, and what is about this one is shown here (sc-190507, sc-84453). */
export function useStageBell(id: string): StageBell {
  useKeptUnder();
  const { layout, openSection } = useShell();
  const phone = layout === 'phone';
  const seen = visitNow().events[id];
  const told = seen?.told ?? TOLD.planning;
  const toGuests = useToGuests(told);
  const ways = useEventWays(seen ?? { state: 'planning', told, bar: null, allOpen: false });
  const bellRef = useRef<ViewInstance>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<Anchor | null>(null);
  const [allRead, setAllRead] = useState(false);

  useEffect(() => {
    if (!open || phone) return undefined;
    return openOnceSettled(measuredUnder(bellRef), setAt, MENU_AFTER_MS);
  }, [open, phone]);

  const over = (href: string) =>
    router.push(withOver(href, phone ? 'notifications' : 'event') as Href);
  const close = () => setOpen(false);
  const onItem = (key: string) => {
    if (!phone) close();
    if (key === 'security') {
      openSection('security');
      return;
    }
    if (key === ANOTHER.key) {
      keepAnother();
      over(eventHref(ANOTHER.id));
      return;
    }
    const replies = bellOpens(key) === 'guests';
    if (phone || id !== SAMPLE_EVENT_ID)
      over(replies ? guestsHref(SAMPLE_EVENT_ID, 'changed') : eventHref(SAMPLE_EVENT_ID));
    else if (replies) toGuests('changed');
    else ways[AREA_WORDS.overview]?.();
  };

  return {
    onBell: () => setOpen(true),
    bellRef,
    covered: phone && open ? close : null,
    place: (
      <BellPlace
        open={open}
        phone={phone}
        at={open ? at : null}
        opener={bellRef}
        push={false}
        state="bell"
        allRead={allRead}
        onAllRead={() => setAllRead(true)}
        onClose={close}
        onSettings={() => openSection('notifications')}
        onItem={onItem}
        another={id === ANOTHER.id ? null : ANOTHER}
      />
    ),
  };
}

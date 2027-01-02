import { formattingLocale } from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { type Href, router } from 'expo-router';
import { type ReactNode, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { DuplicateScreen } from '../events/EventLifecycle.tsx';
import { withOver } from '../openedFrom.ts';
import { keepCopy } from './anotherEvent.ts';
import { eventHref } from './overviewStagesRules.ts';
import type { Told } from './overviewStagesSample.ts';

/** The app's Duplicate over the event. The copy is opened over its original, which its ‹ Event goes back to (sc-190507). */
export function useCopying(told: Told): {
  open: (from: ViewInstance | null) => void;
  screen: ReactNode;
} {
  const [asked, setAsked] = useState({ open: false, times: 0 });
  const opener = useRef<ViewInstance | null>(null);
  const close = () => setAsked((was) => ({ ...was, open: false }));

  return {
    open: (from) => {
      opener.current = from;
      setAsked((was) => ({ open: true, times: was.times + 1 }));
    },
    screen: asked.times > 0 && (
      <DuplicateScreen
        key={asked.times}
        open={asked.open}
        event={told.event}
        locale={formattingLocale('en', getLocales()[0]?.languageTag)}
        start={null}
        guests={told.guests.list - told.guests.companions}
        people={told.guests.list}
        permissions={['events.read', 'events.create']}
        opener={opener}
        onClose={close}
        onCreated={(copy) => {
          close();
          router.push(withOver(eventHref(keepCopy(copy)), 'event') as Href);
        }}
      />
    ),
  };
}

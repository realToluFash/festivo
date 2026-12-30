import { router, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';

import type { Looking } from '../../components/settingsShell.ts';
import { useCurrentPlace } from '../OrgSwitcher.tsx';
import { lookingAs } from '../settings/sample.ts';
import { AS_MEMBER, AS_OWNER, EFE, IRE, TodayHomeShell } from '../todayHome/TodayHomeRoute.tsx';
import { type Language, languageOf, speechIn } from '../todayHome/todayHomeSpeech.ts';
import { eventsBehind, pagesToEvents } from './eventsBehind.ts';
import type { EventsLink } from './eventsHomeLinks.ts';
import { EventsHomeScreen } from './EventsHomeScreen.tsx';
import { type StateName, type Who, startOf } from './eventsHomeStates.ts';

const TOMI: Looking = {
  name: 'Tomi Adisa',
  initials: 'TA',
  email: 'tomi@ire.events',
  role: 'Member',
};

const LOOKING: Record<Who, Looking> = { host: lookingAs('owner'), efe: EFE, tomi: TOMI };

function useKeptBehind(): void {
  const navigation = useNavigation();
  useEffect(
    () =>
      eventsBehind.keep(() => {
        const pages = pagesToEvents(navigation.getState()?.routes ?? []);
        if (pages == null) return false;
        if (pages > 0) router.dismiss(pages);

        return true;
      }),
    [navigation],
  );
}

function Shown({ state, language }: { state: StateName; language: Language }) {
  const place = useCurrentPlace();

  return (
    <EventsHomeScreen
      key={place?.id}
      state={state}
      language={language}
      holds={place == null || place.id === IRE.id}
    />
  );
}

/** /demo/events, with ?state= for each of its states and ?words= for their language. */
export function EventsHomeRoute({ state, link }: { state: StateName; link: EventsLink }) {
  const language = languageOf(link.words);
  const { who } = startOf(state);
  useKeptBehind();

  return (
    <I18nextProvider key={`${state}.${language}.${link.n ?? ''}`} i18n={speechIn(language).i18n}>
      <TodayHomeShell
        at="Events"
        looking={LOOKING[who]}
        places={link.state == null ? null : who === 'host' ? AS_OWNER : AS_MEMBER}
      >
        <Shown state={state} language={language} />
      </TodayHomeShell>
    </I18nextProvider>
  );
}

import { type Href, router } from 'expo-router';

import type { Shell, ShellSection } from '../../components/settingsShell.ts';
import type { Tab } from '../../components/TodayCover.tsx';
import type { SampleEvent } from '../events/EventsSample.ts';
import { openedFrom } from '../openedFrom.ts';
import { eventHref } from '../overviewStages/overviewStagesRules.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { startVisit } from '../overviewStages/overviewStagesVisit.ts';
import { settingsHref } from '../settings/Route.tsx';
import { ENQUIRY, NOW } from './newEventSample.ts';
import type { Opener } from './newEventStates.ts';

const HOME: Readonly<Record<Opener, { href: string; tab: Tab }>> = {
  today: { href: '/demo/today', tab: 'Today' },
  events: { href: '/demo/events', tab: 'Events' },
  calendar: { href: '/demo/calendar', tab: 'Calendar' },
  enquiry: { href: `/demo/enquiries/${ENQUIRY.id}?state=open-admin`, tab: 'Today' },
};

export const tabOf = (opener: Opener): Tab => HOME[opener].tab;

/** Back to where it was opened from: the page still there under it, or that page anew. */
export function backTo(opener: Opener): void {
  if (opener !== 'enquiry' && openedFrom.goBack(opener)) return;
  router.dismissTo(HOME[opener].href as Href);
}

export type Ways = Pick<Shell, 'onTab' | 'openSection' | 'toSettings'>;

const toSettings = () => router.replace(settingsHref('owner', null));

/** The shell's own way to Settings goes over the page, and Back from there would come upon what was left. */
export const WAYS: Ways = {
  onTab: (tab) => {
    if (tab === 'Settings') toSettings();
    else backTo(tab === 'Today' ? 'today' : tab === 'Events' ? 'events' : 'calendar');
  },
  openSection: (section: ShellSection) => router.replace(settingsHref('owner', section)),
  toSettings,
};

/** The event in a visit of its own, with nobody on its guest list yet, and its Overview in this page's place. */
export function openCreated(event: SampleEvent): void {
  const told = { ...TOLD.setup, event, now: NOW };
  startVisit({ state: 'setup', told, bar: null, allOpen: false }, [], (visit) => ({
    ...visit,
    justMade: true,
  }));
  router.replace(eventHref(event.id) as Href);
}

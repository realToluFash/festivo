import i18next from 'i18next';

import type { SampleEvent } from './events.ts';
import type { DemoLink } from './settings.ts';

/** An event's name with nowhere to break, at the length sc-219607 checks. */
export const LONG_NAME = 'W'.repeat(120);

export function serviceEvent(event: SampleEvent, state: string | null): SampleEvent {
  return state === 'longName' ? { ...event, name: LONG_NAME } : event;
}

/** The breadcrumb's own words from the product's catalogue; the page under it stays in the board's English. */
export function serviceCrumb(locale: string | null): { events: string; service: string } {
  const t = i18next.getFixedT((locale ?? 'en').slice(0, 2));

  return { events: t('schedule.events'), service: t('eventNav.service') };
}

const AT = '/demo/events/evt-wed-4/service';

export const SERVICE_CRUMB_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'At 320, 337 to 342 and 375 (narrow the window)',
    states: [
      { to: `${AT}?locale=en-GB`, name: 'The breadcrumb, read in en-GB' },
      { to: `${AT}?locale=es-ES`, name: 'The breadcrumb, read in es-ES' },
      { to: `${AT}?locale=fr-FR`, name: 'The breadcrumb, read in fr-FR' },
      { to: `${AT}?locale=pt-BR`, name: 'The breadcrumb, read in pt-BR' },
      {
        to: `${AT}?state=longName&locale=fr-FR`,
        name: 'An event’s name of 120 letters with no space, read in fr-FR',
      },
    ],
  },
];

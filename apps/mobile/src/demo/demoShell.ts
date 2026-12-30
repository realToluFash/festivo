import type { Opens, TodayShell } from '../components/todayShell.ts';
import { useOrgOpener } from './OrgSwitcher.tsx';
import { SAMPLE } from './samples.ts';
import { EVENTS, type EventKey } from './today.ts';

const DEMO_WORDS: Record<Exclude<Opens['to'], 'event' | 'runOfShow'>, string> = {
  calendar: 'Calendar has its own design.',
  events: 'Events has its own design.',
  create: 'Create an event has its own design.',
  notifications: 'Notifications have their own design.',
  search: 'Search has its own design.',
  account: 'Your account has its own design.',
};

/** What the demo has drawn, opened in place of the toast. */
export interface DemoOpens {
  events?: (() => void) | undefined;
  calendar?: (() => void) | undefined;
  event?: ((key: EventKey) => void) | undefined;
  /** Any event the page lists, by its id. */
  anyEvent?: ((id: string) => void) | undefined;
  search?: (() => void) | undefined;
}

function eventKeyOf(id: string): EventKey | undefined {
  return (Object.keys(EVENTS) as EventKey[]).find((key) => key === id);
}

/** The demo's shell: its sample organisation and person, and a toast for what is not drawn. */
export function demoShell(tell: (words: string) => void, drawn: DemoOpens = {}): TodayShell {
  return {
    organisation: SAMPLE.organisation,
    person: { name: SAMPLE.name, role: 'Owner' },
    unread: 3,
    creates: true,
    search: true,
    useOrgOpener,
    open: (opens) => {
      const named = opens.to === 'event' || opens.to === 'runOfShow';
      const key = named ? eventKeyOf(opens.id) : undefined;

      if (opens.to === 'event' && drawn.anyEvent != null) drawn.anyEvent(opens.id);
      else if (opens.to === 'events' && drawn.events != null) drawn.events();
      else if (opens.to === 'calendar' && drawn.calendar != null) drawn.calendar();
      else if (opens.to === 'search' && drawn.search != null) drawn.search();
      else if (key != null && drawn.event != null) drawn.event(key);
      else tell(named ? `${opens.name} has its own design.` : DEMO_WORDS[opens.to]);
    },
  };
}

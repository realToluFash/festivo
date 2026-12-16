import { Link, useSearchParams } from 'react-router';
import type { ReactNode } from 'react';

import { DeskEvents } from '../components/DeskEvents.tsx';
import { DeskPersonFace, type DeskPerson, DeskSidebar } from '../components/DeskSidebar.tsx';
import { sampleEvents, TODAY_IDS } from './events.ts';
import { Glyph, type GlyphName } from '../components/Glyph.tsx';
import { DemoBell } from './DemoBell.tsx';
import { OrgSwitcher } from './OrgSwitcher.tsx';
import { BarMenu } from './PhoneBar.tsx';
import { usePhoneBar } from './phoneBar.ts';
import { SearchRow } from './Search.tsx';
import { usePaused, useWhere } from './switcher.ts';
import { SAMPLE } from './rules.ts';
import { EVENTS, type EventKey } from './today.ts';
import './narrowDesk.css';
import './wideDesk.css';
import './deskReflow.css';
import type { Tell } from '../components/SettingsParts.tsx';
import type { ShownEvent } from '../components/today.ts';

const PLACES: readonly (readonly [string, GlyphName])[] = [
  ['Today', 'today'],
  ['Events', 'events'],
  ['Calendar', 'calendar'],
  ['Menu library', 'menu'],
];

const WITH_ENQUIRIES: readonly (readonly [string, GlyphName])[] = [
  ...PLACES.slice(0, 2),
  ['Enquiries', 'message'],
  ...PLACES.slice(2),
];

const PLACE_PATHS: Readonly<Record<string, string>> = {
  Today: '/demo/today',
  Events: '/demo/events',
  Enquiries: '/demo/enquiries',
  Calendar: '/demo/calendar',
  'Menu library': '/demo/menu-library',
};

const LOCKED_NAME = 'Enquiries, available on Solo';

/** Two-factor overdue grants nothing, so only the places that need no permission stay, as the product's sidebar has it (sc-609, sc-93443). */
const OPEN_TO_ALL: readonly string[] = ['Today', 'Events', 'Calendar'];

const FOLAKE: DeskPerson = { name: SAMPLE.name, initials: 'FA', role: 'Owner' };

/** `?sidebar=none` lists nothing and `?sidebar=many` all twenty sample events, past ones borrowed only for length, longer than the sidebar at 1280 × 800, on every screen that has it (sc-39290). */
function sideEvents(events: readonly EventKey[], asked: string | null): ShownEvent[] {
  if (asked === 'none') return [];
  if (asked === 'many') return sampleEvents().map(({ id, name, mesh }) => ({ id, name, mesh }));

  return events.map((key) => ({ id: TODAY_IDS[key], name: EVENTS[key].name, mesh: key }));
}

/** The iPad's sidebar at a desk: the places, your events by colour, and the person at its foot. With no events it has no heading; a list longer than the sidebar scrolls inside it, under the places and over the foot. Events, Calendar or Settings selects its place; Settings names who is looking. */
export function TodaySidebar({
  events,
  tell,
  onToday,
  settings = false,
  listing = false,
  calendar = false,
  library = false,
  hideLibrary = false,
  person = FOLAKE,
  inert = false,
  phone = false,
  enquiries = false,
  free = false,
  bell,
}: {
  events: readonly EventKey[];
  tell: Tell;
  onToday?: () => void;
  settings?: boolean;
  listing?: boolean;
  calendar?: boolean;
  library?: boolean;
  hideLibrary?: boolean;
  person?: DeskPerson | undefined;
  inert?: boolean;
  /** At 40rem and under the sidebar is the phone's bar: the switcher and Menu (sc-13413), as on Today, Events and Calendar (sc-57468). */
  phone?: boolean;
  /** On Enquiries, which an Enterprise organisation has right after Events (sc-31226). */
  enquiries?: boolean;
  /** A Free organisation keeps Enquiries with a padlock after the word, opening its locked page (pm, 17 Dec, reversing sc-31226 on the web); every other screen of the sample is Enterprise, and `?plan=free` shows any of them as Free. */
  free?: boolean;
  /** At 40rem and under on Settings, the bell at the bar's end, after Menu, as the product's shell has it (sc-13413). */
  bell?: ReactNode;
}) {
  const [params] = useSearchParams();
  const shown = usePaused() ? { ...person, role: null } : person;
  const listed = sideEvents(events, params.get('sidebar'));
  const { overdue } = useWhere();
  const onFree = free || params.get('plan') === 'free';
  const places = overdue
    ? WITH_ENQUIRIES.filter(([label]) => OPEN_TO_ALL.includes(label))
    : WITH_ENQUIRIES;
  const locked = (label: string): boolean => onFree && label === 'Enquiries';
  const pathOf = (label: string): string =>
    locked(label) ? '/demo/enquiries?plan=free' : (PLACE_PATHS[label] ?? '/demo/today');
  const shownPlaces = places.filter(([label]) => !hideLibrary || label !== 'Menu library');
  const bar = usePhoneBar();
  const placeOn = (label: string): boolean =>
    label === 'Events'
      ? listing
      : label === 'Enquiries'
        ? enquiries
        : label === 'Calendar'
          ? calendar
          : label === 'Menu library'
            ? library
            : !(settings || listing || calendar || library || enquiries);

  return (
    <DeskSidebar
      label="Soirely"
      inert={inert}
      pill={<OrgSwitcher tell={tell} toast={settings} />}
      foot={
        <>
          <Link
            className={settings ? 'today-place is-on' : 'today-place'}
            to={settings || overdue ? '/demo/settings' : '/demo'}
            aria-current={settings ? 'page' : undefined}
          >
            <Glyph name="settings" />
            Settings
          </Link>
          <button
            type="button"
            className="today-person"
            aria-label={shown.role == null ? shown.name : `${shown.name}, ${shown.role}`}
            onClick={() => tell('Your account has its own design.')}
          >
            <DeskPersonFace person={shown} />
          </button>
        </>
      }
    >
      {(phone || bar) && (
        <BarMenu person={shown} settingsOn={settings} tell={tell}>
          {(close) => (
            <ul className="today-places">
              {shownPlaces.map(([label, glyph]) => {
                const on = placeOn(label);

                return (
                  <li key={label}>
                    <Link
                      className={on ? 'today-place is-on' : 'today-place'}
                      to={pathOf(label)}
                      aria-current={on ? 'page' : undefined}
                      aria-label={locked(label) ? LOCKED_NAME : undefined}
                      onClick={close}
                    >
                      <Glyph name={glyph} />
                      {label}
                      {locked(label) && <Glyph name="lock" size={14} />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </BarMenu>
      )}
      {bar ? <DemoBell tell={tell} /> : phone && bell}
      <SearchRow />
      <ul className="today-places">
        {shownPlaces.map(([label, glyph]) => {
          const on = placeOn(label);

          return (
            <li key={label}>
              {label === 'Today' && on ? (
                <button
                  type="button"
                  className="today-place is-on"
                  aria-current="page"
                  onClick={() => onToday?.()}
                >
                  <Glyph name={glyph} />
                  {label}
                </button>
              ) : (
                <Link
                  className={on ? 'today-place is-on' : 'today-place'}
                  to={pathOf(label)}
                  aria-current={on ? 'page' : undefined}
                  aria-label={locked(label) ? LOCKED_NAME : undefined}
                >
                  <Glyph name={glyph} />
                  {label}
                  {locked(label) && <Glyph name="lock" size={14} />}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <DeskEvents heading="Your events" events={listed} to={(id) => `/demo/events/${id}`} />
    </DeskSidebar>
  );
}

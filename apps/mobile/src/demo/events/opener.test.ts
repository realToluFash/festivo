import { describe, expect, it } from 'vitest';

import { backWordSize, nameOrBack, pillBack } from '../../layout/focusedHeader.ts';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import {
  BACK_KEY,
  BEHIND_BOARDS,
  type BackScreen,
  EVENT_BEHIND,
  OPENERS,
  backName,
  backHref,
  backScreenOf,
  openerOf,
  type Opened,
  openersFor,
  opensOver,
  wayBack,
  withFrom,
} from './opener.ts';

const wordAt = (catalogue: unknown, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (at, part) =>
        at != null && typeof at === 'object' ? (at as Record<string, unknown>)[part] : undefined,
      catalogue,
    );

describe('‹ names the screen behind the event (sc-83008)', () => {
  it('reads Events for its list, Happening now and anything with nothing in the app behind it', () => {
    for (const opener of [
      'events',
      'happeningNow',
      'outside',
      'notificationStart',
      'signIn',
    ] as const)
      for (const layout of ['phone', 'portrait'] as const)
        expect(backScreenOf(opener, layout)).toBe('events');
    expect(backScreenOf(null, 'phone')).toBe('events');
    expect(backScreenOf(openerOf('nowhere'), 'portrait')).toBe('events');
  });

  it('names Today and the Calendar for an event New event made from them', () => {
    expect(backScreenOf('todayNew', 'phone')).toBe('today');
    expect(backScreenOf('calendarNew', 'portrait')).toBe('calendar');
  });

  it('reads Audit log on an iPad, where the entry sits beside the log, and Entry on a phone', () => {
    expect(backScreenOf('audit', 'portrait')).toBe('auditLog');
    expect(backScreenOf('audit', 'phone')).toBe('entry');
  });

  it('names Notifications on a phone and the screen under the bell on an iPad, where it is a popover', () => {
    expect(backScreenOf('notifications', 'phone')).toBe('notifications');
    for (const layout of ['portrait', 'landscape'] as const)
      expect(backScreenOf('notifications', layout)).toBe('today');
  });

  it('says only the unmatched openers have nothing in the app behind them', () => {
    expect(OPENERS.filter((opener) => !opensOver(opener))).toEqual([
      'outside',
      'notificationStart',
      'signIn',
    ]);
    expect(opensOver(null)).toBe(false);
  });

  it('takes every word from a key all four locales already have', () => {
    for (const catalogue of [en, es, fr, pt])
      for (const key of Object.values(BACK_KEY))
        expect(typeof wordAt(catalogue, key), key).toBe('string');
  });

  it('reads the Spanish the board draws', () => {
    const spanish: Record<BackScreen, string> = {
      today: 'Hoy',
      events: 'Eventos',
      calendar: 'Calendario',
      search: 'Buscar',
      notifications: 'Notificaciones',
      auditLog: 'Registro de auditoría',
      entry: 'Entrada',
      event: 'Evento',
      whosHere: 'Quién está aquí',
      settings: 'Ajustes',
      untitled: 'Volver',
    };
    for (const [screen, words] of Object.entries(spanish))
      expect(wordAt(es, BACK_KEY[screen as BackScreen])).toBe(words);
    expect(wordAt(es, 'eventsScreen.refreshing')).toBe('Actualizando…');
  });

  it('adds what the event was opened over to its link, and that it is under the event', () => {
    expect(withFrom('/demo/events/evt-1', 'today')).toBe('/demo/events/evt-1?from=today&pushed=1');
    expect(withFrom('/demo/events/evt-1?area=schedule', 'calendar')).toBe(
      '/demo/events/evt-1?area=schedule&from=calendar&pushed=1',
    );
    expect(openerOf('search')).toBe('search');
  });

  it('lists every opener, the iPhone SE in Spanish and the move over Today', () => {
    for (const opener of OPENERS)
      expect(BEHIND_BOARDS.some(({ href }) => href.endsWith(`from=${opener}`))).toBe(true);
    expect(BEHIND_BOARDS.map(({ href }) => href)).toContain(
      '/demo/events/evt-wed-4?from=notifications&lang=es&refreshing=1',
    );
    expect(BEHIND_BOARDS.map(({ href }) => href)).toContain(
      '/demo/events/evt-wed-4?link=moved&from=today',
    );
  });

  const opened = (opener: Opened['opener'], more: Partial<Opened> = {}): Opened => ({
    opener,
    pushed: false,
    term: null,
    spanish: false,
    refreshing: false,
    ...more,
  });

  it('goes back only when the screen it names was pushed under the event', () => {
    expect(wayBack('today', 'today', opened('today', { pushed: true }))).toBe('back');
    expect(
      wayBack('notifications', 'notifications', opened('notifications', { pushed: true })),
    ).toBe('back');
  });

  it('goes straight to Today from the bell on an iPad, whose popover is not under the event', () => {
    expect(wayBack('today', 'notifications', opened('notifications', { pushed: true }))).toBe(
      '/demo/today',
    );
  });

  it('goes straight to the screen from the page list, where nothing of it is under the event', () => {
    expect(wayBack('today', 'today', opened('today'))).toBe('/demo/today');
    expect(wayBack('calendar', 'calendar', opened('calendar'))).toBe('/demo/calendar');
    expect(wayBack('auditLog', 'audit', opened('audit'))).toBe(
      '/demo/settings/data-and-control/audit-log',
    );
  });

  it('opens Events, Today and the Calendar in the event’s language, and the rest as they are (sc-190507)', () => {
    expect(backHref('events', 'fr')).toBe('/demo/events?words=fr');
    expect(backHref('events', 'en')).toBe('/demo/events');
    expect(wayBack('today', 'today', opened('today'), 'fr')).toBe('/demo/today?words=fr');
    expect(wayBack('calendar', 'calendar', opened('calendar'), 'pt')).toBe(
      '/demo/calendar?words=pt',
    );
    expect(wayBack('settings', 'settings', opened('settings'), 'es')).toBe('/demo/settings');
  });

  it('goes straight to the screen the picker chose, whatever pushed the event', () => {
    expect(wayBack('calendar', 'calendar', opened('today', { pushed: true }))).toBe(
      '/demo/calendar',
    );
  });

  it('reopens Search with what was typed when an iPad closed its palette', () => {
    expect(wayBack('search', 'search', opened('search', { term: 'ada obi' }))).toBe(
      '/demo/search?q=ada%20obi',
    );
    expect(wayBack('search', 'search', opened('search'))).toBe('/demo/search');
  });

  it('reads Events, as today, with nothing in the app behind it', () => {
    expect(wayBack('events', 'outside', opened('outside', { pushed: true }))).toBe('events');
  });

  it('never marks the page list’s rows as pushed', () => {
    for (const { href } of BEHIND_BOARDS) expect(href).not.toContain('pushed=');
  });
});

describe('‹ names whatever screen is behind the event (sc-108272)', () => {
  const words = (key: string) => String(wordAt(en, key));

  it('names Who’s here and Settings by their own titles, on a phone and upright', () => {
    for (const layout of ['phone', 'portrait'] as const) {
      expect(backName(backScreenOf('whosHere', layout), words)).toBe('Who’s here');
      expect(backName(backScreenOf('settings', layout), words)).toBe('Settings');
    }
  });

  it('keeps a name that sits whole and reads Back, never a smaller name, once it would not', () => {
    const back = pillBack(1.5);
    const word = 140;
    const whole = back.sides + (back.glyph / back.least) * back.full + word;

    expect(nameOrBack(back, word, whole + 20)).toBe('name');
    expect(backWordSize(back, word, whole - 40)).toBeLessThan(back.full);
    expect(nameOrBack(back, word, whole - 40)).toBe('back');
  });

  it('reads Back at the default text size, where the word cannot step down, once the name would be cut (sc-110944)', () => {
    const back = pillBack(1);
    const word = 330;
    const room = 300;

    expect(backWordSize(back, word, room)).toBe(back.full);
    expect(nameOrBack(back, word, room)).toBe('back');
  });

  it('has no name for a screen with no title, so ‹ reads Back', () => {
    expect(backName(backScreenOf('untitled', 'phone'), words)).toBeNull();
    expect(wordAt(es, 'frame.back')).toBe('Volver');
  });

  it('goes back to the screen behind as it was left', () => {
    for (const opener of ['whosHere', 'settings', 'untitled'] as const) {
      expect(opensOver(opener)).toBe(true);
      expect(
        wayBack(backScreenOf(opener, 'phone'), opener, {
          opener,
          pushed: true,
          term: null,
          spanish: false,
          refreshing: false,
        }),
      ).toBe('back');
    }
  });

  it('lists Who’s here in Spanish for the iPhone SE', () => {
    expect(BEHIND_BOARDS.map(({ href }) => href)).toContain(
      '/demo/events/evt-wed-4?from=whosHere&lang=es',
    );
  });
});

describe('‹ on an event the bell opened over another event, on an iPad (sc-84453)', () => {
  const pushed: Opened = {
    opener: 'eventBell',
    pushed: true,
    term: null,
    spanish: false,
    refreshing: false,
  };

  it('reads Event on an iPad, the word a copy already uses', () => {
    for (const opener of ['eventBell', 'eventBellGone'] as const) {
      expect(backScreenOf(opener, 'portrait')).toBe('event');
      expect(backScreenOf(opener, 'landscape')).toBe('event');
    }
    expect(BACK_KEY.event).toBe('timeline.backToEvent');
    expect(wordAt(en, BACK_KEY.event)).toBe('Event');
  });

  it('is not offered on a phone, whose bell is its own screen', () => {
    expect(openersFor('phone')).not.toContain('eventBell');
    expect(openersFor('phone')).not.toContain('eventBellGone');
    expect(openersFor('portrait')).toContain('eventBell');
    expect(backScreenOf('eventBell', 'phone')).toBe('notifications');
  });

  it('goes back to the event behind as it was left, or to its area with its filter', () => {
    expect(wayBack('event', 'eventBell', pushed)).toBe('back');
    expect(wayBack('event', 'eventBell', { ...pushed, pushed: false })).toBe(EVENT_BEHIND);
    expect(EVENT_BEHIND).toContain('area=guests');
    expect(EVENT_BEHIND).toContain('filter=coming');
  });

  it('still goes back when the event behind was deleted, and that page says so', () => {
    expect(wayBack('event', 'eventBellGone', { ...pushed, opener: 'eventBellGone' })).toBe(
      '/demo/events/evt-party-2?area=guests&state=eventDeleted',
    );
  });

  it('lists the bell over the event already open', () => {
    expect(BEHIND_BOARDS.map(({ href }) => href)).toContain(
      '/demo/events/evt-wed-4?from=today&bell=open',
    );
  });
});

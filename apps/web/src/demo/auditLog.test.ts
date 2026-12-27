import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

import {
  ASSISTED_WORDS,
  AUDIT_STATES,
  TYPES,
  ALL_TYPES,
  TYPE_WORDS,
  ENTRIES,
  NO_FILTERS,
  auditStart,
  byDay,
  datesFault,
  downloading,
  exportOutcome,
  factsOf,
  matching,
  rangeWords,
  timeOf,
} from './auditLog.ts';
import { DATA_CONTROL_PAGES } from './dataControlPages.ts';
import { guestsStart } from './guests.ts';

const LOCALE = 'en-US';
const LONDON = 'Europe/London';
const entry = (id: string) => {
  const found = ENTRIES.find((one) => one.id === id);
  if (found == null) throw new Error(id);

  return found;
};
const facts = (id: string) =>
  Object.fromEntries(factsOf(entry(id), LOCALE, LONDON).map((fact) => [fact.label, fact.value]));

describe('Audit log (sc-611)', () => {
  it('lists the entries by day, newest first, today’s day saying so', () => {
    expect(byDay(ENTRIES, LOCALE, LONDON).map((day) => [day.heading, day.entries.length])).toEqual([
      ['Today · Monday, Oct 19', 4],
      ['Sunday, Oct 18', 10],
      ['Saturday, Oct 17', 2],
      ['Friday, Oct 16', 9],
      ['Thursday, Oct 15', 3],
      ['Wednesday, Oct 14', 5],
      ['Friday, Oct 9', 1],
      ['Tuesday, Oct 6', 2],
    ]);
    expect(timeOf(entry('download'), LOCALE, LONDON)).toBe('10:05');
    expect(timeOf(entry('invited'), LOCALE, LONDON)).toBe('18:05');
  });

  it('filters by person, type, event and dates, together', () => {
    const signIn = matching(ENTRIES, { ...NO_FILTERS, type: 'Sign-in and security' });

    expect(signIn.map((one) => one.id)).toEqual(['signIn', 'domainAdded', 'proved']);
    expect(matching(ENTRIES, auditStart('empty_filter').filters)).toEqual([]);
    expect(matching(ENTRIES, { ...NO_FILTERS, event: 'Ireti at 40' }).map((one) => one.id)).toEqual(
      ['live', 'createdLeft'],
    );
    expect(matching(ENTRIES, { ...NO_FILTERS, from: '2026-10-17', to: '2026-10-17' }).length).toBe(
      2,
    );
    expect(
      matching(ENTRIES, { ...NO_FILTERS, person: 'Marta Silva' }).map((one) => one.id),
    ).toEqual(['createdLeft']);
  });

  it('says the assistant proposed an accepted change under Who, and names the person as by hand (sc-142905)', () => {
    expect(facts('created')).toEqual({
      When: 'Friday, Oct 16, 2026 at 10:40:12 BST',
      Who: ['Priya Shah · priya@ire.events', 'Proposed by the assistant'],
      What: 'Created Tola & Seun’s wedding',
      On: 'Tola & Seun’s wedding',
      'Type and action': 'Events · event.created',
      Reference: '1d7b4e92-5a38-4c06-b9f1-e2a8c6d3f057',
    });
    expect(facts('createdLeft').Who).toEqual([
      'Marta Silva · marta.silva@ire.events',
      'Proposed by the assistant',
    ]);
    expect(
      factsOf(entry('created'), LOCALE, LONDON, 'es').find((fact) => fact.label === 'Who')?.value,
    ).toEqual(['Priya Shah · priya@ire.events', 'Propuesto por el asistente']);
    expect(ASSISTED_WORDS).toEqual({
      en: 'Proposed by the assistant',
      es: 'Propuesto por el asistente',
      fr: 'Proposé par l’assistant',
      pt: 'Proposto pelo assistente',
    });
    for (const id of ['live', 'planChanged', 'proved', 'held'])
      expect(typeof facts(id).Who).toBe('string');
    expect(ENTRIES.filter((one) => one.assisted === true).map((one) => one.id)).toEqual([
      'created',
      'createdLeft',
    ]);
  });

  it('catches a range the wrong way round at once', () => {
    expect(datesFault('2026-10-19', '2026-10-01')).toBe(
      'The start date must be on or before the end date.',
    );
    expect(datesFault('2026-10-01', '2026-10-19')).toBeNull();
    expect(datesFault('', '2026-10-01')).toBeNull();
    expect(rangeWords(NO_FILTERS, LOCALE)).toBe('Last 365 days');
    expect(rangeWords({ from: '2026-10-01', to: '2026-10-19' }, LOCALE)).toBe('Oct 1 to Oct 19');
  });

  it('downloads up to 10,000, prepares up to a million, and starts nothing past it', () => {
    expect(exportOutcome(10_000)).toBe('download');
    expect(exportOutcome(10_001)).toBe('prepare');
    expect(exportOutcome(1_000_000)).toBe('prepare');
    expect(exportOutcome(1_000_001)).toBe('tooMany');
    expect(downloading('JSON Lines')).toBe('Downloading the audit log as JSON Lines.');
  });

  it('shows an entry with what it records, and only that', () => {
    expect(facts('live')).toEqual({
      When: 'Saturday, Oct 17, 2026 at 09:12:44 BST',
      Who: 'Folake Adeyemi · folake@ire.events',
      What: 'Made Ireti at 40 live',
      On: 'Ireti at 40',
      Changes: 'Live: Off → On',
      'Type and action': 'Events · event.made_live',
      Reference: 'c41e9a7b-2f6d-4b1e-9a53-7d0e6c2b8f14',
    });
    expect(factsOf(entry('live'), LOCALE, LONDON).find((fact) => fact.label === 'On')?.link).toBe(
      '/demo/events/evt-ireti-2',
    );
    expect(facts('deleted').On).toBe('Bisi & Kola’s engagement · no longer exists');
    expect(
      factsOf(entry('deleted'), LOCALE, LONDON).find((fact) => fact.label === 'On')?.link,
    ).toBe(undefined);
    expect(facts('signIn').On).toBeUndefined();
    expect(facts('signIn')).toMatchObject({
      Changes: 'Everyone needs two-factor: Off → On',
      'Type and action': 'Sign-in and security · sign_in_rules.changed',
      'Network address': '203.0.113.17',
      Device: 'Safari on macOS',
    });
    expect(facts('domainAdded')['Network address']).toBe('203.0.113.17');
    expect(facts('domainAdded').Device).toBeUndefined();
    expect(facts('proved').Who).toBe('System');
    expect(facts('proved')['Network address']).toBeUndefined();
  });

  it('gives an export its format, filters and count as rows of their own, with no Changes', () => {
    expect(auditStart('detail_export').detail).toBe('exported');
    expect(factsOf(entry('exported'), LOCALE, LONDON).map((fact) => fact.label)).toEqual([
      'When',
      'Who',
      'What',
      'Format',
      'Filters',
      'Entries',
      'Type and action',
      'Reference',
    ]);
    expect(facts('exported')).toMatchObject({
      Format: 'CSV',
      Filters: 'Person: Priya Shah · Type: Event access',
      Entries: '3',
      'Type and action': 'Audit log · audit_log.exported',
    });
  });

  it('gives a plan change by Soirely support its reason as a row of its own, after Changes', () => {
    expect(auditStart('detail_plan').detail).toBe('planChanged');
    expect(factsOf(entry('planChanged'), LOCALE, LONDON).map((fact) => fact.label)).toEqual([
      'When',
      'Who',
      'What',
      'Changes',
      'Reason',
      'Type and action',
      'Reference',
    ]);
    expect(facts('planChanged')).toMatchObject({
      Who: 'Soirely support',
      What: 'Changed the plan of Ire Events',
      Changes: 'Plan: Free → Enterprise',
      Reason: 'QA retest',
      'Type and action': 'Organisation · organisation.plan_changed',
    });
    expect(Object.values(facts('planChanged')).join('\n')).not.toContain('None →');
  });

  it('records an override ending on its date by System, with its change and no Reason or Ends (sc-169216)', () => {
    expect(auditStart('detail_override_ended').detail).toBe('overrideEnded');
    expect(factsOf(entry('overrideEnded'), LOCALE, LONDON).map((fact) => fact.label)).toEqual([
      'When',
      'Who',
      'What',
      'Changes',
      'Type and action',
      'Reference',
    ]);
    expect(facts('overrideEnded')).toMatchObject({
      Who: 'System',
      What: 'An override for Ire Events ended',
      Changes: 'Live events: 4 → 2',
      'Type and action': 'Organisation · organisation.override_lapsed',
    });
    expect(timeOf(entry('overrideEnded'), LOCALE, LONDON)).toBe('00:59');
    expect(
      matching(ENTRIES, { ...NO_FILTERS, type: 'Organisation' }).map((one) => one.id),
    ).toContain('overrideEnded');
  });

  it('names no On for an entry about the organisation itself, as the API gives none', () => {
    const onOf = (id: string) =>
      factsOf(entry(id), LOCALE, LONDON).find((fact) => fact.label === 'On');

    for (const id of [
      'exported',
      'download',
      'asked',
      'retention',
      'invited',
      'signIn',
      'domainAdded',
      'planChanged',
      'overrideEnded',
      'proved',
    ])
      expect(onOf(id)).toBeUndefined();
    expect(onOf('held')?.value).toBe('Tola & Seun’s wedding');
  });

  it('opens each state as the boards draw it', () => {
    expect(auditStart('filtered').filters.type).toBe('Sign-in and security');
    expect(auditStart('date_invalid').dates).toEqual({ from: '2026-10-19', to: '2026-10-01' });
    expect(auditStart('detail_gone').detail).toBe('deleted');
    expect(auditStart('export_small').told).toBe('Downloading the audit log as CSV.');
    expect(auditStart('export_too_many').exporting).toBe('tooMany');
    expect(auditStart('nope')).toMatchObject({ detail: null, menu: null, locked: false });
  });

  it('offers the fourteen types in the AC’s order (sc-114856)', () => {
    expect(TYPES).toEqual([
      'Events',
      'Event access',
      'Guests',
      'Menu',
      'Seating',
      'Messages',
      'Service',
      'Schedule',
      'Staff',
      'Budget',
      'Members and invitations',
      'Sign-in and security',
      'Organisation',
      'Audit log',
    ]);
    for (const [lang, nav] of Object.entries({ en, es, fr, pt }).map(
      ([lang, catalogue]) => [lang as keyof typeof TYPE_WORDS, catalogue.eventNav] as const,
    )) {
      expect(
        (
          [
            'Guests',
            'Menu',
            'Seating',
            'Messages',
            'Service',
            'Schedule',
            'Staff',
            'Budget',
          ] as const
        ).map((type) => TYPE_WORDS[lang][type]),
      ).toEqual([
        nav.guests,
        nav.menu,
        nav.seating,
        nav.messages,
        nav.service,
        nav.schedule,
        nav.staff,
        nav.budget,
      ]);
    }
    expect((['es', 'fr', 'pt'] as const).map((lang) => TYPE_WORDS[lang].Messages)).toEqual([
      'Mensajes',
      'Messages',
      'Mensagens',
    ]);
    expect((['es', 'fr', 'pt'] as const).map((lang) => TYPE_WORDS[lang].Service)).toEqual([
      'Servicio',
      'Service',
      'Serviço',
    ]);
    expect(auditStart('filter_type_fr')).toMatchObject({ menu: 'type', lang: 'fr' });
    expect((['es', 'fr', 'pt'] as const).map((lang) => ALL_TYPES[lang])).toEqual([
      'Todos los tipos',
      'Tous les types',
      'Todos os tipos',
    ]);
  });

  it('files each new entry under its type, by its code (sc-71986)', () => {
    const ids = (type: (typeof TYPES)[number]) =>
      matching(ENTRIES, { ...NO_FILTERS, type }).map((one) => one.id);

    expect(ids('Guests')).toEqual(['guestRemoved', 'guestGone']);
    expect(ids('Schedule')).toEqual(['skipped']);
    expect(ids('Staff')).toEqual(['floorLead']);
    expect(ids('Seating')).toEqual(['seatMoved']);
    expect(ids('Menu')).toEqual(['courseChanged', 'dish']);
    expect(ids('Budget')).toEqual(['budgetLine']);
    expect(ids('Events')).toEqual(['live', 'created', 'createdLeft', 'deleted']);
    expect(ids('Messages')).toEqual(['messageSent']);
    expect(ids('Service')).toEqual(['courseFired']);
    for (const entry of ENTRIES) expect(TYPES).toContain(entry.type);
  });

  it('opens a message and a fired course on their own section (sc-114856)', () => {
    const on = (state: string) => {
      const id = auditStart(state).detail;
      if (id == null) throw new Error(state);

      return factsOf(entry(id), LOCALE, LONDON).find((fact) => fact.label === 'On');
    };

    expect(auditStart('detail_message').detail).toBe('messageSent');
    expect(on('detail_message')).toEqual({
      label: 'On',
      value: 'Adaeze & Tunde’s wedding · Messages',
      link: '/demo/events/evt-wed-4/messages',
    });
    expect(facts('messageSent')['Type and action']).toBe('Messages · guest_message.sent');
    expect(auditStart('detail_service').detail).toBe('courseFired');
    expect(on('detail_service')).toEqual({
      label: 'On',
      value: 'Adaeze & Tunde’s wedding · Service',
      link: '/demo/service-fire?state=started',
    });
    expect(facts('courseFired')['Type and action']).toBe('Service · service.fired');
    expect(matching(ENTRIES, auditStart('filtered_service').filters).map((one) => one.id)).toEqual([
      'courseFired',
    ]);
  });

  it('shows a course edit’s served-at and choose-by lines, one each, in order (sc-170306)', () => {
    expect(auditStart('detail_course').detail).toBe('courseChanged');
    expect(facts('courseChanged')).toMatchObject({
      What: 'Changed the course Starter',
      On: 'Adaeze & Tunde’s wedding · Menu',
      Changes: ['Served at: 19:30 → 20:30', 'Choose by: Mar 15, 2027 → Mar 14, 2027'],
      'Type and action': 'Menu · menu.course_changed',
    });
    expect(facts('live').Changes).toBe('Live: Off → On');
  });

  it('shows no organisation’s dish with an event picked', () => {
    const wedding = matching(ENTRIES, { ...NO_FILTERS, event: 'Adaeze & Tunde’s wedding' });

    expect(wedding.map((one) => one.id)).not.toContain('dish');
    expect(wedding.map((one) => one.id)).toContain('guestRemoved');
    expect(matching(ENTRIES, { ...NO_FILTERS, type: 'Menu', event: 'Ireti at 40' })).toEqual([]);
  });

  it('says a guest, never the name, once the guest is gone', () => {
    expect(facts('guestRemoved')).toMatchObject({
      What: 'Removed a guest',
      On: 'Adaeze & Tunde’s wedding · Guests',
      'Type and action': 'Guests · guest.removed',
    });
    expect(facts('guestGone')).toMatchObject({
      What: 'Changed a guest’s needs',
      On: 'A guest · no longer exists',
    });
    expect(
      factsOf(entry('guestGone'), LOCALE, LONDON).find((fact) => fact.label === 'On')?.link,
    ).toBeUndefined();
    const guests = ENTRIES.filter((one) => one.type === 'Guests');
    for (const one of guests) expect(one.what).not.toMatch(/Emeka|Nwosu/u);
  });

  it('links an entry to its event’s section, its guest or its dish, and no device on any', () => {
    const link = (id: string) =>
      factsOf(entry(id), LOCALE, LONDON).find((fact) => fact.label === 'On')?.link;

    expect(link('skipped')).toBe('/demo/events/evt-wed-4/schedule');
    expect(link('floorLead')).toBe('/demo/events/evt-wed-4/staff');
    expect(link('guestRemoved')).toBe('/demo/guests');
    expect(link('seatMoved')).toBe('/demo/guests?guest=emeka');
    expect(guestsStart(null, new URLSearchParams(link('seatMoved')?.split('?')[1])).pane).toEqual({
      kind: 'guest',
      id: 'emeka',
    });
    expect(link('dish')).toBe('/demo/menu-library');
    expect(facts('skipped')['Type and action']).toBe('Schedule · run_of_show.item_skipped');
    expect(facts('dish').On).toBe('Jollof rice');
    for (const one of ENTRIES.filter((each) => each.type !== 'Sign-in and security')) {
      expect(one.address).toBeUndefined();
      expect(one.device).toBeUndefined();
    }
    expect(
      factsOf(entry('skipped'), LOCALE, LONDON, 'fr').find(
        (fact) => fact.label === 'Type and action',
      )?.value,
    ).toBe('Programme · run_of_show.item_skipped');
  });

  it('links every state from the demo’s home', () => {
    const linked = DATA_CONTROL_PAGES.flatMap((one) => one.states.map((state) => state.to));

    for (const state of AUDIT_STATES)
      expect(linked).toContain(`/demo/settings/data-and-control/audit-log?state=${state}`);
  });
});

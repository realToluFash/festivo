import { describe, expect, it } from 'vitest';

import {
  RUN_AT,
  assistantAnswer,
  assistantFailedLine,
  assistantNotOffered,
  assistantPressed,
  assistantRow,
  assistantSettled,
  assistantStart,
  asksOf,
  dataControlPath,
  dataControlViewerKey,
  hubCard,
  hubRows,
  hubStart,
  notOfferedLine,
  soonestAsk,
  when,
  zoneFor,
} from './dataControl.ts';
import { DATA_CONTROL_PAGES } from './dataControlPages.ts';
import { VIEWERS, groupsFor, settingsPath } from './settings.ts';

const LOCALE = 'en-US';
const LONDON = 'Europe/London';
const view = (state: string) => hubStart(state).view;

describe('Data and control, the hub (sc-560, enterprise-b-spec §4)', () => {
  it('follows Vendors, before Plan and billing, for an owner or an admin only', () => {
    expect(groupsFor(VIEWERS.folake)[1]?.sections.slice(-3)).toEqual([
      'vendors',
      'data',
      'billing',
    ]);
    expect(groupsFor(VIEWERS.julien)[1]?.sections).toContain('data');
    expect(groupsFor(VIEWERS.ana)[1]?.sections).not.toContain('data');
    expect(settingsPath('data', VIEWERS.folake)).toBe('/demo/settings/data-and-control');
  });

  it('names each page’s address, the person and the state', () => {
    expect(dataControlPath('emailDomains', VIEWERS.julien, 'ed_record')).toBe(
      '/demo/settings/data-and-control/email-domains?as=julien&state=ed_record',
    );
    expect(dataControlPath('deleteGuestData', VIEWERS.folake)).toBe(
      '/demo/settings/data-and-control/delete-guest-data',
    );
  });

  it('reads each instant in the reader’s own zone, the same instant in London and Paris', () => {
    expect(when(RUN_AT, LOCALE, LONDON)).toBe('Saturday, Oct 24 at 14:20 BST');
    expect(when(RUN_AT, LOCALE, zoneFor(VIEWERS.julien))).toBe('Saturday, Oct 24 at 15:20 CEST');
    expect(hubCard(view('hub'), VIEWERS.julien, LOCALE).line).toBe(
      'We check every hour until Friday, Oct 23 at 17:45 CEST.',
    );
    expect(hubRows(view('hub'), VIEWERS.julien, LOCALE).data[1]?.line).toBe(
      'After 90 days · next run Saturday, Oct 24 at 15:20 CEST, 2 events',
    );
  });

  it('puts the soonest instant asking the person something on the card', () => {
    expect(hubCard(view('hub'), VIEWERS.folake, LOCALE)).toEqual({
      says: 'Your export is ready',
      line: 'It downloads once, until Tuesday, Oct 20 at 09:52 BST, and only for you, signed in.',
      step: 'download',
    });
    expect(hubCard(view('hub'), VIEWERS.julien, LOCALE)).toEqual({
      says: 'ireevents.com is waiting for its record',
      line: 'We check every hour until Friday, Oct 23 at 17:45 CEST.',
      step: 'seeRecord',
    });
    expect(hubCard({ ...view('hub'), exported: 'used' }, VIEWERS.folake, LOCALE).step).toBe(
      'seeRecord',
    );
  });

  it('puts a ready export before the standing line, on every plan (#72630)', () => {
    const ready = {
      says: 'Your export is ready',
      line: 'It downloads once, until Tuesday, Oct 20 at 09:52 BST, and only for you, signed in.',
      step: 'download',
    };

    expect(hubCard(view('locked_ready'), VIEWERS.folake, LOCALE)).toEqual(ready);
    expect(hubCard({ ...view('downgraded'), exported: 'ready' }, VIEWERS.folake, LOCALE)).toEqual(
      ready,
    );
    expect(hubCard({ ...view('new'), exported: 'ready' }, VIEWERS.folake, LOCALE)).toEqual(ready);
    expect(hubCard(view('locked_ready'), VIEWERS.julien, LOCALE).says).toBe(
      'These come with Enterprise',
    );
    expect(asksOf(view('locked_ready'))).toHaveLength(1);
  });

  it('goes on to the run once nothing sooner asks, and to nothing after it', () => {
    const asks = asksOf(view('hub'));
    const run = asks.filter((ask) => ask.at === RUN_AT);

    expect(soonestAsk(run, VIEWERS.julien)?.card(LOCALE, LONDON)).toEqual({
      says: 'Next run · Saturday, Oct 24 at 14:20 BST',
      line: '2 events are in the next run.',
      step: 'checkRun',
    });
    expect(soonestAsk(asks, VIEWERS.ana)).toBeNull();
    expect(hubCard(view('quiet'), VIEWERS.folake, LOCALE)).toEqual({
      says: 'Nothing needs your attention',
      line: 'ire.events is proved. Deleting guest data is off.',
      step: null,
    });
  });

  it('says an empty next run on its row, and puts no card up for it (sc-30194 #143178)', () => {
    const empty = view('run_empty');

    expect(asksOf(empty).some((ask) => ask.at === RUN_AT)).toBe(false);
    expect(hubRows(empty, VIEWERS.folake, LOCALE).data[1]).toMatchObject({
      line: 'After 90 days · next run Saturday, Oct 24 at 14:20 BST, no events',
      state: 'rt_on_empty',
    });
  });

  it('starts a new organisation on its domain, and asks a free one to contact Soirely', () => {
    expect(hubCard(view('new'), VIEWERS.folake, LOCALE)).toMatchObject({
      says: 'Nothing is set up yet',
      line: 'Start by proving the email domain of Ire Events.',
      step: 'prove',
    });
    expect(hubCard(view('locked'), VIEWERS.folake, LOCALE)).toMatchObject({
      says: 'These come with Enterprise',
      step: 'contact',
    });
    expect(hubCard(view('downgraded'), VIEWERS.julien, LOCALE)).toMatchObject({
      says: 'Ire Events left Enterprise',
      step: null,
    });
  });

  it('says where each job stands, and opens its page in the same state', () => {
    const rows = hubRows(view('hub'), VIEWERS.folake, LOCALE);

    expect(rows.control.map((row) => [row.title, row.line])).toEqual([
      ['Email domains', 'ire.events proved · ireevents.com waiting for the record'],
      ['Audit log', 'Who did what, for 365 days'],
    ]);
    expect(rows.data.map((row) => [row.title, row.line, row.tag, row.state])).toEqual([
      ['Export all data', 'Ready until Tuesday, Oct 20 at 09:52 BST', 'ready', 'ex_ready'],
      [
        'Delete guest data after an event',
        'After 90 days · next run Saturday, Oct 24 at 14:20 BST, 2 events',
        null,
        'rt_held',
      ],
      ['A guest’s request', 'Export or erase everything held on one guest', null, undefined],
    ]);
    expect(hubRows(view('hub'), VIEWERS.julien, LOCALE).data[0]).toMatchObject({
      line: 'Ready · asked by Folake Adeyemi',
      state: 'ex_ready_other',
    });
    expect(
      hubRows({ ...view('hub'), exported: 'used' }, VIEWERS.folake, LOCALE).data[0],
    ).toMatchObject({ line: 'Downloaded', tag: null, state: 'ex_used' });
  });

  it('locks the three Enterprise jobs on the free plan, and keeps them as they were after it', () => {
    const locked = hubRows(view('locked'), VIEWERS.folake, LOCALE);
    const left = hubRows(view('downgraded'), VIEWERS.folake, LOCALE);
    const tags = (rows: typeof locked) =>
      [...rows.control, ...rows.data].map((row) => [row.page, row.tag]);

    expect(tags(locked)).toEqual([
      ['emailDomains', 'locked'],
      ['auditLog', 'locked'],
      ['export', null],
      ['deleteGuestData', 'locked'],
      ['guestRequest', null],
    ]);
    expect(locked.control[0]?.line).toBe('Prove your domain and limit its accounts to Ire Events');
    expect(left.control[0]).toMatchObject({
      line: 'ire.events kept as it was · ireevents.com kept as it was',
      state: 'ed_downgraded',
    });
    expect(left.data[1]?.line).toBe('90 days and 1 held event, kept as they were');
  });

  it('draws the states that imply an admin as Julien', () => {
    expect(dataControlViewerKey('emailDomains', null, 'oo_not_owner')).toBe('julien');
    expect(dataControlViewerKey('export', null, 'ex_ready_other')).toBe('julien');
    expect(dataControlViewerKey('deleteGuestData', null, 'not_owner')).toBe('julien');
    expect(dataControlViewerKey('hub', 'ana', 'hub')).toBe('ana');
    expect(dataControlViewerKey('hub', null, 'assistant_admin_on')).toBe('julien');
    expect(dataControlViewerKey('hub', null, 'assistant_admin_off')).toBe('julien');
  });

  it('lists a group per page on the demo’s home, each link once in its group', () => {
    for (const group of DATA_CONTROL_PAGES) {
      const links = group.states.map((state) => state.to);

      expect(new Set(links).size).toBe(links.length);
    }
    expect(DATA_CONTROL_PAGES.map((group) => group.name)).toContain('Email domains');
  });
});

describe('Control › Assistant (sc-3991)', () => {
  const owner = { shown: true, saved: true, busy: false, failed: false, canChange: true };

  it('is on until an owner turns it off, an organisation that never chose included', () => {
    expect(assistantStart('hub', true).shown).toBe(true);
    expect(assistantStart('assistant_on', true)).toEqual(owner);
    expect(assistantStart('assistant_off', true)).toMatchObject({ shown: false, saved: false });
    expect(assistantStart('assistant_admin_off', false)).toMatchObject({
      shown: false,
      canChange: false,
    });
  });

  it('gives an owner the switch, and an admin the words with no switch', () => {
    expect(assistantRow(true)).toMatchObject({ title: 'Assistant', canChange: true, note: null });
    expect(assistantRow(false)).toMatchObject({
      canChange: false,
      note: 'Only an owner can change this.',
    });
  });

  it('keeps the latest flip once saved, and puts it back where it was when the save fails', () => {
    const off = assistantPressed(assistantStart('assistant_on', true), false);

    expect(off).toMatchObject({ shown: false, saved: true, busy: true, failed: false });
    expect(assistantPressed(off, true)).toMatchObject({ shown: true, busy: true });
    expect(assistantSettled(off, 'saved')).toMatchObject({
      shown: false,
      saved: false,
      failed: false,
    });
    expect(assistantSettled(off, 'failed')).toMatchObject({
      shown: true,
      saved: true,
      failed: true,
    });
    expect(assistantPressed(assistantSettled(off, 'failed'), false).failed).toBe(false);
    expect(assistantAnswer('assistant_save_failed')).toBe('failed');
    expect(assistantAnswer('assistant_save_refused')).toBe('refused');
    expect(assistantAnswer('assistant_on')).toBe('saved');
  });

  it('says which way it still is when the save fails, from on and from off', () => {
    const fromOff = assistantSettled(
      assistantPressed(assistantStart('assistant_off', true), true),
      'failed',
    );

    expect(fromOff).toMatchObject({ shown: false, saved: false, failed: true });
    expect(assistantFailedLine(fromOff.saved)).toBe(
      'Not saved, so the assistant is still off. Check your connection and try again.',
    );
    expect(assistantFailedLine(true)).toBe(
      'Not saved, so the assistant is still on. Check your connection and try again.',
    );
  });

  it('turns the row into an admin’s when the save is refused 403 owner_required, with no connection line', () => {
    const refused = assistantSettled(assistantPressed(owner, false), 'refused');

    expect(refused).toMatchObject({ shown: true, saved: true, failed: false, canChange: false });
    expect(assistantPressed(refused, false)).toBe(refused);
  });

  it('keeps it a switch on the free plan, and says so on the locked card', () => {
    expect(view('assistant_free').plan).toBe('free');
    expect(hubCard(view('assistant_free'), VIEWERS.folake, LOCALE).line).toBe(
      'Email domains, the audit log and deleting guest data after an event. Export all data, a guest’s request and the assistant are on every plan.',
    );
  });
});

describe('Control › Assistant, the country not served (sc-159250)', () => {
  it('reads the country and language from the state, and nothing from the served ones', () => {
    expect(assistantNotOffered('assistant_on')).toBeNull();
    expect(assistantNotOffered('assistant_admin_off')).toBeNull();
    expect(assistantNotOffered('assistant_not_offered')).toEqual({ country: 'CN', lang: 'en' });
    expect(assistantNotOffered('assistant_not_offered_hk')).toEqual({ country: 'HK', lang: 'en' });
    expect(assistantNotOffered('assistant_not_offered_pt')).toEqual({ country: 'CN', lang: 'pt' });
  });

  it('draws the admin’s state for Julien', () => {
    expect(dataControlViewerKey('hub', null, 'assistant_admin_not_offered')).toBe('julien');
  });

  it('names the country in each language', () => {
    expect((['es', 'pt'] as const).map((lang) => notOfferedLine({ country: 'CN', lang }))).toEqual([
      'El asistente no se ofrece a organizaciones en China, porque Anthropic, el proveedor de IA con el que funciona, no da servicio allí.',
      'O assistente não é oferecido a organizações deste país (China), porque a Anthropic, o fornecedor de IA em que funciona, não presta serviço lá.',
    ]);
  });
});

describe('the hub, never on Enterprise at 365 days (sc-150569)', () => {
  const tags = (state: string) => {
    const rows = hubRows(view(state), VIEWERS.folake, LOCALE);

    return [...rows.control, ...rows.data].map((row) => [row.page, row.tag]);
  };

  it('locks only Email domains and Audit log', () => {
    for (const state of ['fixed', 'fixed_run'])
      expect(tags(state)).toEqual([
        ['emailDomains', 'locked'],
        ['auditLog', 'locked'],
        ['export', null],
        ['deleteGuestData', null],
        ['guestRequest', null],
      ]);
  });

  it('reads the row as Enterprise’s does when on, at 365 days, and opens the page in step', () => {
    expect(hubRows(view('fixed_run'), VIEWERS.folake, LOCALE).data[1]).toMatchObject({
      line: 'After 365 days · next run Saturday, Oct 24 at 14:20 BST, 2 events',
      state: 'rt_fixed',
    });
    expect(hubRows(view('fixed'), VIEWERS.julien, LOCALE).data[1]).toMatchObject({
      line: 'After 365 days · next run Saturday, Oct 24 at 15:20 CEST, no events',
      state: 'rt_fixed_empty',
    });
  });

  it('shows the next run’s card when it has events, and else what Enterprise adds', () => {
    expect(hubCard(view('fixed_run'), VIEWERS.julien, LOCALE)).toEqual({
      says: 'Next run · Saturday, Oct 24 at 15:20 CEST',
      line: '2 events are in the next run.',
      step: 'checkRun',
    });
    expect(hubCard(view('fixed'), VIEWERS.folake, LOCALE)).toEqual({
      says: 'Email domains and the audit log come with Enterprise',
      line: 'Email domains and the audit log. Guests’ details are erased 365 days after an event on every plan, and on Enterprise an owner chooses how long. Export all data, a guest’s request and the assistant are on every plan.',
      step: 'contact',
    });
  });
});

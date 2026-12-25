import { type PageLinks, linkTo } from './dataControl.ts';
import { type DemoLink, VIEWERS, settingsPath } from './settings.ts';
import { way } from './rules.ts';
import { LOCK_PAGE_NAMES, LOCK_STATES, type LockPage } from './enterpriseAsk.ts';

const hub = (state: string | undefined, name: string, viewer = VIEWERS.folake) =>
  linkTo('hub', state, name, viewer);
const domains = (state: string, name: string, viewer = VIEWERS.folake) =>
  linkTo('emailDomains', state, name, viewer);
const audit = (state: string, name: string) => linkTo('auditLog', state, name);
const exported = (state: string, name: string, viewer = VIEWERS.folake) =>
  linkTo('export', state, name, viewer);
const retention = (state: string | undefined, name: string, viewer = VIEWERS.folake) =>
  linkTo('deleteGuestData', state, name, viewer);
const request = (state: string, name: string) => linkTo('guestRequest', state, name);

const LOCK_STATE_NAMES: Record<(typeof LOCK_STATES)[number], string> = {
  owner_web: 'An owner: Contact Soirely about Enterprise, Compare plans',
  admin: 'An admin: Ask an owner',
  admin_sending: 'Ask an owner, sending',
  admin_sent_one: 'Sent, one owner',
  admin_sent_several: 'Sent, several owners',
  admin_not_sent: 'Not sent, try again',
  admin_asked_one: 'Asked in the last 24 hours, one owner',
  admin_asked_several: 'Asked in the last 24 hours, several owners',
};

const asked = (page: LockPage) =>
  LOCK_STATES.map((state) =>
    linkTo(
      page,
      state,
      `${LOCK_PAGE_NAMES[page]}: ${LOCK_STATE_NAMES[state]}`,
      state === 'owner_web' ? VIEWERS.folake : VIEWERS.julien,
    ),
  );

/** Their data at the foot of Dr Emeka Nwosu's details in Guests A: `state=guest` opens him, `data=` its state. */
export function theirDataPath(data: string): string {
  return `/demo/guests?state=guest&data=${data}`;
}

const their = (data: string, name: string): DemoLink => ({ to: theirDataPath(data), name });

/** Data and control's states as the demo's home lists them, a group per page (enterprise-b-spec §3). */
export const DATA_CONTROL_PAGES: PageLinks = [
  {
    name: 'The list and Data and control',
    states: [
      hub(undefined, 'An owner: your export is ready, Download'),
      hub(undefined, 'An admin in Paris: ireevents.com waiting, See the record', VIEWERS.julien),
      hub('quiet', 'Nothing needs your attention'),
      hub('new', 'Nothing set up yet: Prove a domain'),
      hub('locked', 'Never on Enterprise, before sc-150569: three locked'),
      hub('locked_ready', 'Never on Enterprise, your export ready: Download'),
      hub('fixed_run', 'Never on Enterprise, 365 days (sc-150569): the next run’s card'),
      hub('fixed_run', 'The same, an admin in Paris', VIEWERS.julien),
      hub('fixed', 'Never on Enterprise, 365 days, no events in the run: two locked'),
      hub('fixed', 'The same, an admin: Ask an owner', VIEWERS.julien),
      hub('downgraded', 'Left Enterprise: kept as they were'),
      hub('run_empty', 'The next run has no events: no card for it'),
      hub(undefined, 'A member: no Data and control', VIEWERS.ana),
      hub('loading', 'Loading'),
      hub('failed', 'Failed'),
    ],
  },
  {
    name: 'Control › Assistant (sc-3991)',
    states: [
      hub('assistant_on', 'An owner, the assistant on: the default'),
      hub('assistant_off', 'An owner, the assistant off'),
      hub('assistant_admin_on', 'An admin, on: Only an owner can change this', VIEWERS.julien),
      hub('assistant_admin_off', 'An admin, off: Only an owner can change this', VIEWERS.julien),
      hub('assistant_free', 'Never on Enterprise: the assistant still a switch'),
      hub('assistant_save_failed', 'The save failed: back where it was, try again'),
      hub(
        'assistant_save_refused',
        'Made an admin meanwhile: the save refused, the row an admin’s',
      ),
    ],
  },
  {
    name: 'Control › Assistant, the country not served (sc-159250)',
    states: [
      hub('assistant_not_offered', 'An owner in China: Off, no switch, and why'),
      hub(
        'assistant_admin_not_offered',
        'An admin in China: the same row, no owner-only line',
        VIEWERS.julien,
      ),
      hub('assistant_not_offered_hk', 'Hong Kong, named as Settings › General names it'),
      hub('assistant_not_offered_es', 'The line in Spanish'),
      hub('assistant_not_offered_fr', 'The line in French'),
      hub('assistant_not_offered_pt', 'The line in Portuguese'),
    ],
  },
  {
    name: 'Email domains',
    states: [
      domains('domains', 'ire.events proved, ireevents.com waiting'),
      domains('domains', 'The same, an admin: no switch', VIEWERS.julien),
      domains('ed_empty', 'No domains yet'),
      domains('ed_add', 'Prove a domain, nothing typed'),
      domains('ed_blank', 'Add with nothing'),
      domains('ed_invalid', '“ire events”: not a domain'),
      domains('ed_public', '“gmail.com”: a public domain'),
      domains('ed_taken', '“lumenfeiras.pt”: proved elsewhere'),
      domains('ed_record', 'The record'),
      domains('ed_checking', 'Verifying…'),
      domains('ed_not_found', 'Not found yet'),
      domains('ed_proved', 'ireevents.com proved'),
      domains('ed_failed', 'ireevents.com not proved'),
      domains('ed_lapsing', 'The record for ire.events is missing'),
      domains('ed_lapsing', 'The record missing, an admin in Paris', VIEWERS.julien),
      domains('ed_remove', 'Remove ire.events?'),
      domains('ed_removed', 'ire.events removed'),
      domains('ed_locked', 'Never on Enterprise'),
      domains('ed_downgraded', 'Left Enterprise: kept'),
      domains('oo_off', 'Only our organisation off'),
      domains('oo_confirm', 'Limit ire.events accounts to Ire Events?'),
      domains('oo_scheduled', 'Scheduled, with Cancel'),
      domains('oo_cancelled', 'Cancelled'),
      domains('oo_on', 'On since Saturday, Oct 3'),
      domains('oo_turned_off', 'Turned off'),
      domains('oo_not_owner', 'Scheduled, an admin reads it', VIEWERS.julien),
      domains('oo_long_name', 'A long domain: the step wraps'),
      domains('loading', 'Loading'),
      domains('failed', 'Failed'),
    ],
  },
  {
    name: 'Audit log',
    states: [
      audit('list', 'The entries by day'),
      audit('filter_person', 'The person menu open'),
      audit('filter_type', 'The type menu open: the fourteen types'),
      audit('filter_type_es', 'The type menu in Spanish'),
      audit('filter_type_fr', 'The type menu in French'),
      audit('filter_type_pt', 'The type menu in Portuguese'),
      audit('filter_event', 'The event menu open'),
      audit('dates', 'Dates, Oct 1 to Oct 19'),
      audit('date_invalid', 'Dates the wrong way round'),
      audit('filtered', 'Sign-in and security only'),
      audit('filtered_service', 'Service only: a course fired, nothing from Schedule'),
      audit('empty_filter', 'Ana Souza and Events: no entry'),
      audit('detail', 'An entry: Made Ireti at 40 live'),
      audit('detail_gone', 'An entry on a deleted event'),
      audit('detail_signin', 'An entry with its address and device'),
      audit('detail_old', 'An entry from before devices were kept'),
      audit('detail_system', 'An entry by System'),
      audit('detail_guest_removed', 'A removed guest: Removed a guest'),
      audit('detail_guest_gone', 'An entry on a guest removed since'),
      audit('detail_skipped', 'A schedule item skipped during the event'),
      audit('detail_section', 'An entry on the event’s Staff'),
      audit('detail_dish', 'An organisation’s dish, under no event'),
      audit('detail_export', 'An export of the log: its format, filters and count'),
      audit('detail_plan', 'A plan change by Soirely support: its reason'),
      audit(
        'detail_override_ended',
        'An override ending on its date: System, its change, no reason',
      ),
      audit('detail_message', 'A message sent to the guests: the Messages link'),
      audit('detail_service', 'A course fired: the Service link'),
      audit('detail_course', 'A course edited: Served at and Choose by, a line each (sc-170306)'),
      audit(
        'list_assisted',
        'Proposed by the assistant: two on Oct 16, by hand and support beside them (sc-142905)',
      ),
      audit('list_assisted_es', 'Proposed by the assistant, the line in Spanish'),
      audit('list_assisted_fr', 'Proposed by the assistant, the line in French'),
      audit('list_assisted_pt', 'Proposed by the assistant, the line in Portuguese'),
      audit('detail_assisted', 'An entry proposed by the assistant: the line under Who'),
      audit('detail_assisted_left', 'Proposed by the assistant, by a person who has left'),
      audit('detail_assisted_es', 'An entry proposed by the assistant, the line in Spanish'),
      audit('list_credits', 'Support’s grants and credit backs, Oct 9 to Oct 15 (sc-169428)'),
      audit('list_credits_fr', 'Support’s grants and credit backs in French: 15 000 crédits'),
      audit('detail_credits_granted', 'Granted 500 credits: Balance 96 → 596, its reason'),
      audit('detail_credits_asked', 'Asked for a grant, awaiting approval: Balance 96, unchanged'),
      audit('detail_credits_declined', 'Declined a grant: its reason and Declined because'),
      audit('detail_credits_declined_fr', 'Declined a grant, in French: Motif du refus'),
      audit('detail_credits_withdrawn', 'Withdrew a grant of 12,000 credits: unchanged'),
      audit('detail_credits_back', 'Gave 400 credits back for failed messages: no line named'),
      audit('detail_credits_back_approved', 'Approved a credit back: Balance 996 → 15,996'),
      audit('detail_credits_one', 'Granted 1 credit, recorded before sc-169428: the same words'),
      audit('export', 'Export these entries'),
      audit('export_small', 'Exported: downloading'),
      audit('export_preparing', 'Exported: preparing, emailed'),
      audit('export_too_many', 'Over 1,000,000: nothing starts'),
      audit('locked', 'Never on Enterprise'),
      audit('loading', 'Loading'),
      audit('failed', 'Failed'),
    ],
  },
  {
    name: 'Export all data',
    states: [
      exported('ex_idle', 'Nothing asked yet'),
      exported('ex_preparing', 'Preparing'),
      exported('ex_ready', 'Ready, Download'),
      exported('ex_ready_other', 'Ready, an admin sees Folake’s', VIEWERS.julien),
      exported('ex_used', 'Downloaded'),
      exported('ex_used_link', 'The emailed link, used'),
      exported('ex_expired', 'The link ended'),
      exported('ex_limited', 'Pressed again on a stale page: refused'),
      exported('ex_failed', 'Did not finish'),
      exported('not_owner', 'An admin, nothing asked', VIEWERS.julien),
      exported('loading', 'Loading'),
      exported('failed', 'Failed'),
    ],
  },
  {
    name: 'Delete guest data after an event (#1544, one level down)',
    states: [
      retention('rt_off', 'Off, an owner'),
      retention('rt_off', 'Off, an admin reads it', VIEWERS.julien),
      retention('rt_fixed', 'Never on Enterprise: 365 days, read only, an owner (sc-150569)'),
      retention('rt_fixed', 'The same, an admin in Paris', VIEWERS.julien),
      retention('rt_fixed_empty', 'Never on Enterprise: a run with no events'),
      retention('rt_staff_mixed', 'Guests and staff in one run, an owner (sc-206777)'),
      retention('rt_staff_mixed', 'The same, an admin: ask an owner', VIEWERS.julien),
      retention('rt_staff_only', 'A run for staff data alone, an owner'),
      retention('rt_staff_only', 'The same, an admin', VIEWERS.julien),
      retention('rt_staff_empty', 'A run with no events: no export guidance'),
      retention(
        'rt_staff_service_mixed',
        'Service names due with other data, one event with no report yet, an owner (sc-207713)',
      ),
      retention('rt_staff_service_mixed', 'The same, an admin', VIEWERS.julien),
      retention('rt_staff_service_only', 'A run for service names alone, an owner'),
      retention('rt_staff_service_only', 'The same, an admin', VIEWERS.julien),
      retention('rt_staff_service_not_ended', 'The same, no report until service ends, an owner'),
      retention('rt_staff_service_not_ended', 'The same, an admin', VIEWERS.julien),
      retention(
        'rt_staff_service_never_started',
        'The same, service never started (proposed, asked of pm)',
      ),
      retention('rt_fixed', 'Never on Enterprise, a member has none', VIEWERS.ana),
      retention('rt_locked', 'Locked: left Enterprise with it Off, an owner'),
      retention('rt_locked', 'Locked: left Enterprise with it Off, an admin', VIEWERS.julien),
      retention('rt_downgraded', 'Left Enterprise: the period and a hold kept, an owner'),
      retention('rt_downgraded', 'Left Enterprise, an admin sees the same', VIEWERS.julien),
      retention(undefined, 'A member has none', VIEWERS.ana),
      retention('rt_turned_off', 'Turned off: asked nothing, next run cancelled'),
      retention('rt_confirm', 'Turning on, 2 events'),
      retention('rt_confirm_one', 'Turning on, 1 event'),
      retention('rt_confirm_none', 'Turning on, no event'),
      retention('rt_change', 'Changing the period replaces the run'),
      retention('rt_refused_owner', 'Refused, owner_required'),
      retention('rt_refused_plan', 'Refused, plan_required'),
      retention('rt_on', 'On, the next run and its events'),
      retention('rt_on_empty', 'On, a run with no events'),
      retention('rt_on_utc', 'On, an account with no zone: labelled UTC'),
      retention('rt_on', 'On, an admin in Paris', VIEWERS.julien),
      retention('rt_hold', 'Holding an event back'),
      retention('rt_hold_blank', 'A blank reason holds nothing'),
      retention('rt_hold_long', 'A reason over 500 characters holds nothing'),
      retention('rt_hold', 'An admin holding an event back', VIEWERS.julien),
      retention('rt_held', 'Held events, an owner'),
      retention('rt_held_long', 'A long reason, in full and wrapped'),
      retention('not_owner', 'Held events, an admin: period read only', VIEWERS.julien),
      retention('rt_released', 'Released'),
      retention('rt_refused_owner_page', 'Turn off refused, owner_required: an admin’s page now'),
      retention(
        'rt_refused_plan_page',
        'Turn off or Release refused, plan_required: left Enterprise',
      ),
      retention('rt_release_gone', 'Release refused, not_held: released in another tab'),
      retention('rt_hold_refused_plan', 'Hold back refused, plan_required'),
      retention('rt_hold_gone', 'Hold back refused, not_in_next_run: the run went'),
      retention('rt_off_held', 'Off: a hold kept, with Release'),
      retention('rt_off_released', 'Off: released, no longer held back'),
      retention('loading', 'Loading'),
      retention('failed', 'Failed'),
    ],
  },
  {
    name: 'A guest’s request',
    states: [
      request('find', 'Nothing typed'),
      request('find_blank', 'Find with nothing'),
      request('find_invalid', '“emeka nwosu”: neither'),
      request('find_none', '“nobody@example.com”: nobody'),
      request('found', '“emeka.nwosu@nhs.net”: Their data'),
      request('loading', 'Loading'),
      request('failed', 'Failed'),
    ],
  },
  {
    name: 'Their data, on Dr Emeka Nwosu’s details in Guests',
    states: [
      their('covered', 'The 4 records and both actions'),
      their('member', 'A member: no Their data'),
      their('preparing', 'Preparing their export'),
      their('ready', 'Their export is ready'),
      their('other_admin', 'An admin while Folake’s is ready'),
      their('failed', 'Their export did not finish'),
      their('link_used', 'The download used or expired'),
      their('set_changed_export', 'The records changed: 5'),
      their('erase_question', 'Erase from every event?'),
      their('set_changed_erase', 'Erase, the records changed'),
      their('erasing', 'Erasing…'),
      their('erased', 'Erased guest'),
    ],
  },
  {
    name: 'Outside Settings',
    states: [
      {
        to: settingsPath('general', VIEWERS.folake, 'domainBoth'),
        name: 'General: ire.events on both lists, Proved',
      },
      { to: '/demo/events?create=managed', name: 'Create an organisation: managed by Ire Events' },
      { to: '/demo/events?switcher=managed', name: 'An invitation to join: managed by Ire Events' },
      { to: way('ask', 'managed'), name: 'A request link: managed by Ire Events' },
      {
        to: way('details', 'managed'),
        name: 'A few details: managed, no Start my own organisation',
      },
      {
        to: settingsPath('members', VIEWERS.folake, 'alsoMember'),
        name: 'Members: Priya, also a member of 2 others',
      },
    ],
  },
  {
    name: 'The lock cards’ step (sc-72241), never on Enterprise',
    states: (['hub', 'emailDomains', 'auditLog', 'deleteGuestData'] as const).flatMap(asked),
  },
];

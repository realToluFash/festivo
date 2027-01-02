import {
  ARRIVAL_NOTE_MAXIMUM,
  EVENT_NAME_MAXIMUM,
  type EventFormField,
  VENUE_ADDRESS_MAXIMUM,
  VENUE_NAME_MAXIMUM,
  eventFormProblems,
  hostNameOf,
  newEventHosts,
} from '@soirely/domain';

import {
  type Draft,
  type Field,
  type Part,
  type Wrong,
  hostsWrong,
  savedAs,
} from '../editPart/partRules.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { NEW_EVENT } from './newEventSample.ts';
import { formSaid } from './newEventWords.ts';

interface Named {
  field: Field;
  label: string;
  most?: number;
}

const NAMED: Readonly<Record<EventFormField, Named>> = {
  name: { field: 'name', label: 'eventForm.name', most: EVENT_NAME_MAXIMUM },
  type: { field: 'type', label: 'eventForm.type' },
  startsAt: { field: 'starts', label: 'eventForm.starts' },
  endsAt: { field: 'ends', label: 'eventForm.ends' },
  venueName: { field: 'venue', label: 'eventForm.venueName', most: VENUE_NAME_MAXIMUM },
  venueAddress: { field: 'address', label: 'eventForm.venueAddress', most: VENUE_ADDRESS_MAXIMUM },
  arrivalNote: { field: 'note', label: 'eventForm.arrivalNote', most: ARRIVAL_NOTE_MAXIMUM },
  timeZone: { field: 'timeZone', label: 'eventForm.timeZone' },
  currency: { field: 'currency', label: 'eventForm.currency' },
};

const ZONE_BLANK = 'timeZone.choose';

const EMPTY: ReadonlySet<string> = new Set([
  'eventForm.nameBlank',
  'eventForm.typeMissing',
  'eventForm.startMissing',
  'eventForm.endMissing',
  ZONE_BLANK,
  'orgGeneral.currencyBlank',
  'eventHosts.blank',
]);

/** After these comes Hosted by, as on the page. */
const AFTER_HOSTS: readonly Field[] = ['timeZone', 'currency'];

export interface Refused extends Wrong {
  label: { key: string; position?: number };
}

/** All that stops the event being created, in the order the page has its fields. */
export function wrongsOf(draft: Draft): readonly Refused[] {
  const form = eventFormProblems({
    draft,
    venue: { name: draft.venue, address: draft.address, addressId: null, note: draft.note },
    timeZone: draft.zone,
    currency: draft.currency,
  }).map(({ field, problem }): Refused => {
    const { most, label, field: mine } = NAMED[field];

    return {
      field: mine,
      key: problem === 'currencyBlank' ? 'orgGeneral.currencyBlank' : `eventForm.${problem}`,
      ...(most != null && { values: { most } }),
      label: { key: label },
    };
  });
  const rows = newEventHosts(draft.hosts.items);
  const hosts = hostsWrong(rows, NEW_EVENT).map((wrong): Refused => ({
    ...wrong,
    label: {
      key: 'eventHosts.label',
      position: rows.findIndex(({ key }) => wrong.field === `host${key}`) + 1,
    },
  }));
  const zone: readonly Refused[] =
    draft.zone === ''
      ? [{ field: 'timeZone', key: ZONE_BLANK, label: { key: NAMED.timeZone.label } }]
      : [];
  const after = ({ field }: Refused) => AFTER_HOSTS.includes(field);

  return [...form.filter((one) => !after(one)), ...hosts, ...zone, ...form.filter(after)];
}

const idOf = ({ field, key }: Wrong): string => `${field} ${key}`;

export const refusedAt = (draft: Draft): ReadonlySet<string> => new Set(wrongsOf(draft).map(idOf));

/** What the last press of Create refused and is still so: a field put right leaves by itself, and nothing new is refused before the next press. */
export const stillRefused = (draft: Draft, refused: ReadonlySet<string>): readonly Refused[] =>
  wrongsOf(draft).filter((one) => refused.has(idOf(one)));

export const isEmpty = ({ key }: Wrong): boolean => EMPTY.has(key);

const labelOf = ({ t }: Speech, { label: { key, position } }: Refused): string =>
  t(key, position == null ? {} : { position });

export interface Summary {
  title: string;
  line: string;
}

/** Over the page, while a required field is still empty. */
export function summaryOf(speech: Speech, refused: readonly Refused[]): Summary | null {
  const words = (ones: readonly Refused[]) => ones.map((one) => labelOf(speech, one));
  const missing = words(refused.filter(isEmpty));
  const fields = words(refused.filter((one) => !isEmpty(one)));
  if (missing.length === 0) return null;
  const named = `${missing.join(', ')}.`;

  return {
    title: formSaid(speech, 'missing', { count: missing.length }),
    line: fields.length === 0 ? named : `${named} ${formSaid(speech, 'alsoFix', { fields })}`,
  };
}

/** Over Create event, where nothing is empty and something is wrong. */
export const needsFixing = ({ t }: Speech, refused: readonly Refused[]): string | null =>
  refused.length === 0 || refused.some(isEmpty)
    ? null
    : t('eventForm.problems', { count: refused.length });

const asTyped = ({ hosts, ...draft }: Draft): string =>
  JSON.stringify([
    draft.name.trim(),
    draft.type,
    draft.startDate,
    draft.startTime,
    draft.endDate,
    draft.endTime,
    draft.zone,
    draft.venue.trim(),
    draft.address.trim(),
    draft.note.trim(),
    draft.currency,
    ...hosts.items.map(({ name }) => hostNameOf(name)).filter((name) => name !== ''),
  ]);

/** A row added and left empty is nothing to lose. */
export const isTyped = (draft: Draft, first: Draft): boolean => asTyped(draft) !== asTyped(first);

/** The time zone goes in with the dates, before the venue, which only moves them where it is another. */
const SAVED: readonly Part[] = ['name', 'type', 'dates', 'venue', 'hosts', 'currency'];

export function createdFrom(draft: Draft, photo: boolean): SampleEvent {
  const { items } = draft.hosts;
  const sent = { ...draft, hosts: { items: newEventHosts(items), removed: null } };

  return {
    ...SAVED.reduce((event, part) => savedAs(part, sent, event), NEW_EVENT),
    photo,
  };
}

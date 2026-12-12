import { EVENT_TYPES, LOCALE_CODES } from '@soirely/domain';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

/**
 * The catalogue facts only this app knows.
 *
 * Parity, slots, plural families and empty messages are checked in
 * @soirely/i18n-lint, over every surface at once. What cannot live there is
 * this: the layouts screen resolves `layouts.${kind}` from a variable, so no
 * static check — here or there — can follow it to the three keys it needs.
 * They are asserted by name because nothing else can.
 */
const KINDS = ['phone', 'tabletPortrait', 'tabletLandscape'] as const;

it.each(LOCALE_CODES)('%s has a description for each layout kind', (locale) => {
  const catalogue = JSON.parse(
    readFileSync(join(import.meta.dirname, 'locales', `${locale}.json`), 'utf8'),
  ) as { layouts?: Record<string, unknown> };

  const missing = KINDS.filter((kind) => typeof catalogue.layouts?.[kind] !== 'string');

  expect(missing, `layouts.${missing.join(', layouts.')} missing from ${locale}`).toEqual([]);
});

it.each(LOCALE_CODES)('%s has a label for each event type', (locale) => {
  const catalogue = JSON.parse(
    readFileSync(join(import.meta.dirname, 'locales', `${locale}.json`), 'utf8'),
  ) as { eventTypes?: Record<string, unknown> };

  const missing = EVENT_TYPES.filter((type) => typeof catalogue.eventTypes?.[type] !== 'string');

  expect(missing, `eventTypes.${missing.join(', eventTypes.')} missing from ${locale}`).toEqual([]);
});

const INVITATION_KEYS = ['title', 'soirelysOwn', 'sentWhenLive', 'noteFrom', 'nowInvited_other'];

it.each(LOCALE_CODES)('%s has the Invitation conversation’s words (sc-152467)', (locale) => {
  const catalogue = JSON.parse(
    readFileSync(join(import.meta.dirname, 'locales', `${locale}.json`), 'utf8'),
  ) as { eventMessages?: { invite?: Record<string, unknown> } };

  const missing = INVITATION_KEYS.filter(
    (key) => typeof catalogue.eventMessages?.invite?.[key] !== 'string',
  );

  expect(missing, `eventMessages.invite.${missing.join(', ')} missing from ${locale}`).toEqual([]);
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ApiError } from '@soirely/api-client';
import { eventFormErrors, firstRefusedOf } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it, vi } from 'vitest';

import { blankEvent, coverAfterCreate, sendOutcome } from '../kit/eventForm.ts';

const t = ((key: string) => key) as unknown as TFunction;
const screen = readFileSync(join('src', 'components', 'NewEvent.tsx'), 'utf8');
const send = screen.slice(
  screen.indexOf('async function send('),
  screen.indexOf('const pickStart'),
);

function refusal(violations: { propertyPath: string; message: string; code: string }[]): ApiError {
  const problem = {
    type: 'https://soirely.com/errors/validation_failed',
    title: 'No.',
    status: 422,
    violations,
  };

  return new ApiError(problem, new Response(JSON.stringify(problem), { status: 422 }));
}

describe('enquiry proposals follow their field’s messages (sc-31233)', () => {
  const edits = readFileSync(join('src', 'components', 'EventEdits.tsx'), 'utf8');

  it('reads a field’s error or help before its proposal', () => {
    const field = readFileSync(join('src', 'components', 'EventField.tsx'), 'utf8');
    expect(field).toContain('[headID, boxID, linesID, afterID]');
  });

  it('reads the date and time controls and their messages before the proposal', () => {
    expect(edits).toContain('[pairID, linesID, proposalID]');
  });

  it('adds to the date pair’s existing gap only when a line precedes the proposal', () => {
    expect(edits).toContain('const hasLines = Children.toArray(children).length > 0;');
    expect(edits).toContain('nativeID={proposalID} style={hasLines && styles.proposalAfterLines}');
    expect(edits).toContain('pairLines: { gap: tokens.spaceXs }');
    expect(edits).toContain('proposalAfterLines: { marginTop: tokens.spaceLg - tokens.spaceXs }');
  });
});

describe("the app's New event refuses on its fields (sc-48607)", () => {
  it('focuses Event name when a blank event is sent', () => {
    const blank = blankEvent({ timezone: 'Africa/Lagos', currency: 'NGN' });
    const found = eventFormErrors(blank, t);

    expect(firstRefusedOf(found, {}, blank.hosts)).toEqual({ field: 'name' });
    expect(send).toMatch(/const found = eventFormErrors\(typed, t\);[\s\S]*refuse\(\s*found,/u);
  });

  it('lands a 422 on the time zone under Time zone', () => {
    const outcome = sendOutcome(
      refusal([{ propertyPath: 'timeZone', message: 'Pick a real zone.', code: 'x' }]),
      t,
    );

    expect(outcome).toEqual({ kind: 'refused', errors: { timeZone: 'Pick a real zone.' } });
    expect(send).toContain('refuse(outcome.errors, outcome.hosts);');
    expect(screen).toContain('error={errors.timeZone ?? null}');
  });

  it('says Created once its cover is settled, and opens the event after the line has been up', () => {
    expect(send).toMatch(
      /const created = await createFrom\([\s\S]*await coverAfterCreate\([\s\S]*setStatus\('created'\);\s*setOpening\(created\.id\);/u,
    );
    expect(send).not.toContain('onCreated(');
    expect(screen).toContain('const OPENING_MS = 1600;');
    expect(screen).toMatch(/setTimeout\(\(\) => opens\.current\(opening\), OPENING_MS\)/u);
  });
});

describe("the app's New event cover, after the event exists (sc-48607)", () => {
  it('says on the event page a photo whose upload failed after Create event was tapped', async () => {
    const attach = vi.fn(() => Promise.resolve());
    const refuse = vi.fn();

    await coverAfterCreate({ refused: 'The photo did not upload.' }, attach, refuse, () => 'x');

    expect(attach).not.toHaveBeenCalled();
    expect(refuse).toHaveBeenCalledWith('The photo did not upload.');
  });

  it('attaches an uploaded photo, and says a refused attach on the page', async () => {
    const attach = vi.fn(() => Promise.reject(new Error('no')));
    const refuse = vi.fn();

    await coverAfterCreate({ key: 'k1' }, attach, refuse, () => 'Refused.');

    expect(attach).toHaveBeenCalledWith('k1');
    expect(refuse).toHaveBeenCalledWith('Refused.');
  });

  it('says nothing of a photo removed before its upload finished', async () => {
    const attach = vi.fn(() => Promise.resolve());
    const refuse = vi.fn();

    await coverAfterCreate(null, attach, refuse, () => 'x');

    expect(attach).not.toHaveBeenCalled();
    expect(refuse).not.toHaveBeenCalled();
  });
});

describe("the app's New event keeps today's arrival note and cover fields (sc-48607)", () => {
  it('draws the venue part’s arrival note under the address, with its refusal', () => {
    const venue = screen.slice(
      screen.indexOf('<VenueFieldsView'),
      screen.indexOf('</Part>', screen.indexOf('<VenueFieldsView')),
    );

    expect(venue).toMatch(/<ArrivalNoteField[\s\S]*error=\{errors\.arrivalNote \?\? null\}/u);
    expect(screen).toContain('arrivalNote: noteInput,');
  });

  it('sends the chosen position and description up with the photo', () => {
    expect(send).toContain('position: POSITION_AT[position],');
    expect(send).toContain("description: described.trim() === '' ? null : described.trim(),");
    expect(screen).toMatch(/<CoverPhotoFields[\s\S]*onRemove=\{removePhoto\}/u);
  });

  it('refuses a description over its limit before anything is created', () => {
    const before = send.slice(0, send.indexOf('api.createEvent'));

    expect(before).toMatch(/describeWrong[\s\S]*eventCover\.describeTooLong[\s\S]*return;/u);
  });
});

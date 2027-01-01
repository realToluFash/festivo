import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const enquiry = read('EnquiryScreen.tsx');
const newEvent = read('NewEvent.tsx');
const events = read('EventsScreen.tsx');
const page = read('EventPage.tsx');
const parts = read('FromEnquiryParts.tsx');
const send = newEvent.slice(
  newEvent.indexOf('async function send('),
  newEvent.indexOf('const pickStart'),
);

describe("an enquiry's Create event (sc-31232)", () => {
  it('shows Create event only where it may, and the Member’s line in its place', () => {
    expect(enquiry).toMatch(/const createButton = \(\s*<Pill\s+ref=\{createOpener\}/u);
    expect(enquiry).toContain('const inHead = !useAccessibilitySizes() && docked;');
    expect(enquiry).toContain('{parts.creates && !inHead && createButton}');
    expect(enquiry).toContain('besideTitle={parts.creates && inHead ? createButton : undefined}');
    expect(enquiry).toMatch(
      /\{parts\.memberLine && \([\s\S]*?t\('enquiries\.event\.memberLine'\)/u,
    );
  });

  it('opens New event over the enquiry, filled from it', () => {
    expect(enquiry).toMatch(/<NewEventScreen[\s\S]*?filled=\{making\.filled\}/u);
    expect(enquiry).toContain('onNotOpen={() => {');
    expect(enquiry).toContain("reloadSaying(t('enquiries.event.notOpen'));");
  });

  it('closes on enquiry_not_open', () => {
    expect(send).toMatch(
      /enquiryRefused === 'notOpen'\) \{\s*await sendingSaid\(\);\s*setStatus\('editing'\);\s*onNotOpen\?\.\(\);/u,
    );
  });

  it('shows the role refusal for a refused enquiry and the generic line for other failures', () => {
    expect(send).toMatch(
      /filled != null && error instanceof ApiError \? enquiryEventRefusalOf\(error\) : null/u,
    );
    expect(send).toContain(
      "enquiryRefused === 'forbidden' ? 'enquiries.event.forbidden' : 'eventForm.notCreated'",
    );
    expect(newEvent).toContain('const failed = t(failedKey);');
    expect(newEvent).toContain(
      'status === \'failed\' && <EventNotice tone="broken" words={failed}',
    );
    expect(newEvent).toContain("setStatus((was) => (was === 'failed' ? 'editing' : was));");
  });

  it('says where the currency came from, else New event’s own line', () => {
    expect(newEvent).toContain(
      "enquiry.currencyHelp ?? t('eventForm.defaultsHint', { name: organisation.name })",
    );
  });

  it('draws the Lead part under Hosted by, and focuses Choose a lead after Remove', () => {
    expect(newEvent).toMatch(
      /afterFirstName=\{assistant\?\.strip\('host'\)\}\s*testID="eventForm\.hosts"\s*\/>\s*<\/Part>\s*\{enquiry\.lead\}/u,
    );
    expect(parts).toContain("on: next.chosen == null ? 'choose' : 'who'");
    expect(parts).toMatch(/<TextAction\s+ref=\{choose\}/u);
  });
});

describe("a Won enquiry's page", () => {
  it('links to the event it became', () => {
    expect(enquiry).toMatch(
      /\{parts\.became != null && \([\s\S]*?t\('enquiries\.event\.became', \{ event: parts\.became\.name \}\)/u,
    );
  });

  it('puts the way to its event beside Delete’s line, and in the refused Delete', () => {
    expect(enquiry).toContain(
      "<WonNote after={eventLink(enquiry.event, 'enquiry.won.deleteEvent')} />",
    );
    expect(enquiry).toContain(
      "won={<WonNote after={eventLink(raceEvent, 'enquiry.delete.event')} />}",
    );
  });

  it('reloads and says so when a stale Reopen or Close as lost meets the event', () => {
    expect(enquiry).toContain(".catch((error: unknown) => stayedWon(error, 'reopen'))");
    expect(enquiry).toContain("if (!stayedWon(error, 'close')) throw error;");
  });
});

describe('New event from Events (regression)', () => {
  it('opens as it did, with nothing from an enquiry', () => {
    const opened = events.slice(events.indexOf('<NewEventScreen'));

    expect(opened.slice(0, opened.indexOf('/>'))).not.toContain('filled=');
  });
});

describe("the event's Overview", () => {
  it('ends Details with the enquiry, only when there is one', () => {
    expect(page).toContain(
      'after: fromEnquiry == null ? undefined : <FromEnquiryLine from={fromEnquiry} />,',
    );
  });
});

describe('the words', () => {
  it('has every sc-31232 key in all four catalogues', () => {
    const keys = ['en', 'es', 'fr', 'pt'].map((locale) =>
      Object.keys(
        (
          JSON.parse(readFileSync(join('src', 'i18n', 'locales', `${locale}.json`), 'utf8')) as {
            enquiries: { event: Record<string, string> };
          }
        ).enquiries.event,
      ),
    );

    expect(keys[0]).toHaveLength(19);
    for (const one of keys) expect(one).toEqual(keys[0]);
  });
});

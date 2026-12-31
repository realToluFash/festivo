import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join('src', 'components', ...path), 'utf8');
const details = read('GuestDetails.tsx');
const guests = read('EventGuests.tsx');
const screen = read('EventScreen.tsx');
const messages = read('messages', 'EventMessages.tsx');

describe('Send reminder from a guest’s details (sc-155983)', () => {
  it('is the card’s second step and nowhere else, so a companion’s row has none', () => {
    const card = details.slice(
      details.indexOf('<GuestCover'),
      details.indexOf('nameRef={nameRef}'),
    );

    expect(card).toMatch(/also=\{\s*onRemind == null/);
    expect(details.match(/guestList\.sendReminder/g)).toHaveLength(1);
  });

  it('is offered on the guest as last read, so a reply takes it away', () => {
    expect(guests).toMatch(
      /onRemind=\{\s*pane\.kind === 'guest' &&\s*remindOffered\(pane\.guest, \{ \.\.\.event, phase: phase \?\? event\.phase \}, now\)/,
    );
  });

  it('opens a blank New message with that guest alone chosen', () => {
    expect(messages).toContain(
      "setDraft({ ...NEW_DRAFT, written: { ...BLANK, to: { kind: 'chosen', ids: [...remind] } } });",
    );
    expect(messages).toContain("setReminder({ at: 'draft' });");
  });

  it('goes back to the guest from a phone’s bar and an upright iPad’s top, saying Back', () => {
    expect(messages).toContain(
      "const goesBack = !forbidden && (pushes || (kind === 'tabletPortrait' && leavesReminder));",
    );
    expect(messages).toMatch(/leavesReminder\s*\? onLeaveReminder/);
    expect(messages).toMatch(
      /\|\| leavesReminder\s*\? 'focusedScreen\.back'\s*: 'eventNav\.messages'/,
    );
    expect(screen).toContain('opens={reminded ?? opensGuest}');
  });

  it('opens the list, not the guest, from a figure that counts guests', () => {
    expect(screen).toContain('onGuests={toGuests}');
    expect(screen).toMatch(/const toGuests = [^}]*setRemindedFrom\(null\);/);
  });
});

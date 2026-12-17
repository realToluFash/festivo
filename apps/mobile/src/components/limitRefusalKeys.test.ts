import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const refusal = source('LimitRefusal.tsx');

it('renders the line naming when the raise ends and what the plan allows after it', () => {
  expect(refusal).toMatch(/refusal\.raised != null && <Text[^>]*>\{refusal\.raised\}<\/Text>/u);
});

describe('Back from a plan-limit refusal gives the keys back to the form as they were (sc-100169, qa3 #131912)', () => {
  it('holds the keys as the ask does, rather than only putting them away', () => {
    expect(refusal).not.toMatch(/putKeysAway/u);
    expect(refusal).toMatch(
      /useEffect\(\(\) => \{\s*keptRef\.current = false;\s*const giveKeysBack = holdKeysUnderLayer\(\);/u,
    );
    expect(refusal).toMatch(/return \(\) => \{\s*const field = giveKeysBack\(keptRef\.current\);/u);
  });

  it('marks the refusal kept on Back, the scrim and the escape, before closing it', () => {
    expect(refusal).toMatch(/back: \(\) => \{\s*kept\.current = true;\s*onBack\(\);/u);
    expect(refusal.match(/useBackKept\(props\.onBack\)/gu)).toHaveLength(2);
    expect(refusal).toMatch(/<Sheet\s[^>]*onClose=\{back\}/u);
    expect(refusal).toMatch(/<SheetLayer[^>]*onClose=\{back\}/u);
    expect(refusal.match(/onBack=\{back\}\s+keptRef=\{kept\}/gu)).toHaveLength(2);
    expect(refusal).toMatch(/label=\{refusal\.back\}[\s\S]{0,160}onPress=\{onBack\}/u);
  });

  it("marks it kept when the screen's window closes it, as Android's system Back does (lead, PR #5421)", () => {
    expect(refusal).toMatch(/<\/SheetLayer>\s*\),\s*onClose: back,\s*\}/u);
    expect(refusal).not.toMatch(/export function LimitRefusalLayer/u);
  });

  it.each(['GuestForm.tsx', 'DuplicateEvent.tsx', 'MemberRequest.tsx'])(
    '%s takes its refusal layer and its close from the one hook',
    (file) => {
      const screen = source(file);
      expect(screen).toMatch(/useLimitRefusalOver\(/u);
      expect(screen).not.toMatch(/LimitRefusalLayer/u);
    },
  );
});

describe('the seats refusal opens only in the frame whose Accept met it (sc-100169, qa3 #131907)', () => {
  it.each(['NoOrganisation.tsx', 'InvitationRows.tsx'])(
    '%s opens it from its own answer, not the account-wide outcome',
    (file) => {
      expect(source(file)).toMatch(/<SeatsFullSheet\s+outcome=\{answer\}/u);
    },
  );
});

describe('From contacts under a support raise (sc-169213)', () => {
  const contacts = source('GuestsFromContacts.tsx');

  it('puts the raised title, deadline and projected figure in the amber panel', () => {
    expect(contacts).toMatch(
      /const planWords =[\s\S]*?peopleLimitWords\(\{ \.\.\.room, allowed: plan\.allowed, count: plan\.after \}, t\);\s*const wall =[\s\S]*?planWords != null\s*\? \{ \.\.\.planWords, excess: plan\.after - plan\.allowed \}/u,
    );
    expect(
      contacts.match(
        /<Amber title=\{wall\.title\} testID="guests\.review\.limit">([\s\S]*?)<\/Amber>/u,
      )?.[1],
    ).toMatch(
      /\{wall\.raised != null && <AmberLine ink text=\{wall\.raised\} \/>\}\s*<Text[^>]*>\s*\{wall\.figure\}/u,
    );
  });

  it('keeps Not added above its outcome, the raised details and the figure', () => {
    expect(contacts).toMatch(
      /const refusedWords =\s*refused == null\s*\? null\s*:\s*refused === 'plan'\s*\? planWords/u,
    );
    expect(contacts).toMatch(
      /title=\{t\('fromContacts\.notAddedTitle'\)\}[\s\S]*?<Refused[\s\S]*?limit=\{refusedWords\}/u,
    );
    expect(contacts.slice(contacts.indexOf('function Refused('))).toMatch(
      /\{line\}[\s\S]*?<ContactsRaisedDetails title=\{limit\.title\} line=\{limit\.raised\} \/>[\s\S]*?\{limit\.figure\}/u,
    );
  });
});

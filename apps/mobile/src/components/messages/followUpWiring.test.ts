import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const opened = page.slice(
  page.indexOf("else if (open != null && open.kind !== 'new') {"),
  page.indexOf('const whenItGoes ='),
);

describe('Write a follow-up in the app (sc-129290)', () => {
  it('checks and sends a follow-up naming the conversation it follows, through the ten seconds', () => {
    expect(page).toContain('inputOf(written, draft.follows?.id ?? null)');
    expect(page).toContain("{ ...inputOf(written, follows), goes: 'countdown' }");
  });

  it('opens a follow-up’s row at its conversation', () => {
    expect(page).toContain('(rows.find((row) => row.id === open.id)?.follows ?? open.id)');
    expect(page).toContain("onPress: () => setOpen({ kind: 'message', id: first.id })");
  });

  it('starts a row with Follow-up only while it counts down or sends', () => {
    expect(page).toContain("followUpBusy(row) ? `${t('eventMessages.followUp')} · ` : ''");
  });

  it('sits the follow line above each follow-up and above the one being written', () => {
    expect(opened.match(/<FollowLine count=/g)).toHaveLength(3);
  });

  it('puts sc-3957’s line at a sent message’s foot for a member who only reads', () => {
    expect(opened).toMatch(/footing === 'readOnly' \? \(\s*<OnlySendCard \/>/);
    expect(page).toContain('followFoot(shown, newest, manages)');
  });

  it('turns Write a follow-up off in the ten seconds and on a closed event, with its reason', () => {
    expect(opened).toMatch(
      /placeholder=\{t\('eventMessages\.writeFollowUp'\)\}\s+locked\s+off=\{footing === 'off'\}\s+reason=\{closedWords\}/,
    );
  });

  it('locks To while the follow-up is written', () => {
    expect(opened).toMatch(/<ToHead[\s\S]*?locked=\{followTo\}/);
  });
});

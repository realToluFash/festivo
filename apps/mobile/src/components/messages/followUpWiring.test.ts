import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const opened = page.slice(
  page.indexOf("else if (open != null && open.kind !== 'new') {"),
  page.indexOf('const whenItGoes ='),
);
const followFootWritten = opened.slice(
  opened.indexOf('followingOpen && draft != null ? ('),
  opened.indexOf('<NewComposer'),
);

describe('Write a follow-up in the app (sc-129290)', () => {
  it('checks and sends a follow-up naming the conversation it follows, through the ten seconds', () => {
    expect(page).toContain('inputOf(written, draft.follows?.id ?? null)');
    expect(page).toMatch(
      /\.\.\.inputOf\(written, follows\),\s*\.\.\.\(without\.length > 0 \? \{ without \} : \{\}\),\s*\.\.\.\(draft\.step\.kind === 'check' && draft\.step\.check\.rates != null\s*\? \{ rates: draft\.step\.check\.rates \}\s*: \{\}\),\s*goes: 'countdown'/,
    );
  });

  it('uses the same confirmation for keyboard Go and the phone check button', () => {
    expect(page).toContain('const confirmFollowUp = () => confirmCheckedFollowUp(draft, send);');
    expect(page).toContain('onGo={phone ? confirmFollowUp : () => send(draft.written)}');
    expect(page).toContain(
      "onConfirm={phone && draft.step.kind === 'check' ? confirmFollowUp : undefined}",
    );
  });

  it('opens a follow-up’s row at its conversation', () => {
    expect(page).toContain('(rows.find((row) => row.id === open.id)?.follows ?? open.id)');
    const messageRow = page.slice(
      page.indexOf('const messageItem ='),
      page.indexOf('const sectionOf ='),
    );
    expect(messageRow).toMatch(
      /onPress: \(\) => \{[\s\S]*?restoreFollowUp\(first\.id\);\s*setOpen\(\(was\) => \(\{\s*kind: 'message',\s*id: first\.id,/,
    );
  });

  it('starts a row with Follow-up by the rule the web uses', () => {
    expect(page).toContain('busy: followUpBusy(conversation)');
    expect(page).toContain("followUp ? `${t('eventMessages.followUp')} · ` : ''");
  });

  it('turns the foot off from the list’s row of the newest follow-up, before or without its details', () => {
    expect(page).toMatch(
      /const newestFollow =\s+openConversation != null && openConversation\.messages\.length > 1\s+\? openConversation\.newest/,
    );
    expect(opened).toContain('(newestFollow ?? shown)');
  });

  it('offers Try again when a follow-up’s details fail to load', () => {
    expect(page).toMatch(/failing\.failed\('follows'\);\s*setFollowFailed\(openId\);/);
    expect(page).toMatch(/failing\.answered\('follows'\);\s*setFollowed\(/);
    expect(opened).toMatch(/followsFailed && \(\s*<Failed/);
  });

  it('reads again while the list or the open message last failed, and stops once each answers (sc-138230)', () => {
    expect(page).toMatch(
      /\} else \{\s*failing\.failed\('list'\);\s*setList\(\(was\) =>\s*was\.kind === 'loaded' \|\| was\.kind === 'forbidden' \? was : \{ kind: 'failed' \},?\s*\);/,
    );
    expect(page).toMatch(
      /failing\.answered\('list'\);\s*const active = visible\.current;[\s\S]*?setList\(\(was\) => \{[\s\S]*?return \{ kind: 'loaded', rows, automatic: found\.automatic \};/,
    );
    expect(page).toMatch(/failing\.answered\('list'\);\s*setList\(\{ kind: 'forbidden' \}\);/);
    expect(page).toMatch(
      /setFailedId\(openId\);\s*retryOpenRead\(!\(error instanceof ApiError\) \|\| error\.status >= 500\);/,
    );
    expect(page).toMatch(
      /setDetail\(shown\);\s*setFailedId\(null\);\s*if \(localNew != null && sendingAfterCountdown\(shown\)\) retryOpenRead\(true\);\s*else failing\.answered\('open'\);/,
    );
    expect(page).toContain('const NEW_READ_RETRY_DELAYS_MS = [5_000, 10_000];');
    expect(page).toMatch(
      /const attempts = newReadRetries\.get\(localNew\) \?\? 0;\s*const delay = NEW_READ_RETRY_DELAYS_MS\[attempts\];\s*if \(delay != null\) \{\s*failing\.answered\('open'\);\s*retry = setTimeout\(\(\) => \{\s*newReadRetries\.set\(localNew, attempts \+ 1\);\s*read\(\);\s*\}, delay\);\s*return;\s*\}\s*\}\s*failing\.failed\('open'\);/,
    );
  });

  it.each([
    ['check', 'recheck', 'draft.follows?.id ?? null', 'sendProblem(error)'],
    ['recheck', 'tick', 'draft.follows?.id ?? null', 'sendProblem(error)'],
    ['send', 'stopCountdown', 'follows', 'keepFailed(request, written, error)'],
    ['scheduleNew', 'editWrite', 'follows', 'keepFailed(request, written, error)'],
  ])(
    'handles a zero-recipient refusal before %s falls back to generic errors',
    (name, next, id, fallback) => {
      const handler = page.split(`  const ${name} =`)[1]?.split(`  const ${next} =`)[0] ?? '';
      const refused = handler.indexOf(`if (refuseFollowUp(error, ${id}, written.message))`);
      expect(refused).toBeGreaterThanOrEqual(0);
      expect(handler.indexOf(fallback)).toBeGreaterThan(refused);
      if (name === 'send') expect(handler.indexOf('sendProblem(error)')).toBeGreaterThan(refused);
    },
  );

  it('reconciles the refusal against the freshly read conversation', () => {
    expect(page).toMatch(
      /setDetail\(shown\);[\s\S]*?clearRestoredFollowUp\(was.refusedFollowUps, found, ask\);/,
    );
  });

  it('says a closed event’s 409 over the follow-up being written, in the API’s words', () => {
    expect(page).toContain('const words = refusalWords(problem, t);');
    expect(followFootWritten).toContain(
      '{draft.line != null && <DraftRefusalLine line={draft.line} />}',
    );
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

  it('counts the live audience under the mini composer and describes why it is off', () => {
    const composer = readFileSync(join('src', 'components', 'messages', 'Composer.tsx'), 'utf8');
    const mini = composer.slice(
      composer.indexOf('export function MiniComposer('),
      composer.indexOf('export function WhyNot('),
    );

    expect(page).toContain('followUpRecipientCount(conversation, followPeople)');
    expect(opened).toMatch(
      /followRecipients=\{\s*footing === 'off' && followRefusal == null \? undefined : followRecipients\s*\}/u,
    );
    expect(mini).toContain("followRecipients === 0 ? t('eventMessages.noRecipientsLeft')");
    expect(mini).toContain('const off = held || reason != null || unavailable != null;');
    expect(mini).toContain('disabled={off}');
    expect(mini).toContain('accessibilityHint={unavailable}');
    expect(mini).toContain('const shown = keptFollowUp(followRecipients, kept);');
    expect(mini).toContain('{shown ?? placeholder}');
    expect(mini).toContain(
      "unavailable ?? t('eventMessages.followLine', { count: followRecipients })",
    );
  });

  it('restores the live audience after Cancel and uses the disabled composer when it reaches zero', () => {
    expect(page).toContain('followUpRecipientCount(first, messagePeople(first))');
    expect(page).toContain('follows: { id: follows, people: recipients }');
    expect(opened).toContain(
      'const followCount = followRecipients ?? draft?.follows?.people ?? followPeople;',
    );
    expect(opened).toContain('<FollowLine count={followCount} />');
    expect(page).toMatch(/draft\?\.follows\?\.id === openId &&\s*followRecipients !== 0/u);
    expect(opened).toMatch(
      /kept=\{\s*followRefusal\?\.body \?\?\s*\(draft\?\.follows\?\.id === openId \? draft\.written\.message : undefined\)/u,
    );
    expect(opened).toContain('refusal={followRefusal?.words}');
  });

  it('omits the Messages list mini composer behind a phone follow-up check', () => {
    expect(page).toContain('const followToFolded = phone && followCheck != null;');
    expect(page).toMatch(
      /\{composerInList && !followToFolded && \(\s*<View style=\{styles\.composerInList\}>\{mini\}<\/View>\s*\)\}/u,
    );
    expect(page).toContain('const pinsComposer = !composerInList && !followToFolded;');
    expect(page).toMatch(/\{pinsComposer && \(\s*<View\s+style=\{\[styles\.phoneFoot,/u);
    expect(opened).toMatch(
      /detail=\{\s*followCheck != null \|\| scrollsWithComposer \|\| sendOnPage\s*\? null\s*:/,
    );
  });

  it('puts a follow-up already started away while Resend has its check open (sc-199878)', () => {
    expect(page).toMatch(
      /const followingOpen =\s+open\?\.kind === 'message' &&\s+open\.resend == null &&/u,
    );
  });

  it('locks To while the follow-up is written', () => {
    expect(opened).toMatch(/<ToHead[\s\S]*?locked=\{followTo\}/);
  });
});

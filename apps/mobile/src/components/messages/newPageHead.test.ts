import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const page = messages.slice(messages.indexOf('function NewPage('));
const bar = readFileSync(join('src', 'components', 'messages', 'PhoneBar.tsx'), 'utf8');

describe('New message’s head (sc-32077, on ux’s #117841 on sc-93683)', () => {
  it('is one bar on the phone, ‹ Messages with New message beside it, as the iPad’s lit list row names the pane', () => {
    const head = page.slice(page.indexOf('const bar = phone ?'), page.indexOf('const whole ='));
    expect(head).toMatch(
      /<PhoneBar\s+title=\{heading\}\s+onBack=\{onBack\}\s+backLabel=\{backLabel\}/,
    );
    expect(bar).toContain('<Back label={backLabel} onPress={onBack}');
    expect(bar).toMatch(
      /<Text ref=\{headRef\} size=\{17\} weight="bold" numberOfLines=\{1\}[^>]*>\s*\{title\}/,
    );
    expect(page.match(/eventMessages\.newMessage/g)).toHaveLength(1);
  });

  it('heads the preview as it heads the writing, both drawn whole', () => {
    expect(page).toContain('if (preview != null)\n    return whole(');
    expect(page).toContain('return whole(\n    <KeysClear');
  });

  it('takes the frame’s bell, title and tab bar away while it shows', () => {
    expect(messages).toContain(
      "const ownBar = phone && (open?.kind === 'new' || givingWay != null);",
    );
    expect(screen).toContain('const ownBar = phone && messages && messagesBack?.ownBar === true;');
    expect(screen).toContain('ownChrome={ownBar}');
  });

  it('draws the as-of band under its one bar, not under the clock (sc-32077, qa3’s #121108)', () => {
    expect(page).toMatch(
      /\{bar\}\s*<OfflineBandBounds[^>]+>\s*<OfflineBand stale=\{offline\} inFront=\{inFront\} \/>/,
    );
    expect(screen).toContain('ownOffline ? null : opened.stale');
    expect(screen).toContain('offline={opened.stale}');
  });

  it('keeps the heading outside the inner stream while To scrolls with it', () => {
    const start = page.lastIndexOf('<ScrollView', page.indexOf('ref={stream}'));
    const stream = page.slice(start, page.indexOf('</ScrollView>', start));
    expect(stream).not.toContain('newMessage');
    expect(stream).toContain('{!toFixed && !toFolded && toHead}');
  });

  it('folds To into one line over the check on a phone, so its chips show once (sc-126757, qa3’s #131502)', () => {
    expect(page).toContain('const toFolded = phone && checking;');
    expect(page).toMatch(
      /\{!sendBeside && phoneHead\}\s*\{preview == null && toFolded && \(\s*<CheckToBand\s+to=\{t\('eventMessages\.toAudience', \{ audience: miniTo \}\)\}\s+channels=\{written.channels\}\s+\/>\s*\)\}\s*\{page\}/,
    );
    expect(page).toContain('{!toFolded && toFixed && (');
    expect(page).toContain('{!toFixed && !toFolded && toHead}');
  });

  it('keeps TalkBack on Subject, not on ‹ Messages, as the keys open over the check (sc-204291)', () => {
    expect(page).toContain(
      'if (toFolded && keysUp) keepFieldFocusFrom(subjectRef.current, NEW_BACK_ID);',
    );
    expect(page).toContain('backId={NEW_BACK_ID}');
  });

  it('rules To off from the stream on the iPad, as the demo’s pane head is', () => {
    expect(page).toContain('[styles.underBar, styles.phonePad] : styles.toRuled}>{toHead}');
  });
});

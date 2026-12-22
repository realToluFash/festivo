import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const composer = readFileSync(join('src', 'components', 'messages', 'Composer.tsx'), 'utf8');
const follow = messages.slice(
  messages.indexOf('function FollowUpScroll('),
  messages.indexOf('function FootStream('),
);
const page = messages.slice(
  messages.indexOf('function NewPage('),
  messages.indexOf('const styles ='),
);
const compose = page.slice(
  page.indexOf('const compose = ('),
  page.indexOf('return whole(\n    <KeysClear'),
);
const outer = page.slice(
  page.lastIndexOf('<ScrollView', page.indexOf('ref={page}')),
  page.lastIndexOf('</ScrollView>'),
);

describe('New message on a phone on its side with the keys up (sc-31556, on qa6’s #153517)', () => {
  it('scrolls the whole page, To over the composer, only there', () => {
    expect(page).toContain('hasPageScroller && onItsSideTyping({ phone, ...frame, keysUp })');
    expect(outer).toContain(
      'contentContainerStyle={sideways ? styles.wholePage : styles.pageHeld}',
    );
    expect(messages).toContain('pageHeld: { flex: 1, flexShrink: 1 }');
    expect(compose).toContain('scrollEnabled={!sideways}');
    expect(compose.indexOf('{!toFixed && !toFolded && toHead}')).toBeGreaterThan(0);
    expect(compose.indexOf('<NewComposer')).toBeGreaterThan(compose.indexOf('toHead}'));
  });

  it('keeps one composer in one place, as a remounted field drops the keys', () => {
    expect(page.match(/<NewComposer/g)).toHaveLength(1);
    expect(page).not.toMatch(/sideways (&&|\?) \(?\s*</);
  });

  it('keeps a tap on To or its chips from only putting the keys away', () => {
    expect(outer).toContain('keyboardShouldPersistTaps="handled"');
    expect(compose).toContain('keyboardShouldPersistTaps="handled"');
  });

  it('keeps the keys up through a drag on the conversation, upright (sc-137714, on qa8’s #163427)', () => {
    expect(outer.slice(0, outer.indexOf('>\n'))).toContain(
      'disableScrollViewPanResponder={!sideways}',
    );
  });

  it('scrolls the bar with New and leaves Send outside that scroll while typing sideways', () => {
    expect(page).toContain('const sendBeside = sideways && !checking && preview == null;');
    expect(page).toContain('{!sendBeside && phoneHead}');
    expect(outer).toContain('{sendBeside && phoneHead}');
    expect(outer).toContain('sendBeside && pageBesideSend');
    expect(page).toMatch(/<\/ScrollView>[\s\S]*?<ComposerBesideSend>\s*<ComposerSend/u);
  });

  it('settles at the newly focused field after a refusal or a drag', () => {
    expect(page).toContain('refusedAt: sideways ? null : refusedNow.current');
    expect(page).toMatch(
      /onFieldFocus: \(\) => \{\s*hold.current = holdAfter\(hold.current, \{ kind: 'settleAfresh', refusedAt: null \}\);\s*settle\(\);/u,
    );
    expect(page).toContain('messageFootScrollTop(content, height, underMessage)');
  });

  it('opens Subject below the notice and draft line, and still settles a new refusal at its line', () => {
    expect(compose).toMatch(
      /pageView\.current\.footAt = y;\s+pageView\.current\.footHeight = height;/u,
    );
    expect(page).toMatch(
      /sendBeside && hold\.current\.refusedAt == null\s+\? subjectTopAt\(footAt, footHeight, composerHeight\)\s+: footAt/u,
    );
    expect(page).toContain('pageView.current.composerHeight = height;');
  });

  it('counts each refusal beside To, so the same one twice moves the page up twice', () => {
    for (const said of ['const nobody = (', 'const chooseNone = (']) {
      const from = messages.indexOf(said);
      expect(messages.slice(from, messages.indexOf('\n  };', from))).toContain(
        'setToRefusals((was) => was + 1);',
      );
    }
  });

  it('counts each refusal by the composer, and settles where its line is', () => {
    const outside = messages.slice(0, messages.indexOf('function NewPage('));
    expect(outside).toContain('setSendRefusals((was) => was + 1);');
    expect(outside.match(/refuseSend\(\{/g)).toHaveLength(7);
    expect(outside).not.toMatch(/change\(\(was\) => \(\{[^;]*\bline(,|: (t\(|refusalLine))/);
    expect(page).toContain(
      "draft.line != null || refused.subject != null ? 'head' : refusedField;",
    );
    expect(page).toContain("{ kind: 'refused', at: refusedNow.current }");
  });
});

describe('both follow-ups on a phone on its side with the keys up (sc-199878)', () => {
  it('settles at the newly focused field after a drag', () => {
    expect(follow).toMatch(
      /onFieldFocus: \(\) => \{\s+hold\.current = HOLD_STARTS;\s+settle\(\);/u,
    );
    expect(follow).toMatch(
      /to === 'end' && sendBeside && underMessage != null\)\s+page\.current\?\.scrollTo\(\{\s+y: messageFootScrollTop\(content, height, underMessage\)/u,
    );
    expect(composer.match(/landscape\?\.onFieldFocus\(\);/gu)).toHaveLength(2);
  });

  it('measures the composer below notices, including when the keyboard comes up', () => {
    expect(composer).toContain('landscape?.onComposerLayout(height, underMessage);');
    expect(composer).toContain('useLayoutEffect(reportComposerLayout, [reportComposerLayout]);');
    expect(follow).toMatch(/view\.current\.footAt = y;\s+view\.current\.footHeight = height;/u);
    expect(follow).toContain('view.current.composerHeight = height;');
    expect(follow).toContain(
      'top: sendBeside ? subjectTopAt(footAt, footHeight, composerHeight) : footAt',
    );
  });

  it('insets the pushed conversation page in landscape with or without the keyboard', () => {
    expect(messages).toMatch(
      /if \(open\.kind === 'message' && phone\)\s+page = \(\s+<View\s+style=\{\[\s+styles\.fill,\s+\{ paddingTop: insets\.top, paddingBottom: keysUp \? 0 : insets\.bottom \},\s+phoneLandscape && sideInsets\('phone', insets\),\s+\]\}/u,
    );
  });
});

describe('New message touch exploration on Android (sc-198814, sc-199322)', () => {
  it('uses only the conversation scroller on an upright phone across keyboard changes', () => {
    expect(page).toContain('const frame = useWindowFrame();');
    expect(page).toContain(
      "const androidPhoneOnItsSide = Platform.OS === 'android' && phoneOnItsSide({ phone, ...frame });",
    );
    expect(page).toContain(
      "const hasPageScroller = phone && (Platform.OS !== 'android' || androidPhoneOnItsSide);",
    );
    expect(page).toMatch(
      /\{hasPageScroller \? \(\s*<ScrollView\s+ref=\{page\}[\s\S]*?<\/ScrollView>\s*\) : \(\s*compose\s*\)\}/u,
    );
    expect(compose).toMatch(
      /<ScrollView\s+ref=\{stream\}[\s\S]*?<CheckCard[\s\S]*?<\/ScrollView>[\s\S]*?<NewComposer/u,
    );
  });

  it('keeps the landscape wrapper enabled for hover while the inner scroller handles the check', () => {
    expect(outer).toContain('scrollEnabled={sideways || androidPhoneOnItsSide}');
    expect(outer).toContain('scrollsChildToFocus={!sideways}');
    expect(outer).toContain('disableScrollViewPanResponder={!sideways}');
    expect(compose).toContain('nestedScrollEnabled={androidPhoneOnItsSide && !sideways}');
  });

  it('settles the landscape composer after the Android scroll view mounts', () => {
    expect(page).toMatch(
      /if \(!sideways \|\| Platform\.OS !== 'android'\) \{\s*settleNow\(\);\s*\} else if \(pendingSettle\.current == null\) \{\s*pendingSettle\.current = afterMount/u,
    );
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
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

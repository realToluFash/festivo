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
    expect(outer).toContain('onePage ? styles.wholePage : styles.pageHeld,');
    expect(messages).toContain('pageHeld: { flex: 1, flexShrink: 1 }');
    expect(compose).toContain('scrollEnabled={!onePage ||');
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
      'disableScrollViewPanResponder={!onePage}',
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
    expect(page).toContain('refusedAt: typingOnPage ? null : refusedNow.current');
    expect(page).toMatch(
      /onFieldFocus: \(\) => \{\s*if \(sendOnPage\) return;\s*hold.current = holdAfter\(hold.current, \{ kind: 'settleAfresh', refusedAt: null \}\);\s*settle\(\);/u,
    );
    expect(page).toContain('messageFootScrollTop(content, height, underMessage)');
  });

  it('opens Subject below the notice and draft line, and still settles a new refusal at its line', () => {
    expect(compose).toMatch(
      /pageView\.current\.footAt = y;\s+pageView\.current\.footHeight = height;/u,
    );
    expect(page).toMatch(
      /\(typingOnPage && hold\.current\.refusedAt == null\) \|\| sendOnPage\s+\? subjectTopAt\(footAt, footHeight, composerHeight\)\s+: footAt/u,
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
      "subjectRefused || (draft.line != null && !sendOnPage) ? 'head' : refusedField;",
    );
    expect(page).toContain("{ kind: 'refused', at: refusedNow.current }");
  });
});

describe('both follow-ups on a phone on its side with the keys up (sc-199878)', () => {
  it('settles at the newly focused field after a drag', () => {
    expect(follow).toMatch(
      /onFieldFocus: \(\) => \{\s+if \(sendOnPage\) return;\s+hold\.current = HOLD_STARTS;\s+settle\(\);/u,
    );
    expect(follow).toMatch(
      /to === 'end' && sendBeside && underMessage != null\)\s+page\.current\?\.scrollTo\(\{\s+y: messageFootScrollTop\(content, height, underMessage\)/u,
    );
    expect(composer.match(/landscape\?\.onFieldFocus\(\);/gu)).toHaveLength(2);
  });

  it('measures the composer below notices, including when the keyboard comes up', () => {
    expect(composer).toContain('landscape?.onComposerLayout(height, underMessage);');
    expect(composer).toContain('useLayoutEffect(reportComposerLayout, [reportComposerLayout]);');
    expect(follow).toMatch(
      /view\.current\.footAt = y;\s+view\.current\.footHeight = height - footRoom;/u,
    );
    expect(follow).toContain('view.current.composerHeight = height;');
    expect(follow).toContain(
      'composerMeasured ? subjectTopAt(footAt, footHeight, composerHeight) : footAt',
    );
  });

  it('insets the pushed conversation page in landscape with or without the keyboard', () => {
    expect(messages).toMatch(
      /if \(open\.kind === 'message' && phone\)\s+page = \(\s+<View\s+style=\{\[\s+styles\.fill,\s+\{ paddingTop: insets\.top, paddingBottom: keysUp \|\| footRoom > 0 \? 0 : insets\.bottom \},\s+phoneLandscape && sideInsets\('phone', insets\),\s+\]\}/u,
    );
  });
});

describe('landscape message drafts with the keyboard down (sc-199878)', () => {
  it('scrolls New beneath the fixed bar, with To above the notice and the in-row Send', () => {
    expect(page).toContain('const phoneLandscape = phoneOnItsSide({ phone, ...frame });');
    expect(page).toContain(
      'const sendOnPage = (phoneLandscape || stopOnPage) && !keysUp && !checking && preview == null;',
    );
    expect(page).toContain('const onePage = typingOnPage || sendOnPage || checkOnPage;');
    expect(page).toContain('const toFixed = !sendOnPage && !(phone && keysUp);');
    expect(outer).toContain('scrollEnabled={onePage || androidPageScroller}');
    expect(compose).toContain('scrollEnabled={!onePage ||');
    expect(compose).toMatch(
      /\{!toFixed && !toFolded && toHead\}[\s\S]*?draft\.line[\s\S]*?<NewComposer/u,
    );
    expect(composer).toContain('{landscape?.beside !== true && (');
    expect(page).toContain("else if (to === 'end') scroller.current?.scrollToEnd");
  });

  it('returns from the To refusal to Send when the audience is corrected', () => {
    expect(page).toMatch(
      /if \(!sendOnPage \|\| toBlocked \|\| hold\.current\.refusedAt !== 'to'\) return;\s*hold\.current = holdAfter\(hold\.current, \{ kind: 'settleAfresh', refusedAt: refusedNow\.current \}\);\s*settle\(\);/u,
    );
  });

  it('keeps the To refusal in sight when the keyboard dismisses', () => {
    expect(page).toMatch(
      /if \(sendOnPage && hold\.current\.refusedAt === 'to'\) \{\s*settle\(\);\s*return;\s*\}\s*hold\.current = holdAfter/u,
    );
  });

  it('returns to the in-row Send after a refusal without a field error', () => {
    expect(page).toMatch(
      /if \(refusedNow\.current != null\)\s*hold\.current = holdAfter[^;]+;\s*else if \(sendOnPage\) hold\.current = HOLD_STARTS;\s*else return;\s*settle\(\);/u,
    );
  });

  it('resettles both composers for a stop press without announcing an earlier field error', () => {
    expect(messages).toContain(
      'const composerRefusals = sendRefusals + (stopRefused?.on === showing ? stopRefused.press : 0);',
    );
    expect(messages).toMatch(
      /<NewPage\b[^]*?refusals=\{composerRefusals\}\s*sendRefusals=\{sendRefusals\}/u,
    );
    expect(messages).toMatch(/<FollowUpScroll\b[^]*?refusals=\{composerRefusals\}/u);
    expect(compose).toContain('refusalAttempt={sendRefusals}');
  });

  it('settles a refused follow-up Subject at the composer top with the keys down', () => {
    expect(messages).toContain('subjectRefused={followRefused.subject != null}');
    expect(follow).toContain(
      'footFirst: sendOnPage ? subjectRefused : subjectRef.current?.isFocused() === true',
    );
  });

  it('gives both active follow-up drafts room for the full composer and settles repeated refusals', () => {
    expect(messages).toMatch(
      /const sendOnPage =\s*\(phoneLandscape \|\| stopOnPage\) && !keysUp && followingOpen && !followToFolded;/u,
    );
    expect(messages).toContain(
      'const footShrinks = phone && !keysUp && !sendOnPage && !miniOnPage;',
    );
    expect(messages).toContain(
      'footStyle={[phone && styles.phonePad, footShrinks && styles.shrink]}',
    );
    expect(messages).toContain('sendOnPage={sendOnPage}');
    expect(follow).toContain('const composerOnPage = sideways || sendOnPage;');
    expect(follow).toMatch(/if \(!sendOnPage\) return;\s*startHold\(\);\s*settle\(\);/u);
    expect(follow).toContain("else if (to === 'end') page.current?.scrollToEnd");
  });
});

describe('upright under Soirely’s stop notice (sc-199878, ux #228123 and #228124)', () => {
  it('scrolls New as one page with the keys up or down, and never while the check is open', () => {
    expect(page).toContain(
      'const stopOnPage = phone && !phoneLandscape && stop != null && !checking && preview == null;',
    );
    expect(page).toContain('const typingOnPage = sideways || (stopOnPage && keysUp);');
  });

  it('scrolls a follow-up the same way, its To row with it', () => {
    expect(messages).toContain(
      'const stopOnPage = phone && !phoneLandscape && stop != null && followingOpen && !followToFolded;',
    );
    expect(messages).toContain('(stopOnPage && keysUp) ||');
    expect(messages).toContain('to={toOnPage ? lockedTo : null}');
  });

  it('opens either page at the refusal with the keys down, and at the field while typing', () => {
    expect(page).toContain("stopRefused && !refusalLeft ? 'stop' : fieldRefusedAt;");
    expect(page).toContain('scrollTopAt({ top: streamAt + refusalAt, content, height })');
    expect(messages).toContain('stopRefused={stop != null && stopLine != null}');
    expect(follow).toContain('const refusalFirst = sendOnPage && stopRefused && !refusalLeft;');
    expect(follow).toContain("{ kind: 'refused', at: 'stop' }");
    expect(follow).toContain('scrollTopAt({ top: refusalAt, content, height })');
  });
});

describe('New message touch exploration on Android (sc-198814, sc-199322)', () => {
  it('uses only the conversation scroller on an upright phone across keyboard changes', () => {
    expect(page).toContain('const frame = useWindowFrame();');
    expect(page).toContain(
      "const hasPageScroller = !phone || Platform.OS !== 'android' || phoneLandscape || stopOnPage;",
    );
    expect(page).toContain(
      "const androidPageScroller = Platform.OS === 'android' && hasPageScroller;",
    );
    expect(page).toMatch(
      /\{hasPageScroller \? \(\s*<ScrollView\s+ref=\{page\}[\s\S]*?<\/ScrollView>\s*\) : \(\s*compose\s*\)\}/u,
    );
    expect(compose).toMatch(
      /<ScrollView\s+ref=\{stream\}[\s\S]*?<CheckCard[\s\S]*?<\/ScrollView>[\s\S]*?<NewComposer/u,
    );
  });

  it('keeps the landscape wrapper enabled for hover while the inner scroller handles the check', () => {
    expect(outer).toContain('scrollEnabled={onePage || androidPageScroller}');
    expect(outer).toContain('scrollsChildToFocus={!onePage}');
    expect(outer).toContain('disableScrollViewPanResponder={!onePage}');
    expect(compose).toContain('nestedScrollEnabled={androidPageScroller && !onePage}');
  });

  it('settles the landscape composer after the Android scroll view mounts', () => {
    expect(page).toMatch(
      /else if \(!onePage \|\| Platform\.OS !== 'android'\) \{\s*settleNow\(\);\s*\} else if \(pendingSettle\.current == null\) \{\s*pendingSettle\.current = afterMount/u,
    );
  });
});

describe('New message check speech on Android (sc-199320)', () => {
  const read = (name: string) => readFileSync(join('src', 'components', 'messages', name), 'utf8');
  const between = (source: string, from: string, to: string) => {
    const start = source.indexOf(from);
    const end = source.indexOf(to, start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    return source.slice(start, end);
  };
  const thread = read('Thread.tsx');
  const check = between(thread, 'export function CheckCard(', 'const styles =');
  const ways = between(
    read('WaysPast.tsx'),
    'export function WaysPast(',
    'export function useAskOwner(',
  );
  const reach = between(
    read('LetThemKnowBy.tsx'),
    'export function SmsNames(',
    'export function useTextsReach(',
  );

  it('reads the heading and lead together and keeps the lead out of swipe traversal', () => {
    expect(check).toMatch(
      /<Text[^>]*\saccessible\s+accessibilityRole="header"\s+accessibilityLabel=\{android \? `\$\{heading\} \$\{lead\}` : undefined\}\s*>\s*\{heading\}\s*<\/Text>/u,
    );
    expect(check).toMatch(
      /<Text[^>]*importantForAccessibility=\{android \? 'no' : undefined\}\s*>\s*\{lead\}\s*<\/Text>/u,
    );
  });

  // TalkBack 16 joins the lines that are not stops of their own into one, with "null" between them.
  it.each([
    ['the check', check, 15],
    ['the ways past too few credits', ways, 1],
    ['the reach lines', reach, 3],
  ])('makes every line of %s a stop of its own', (_name, source, count) => {
    const lines = [...source.matchAll(/<Text\b[^>]*>/gu)]
      .map(([tag]) => tag)
      .filter((tag) => !/accessible=\{false\}|importantForAccessibility=/u.test(tag));

    expect(lines).toHaveLength(count);
    expect(lines.filter((tag) => !/\saccessible[\s>]/u.test(tag))).toEqual([]);
  });
});

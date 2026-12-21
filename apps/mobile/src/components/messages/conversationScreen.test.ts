import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const pushed = readFileSync(join('src', 'components', 'messages', 'Pushed.tsx'), 'utf8');
const overlay = readFileSync(join('src', 'components', 'FrameOverlay.tsx'), 'utf8');
const frame = readFileSync(join('src', 'components', 'AppFrame.tsx'), 'utf8');
const bar = readFileSync(join('src', 'components', 'messages', 'PhoneBar.tsx'), 'utf8');
const edgeSwipe = readFileSync(join('src', 'components', 'useEdgeSwipeBack.ts'), 'utf8');
const opened = messages.slice(
  messages.indexOf("else if (open != null && open.kind !== 'new') {"),
  messages.indexOf('const whenItGoes ='),
);
const foot = messages.slice(
  messages.indexOf('function FootStream('),
  messages.indexOf('function NewPage('),
);

describe('An opened message on its own screen (sc-125896)', () => {
  it('leaves the frame’s header, list and tab bar as they were under it on a phone, as ux has it on #129742', () => {
    expect(messages).toContain("const ownBar = phone && open?.kind === 'new';");
  });

  it('is laid over the whole frame, as the demo’s EventFrame overlay, and goes with Back', () => {
    expect(messages).toMatch(
      /\{pushedOpen \? \(\s*<OverFrame>\s*\{pushed\}\s*\{toast\}\s*<\/OverFrame>/,
    );
    expect(overlay).toContain('useEffect(() => () => store?.set(null), [store]);');
    expect(frame.indexOf('<FrameOverlayHost store={overlay} />')).toBeGreaterThan(
      frame.indexOf('<TabBar inEvent={inEvent} />'),
    );
    expect(frame.indexOf('<FrameOverlayHost store={overlay} />')).toBeLessThan(
      frame.indexOf('{edgeSwipe != null && ('),
    );
    expect(frame).toContain(
      "importantForAccessibility={overlaid ? 'no-hide-descendants' : 'auto'}",
    );
  });

  it('draws ‹ Messages and the title on one row, its line under them above a rule', () => {
    const phone = opened.slice(opened.indexOf("if (open.kind === 'message' && phone)"));
    expect(phone).toMatch(
      /<PhoneBar\s+title=\{title\}\s+onBack=\{\(\) => latestBack\.current\?\.\(\)\}\s+backLabel=\{backLabel\}\s+headRef=\{headRef\}\s+headFirst/,
    );
    expect(phone).toMatch(/detail=\{[\s\S]*?<Text[^>]*>\s*\{line\}/);
    expect(bar.indexOf('{below}')).toBeLessThan(bar.indexOf('style={[styles.detail,'));
    expect(bar).toContain('{!moveAction && right}');
    expect(bar).toContain('{!under && moveAction && right}');
  });

  it('starts the guest title after Back and keeps actions below a contact line', () => {
    const guest = readFileSync(
      join('src', 'components', 'messages', 'PersonConversation.tsx'),
      'utf8',
    );
    expect(guest).toMatch(
      /startTitle=\{titleWraps\}\s+wrapTitle=\{titleWraps\}[\s\S]*?detailActions=\{[\s\S]*?\{phoneActions\}\s+\{writing\.more\}/u,
    );
    expect(guest).toContain('const titleWraps = guestPhone || (sender && whole);');
    expect(bar).toContain(
      'const under = wrapTitle && nameUnderBar(sides, tokens.spaceXl, action != null)',
    );
    expect(bar).toContain('actionBesideBack(sides, tokens.spaceXl, BAR_INSET, detail != null)');
    expect(bar).toMatch(
      /\{under && \(\s*<Text ref=\{headRef\} size=\{17\} weight="bold" wholeLines=\{1\.3\} accessibilityRole="header">\s*\{title\}\s*<\/Text>\s*\)\}\s*\{detail\}/u,
    );
    expect(bar.indexOf('{detail}')).toBeLessThan(bar.indexOf('style={styles.detailActions}'));
    expect(bar).toContain("justifyContent: 'flex-end'");
    expect(messages).toContain("guestPhone ? '' : backKey");
    expect(guest).toMatch(
      /if \(!guestPhone \|\| focusAtReply\) return undefined;\s*const later = setTimeout\(\(\) => focusOnOpen\(headRef\.current\), SETTLED_MS\)/u,
    );
  });

  it('focuses only the latest WhatsApp tap once its reply is visible (sc-46343)', () => {
    const guest = readFileSync(
      join('src', 'components', 'messages', 'PersonConversation.tsx'),
      'utf8',
    );
    expect(guest).toMatch(
      /<Tap\s+item=\{item\}\s+lineRef=\{focusAtReply && item === latestItem \? tapLineRef : undefined\}/u,
    );
    expect(guest).toMatch(
      /<ConversationScroll\b[^>]*onReplyVisible=\{focusAtReply \? focusTapLine : undefined\}/u,
    );
    expect(guest).toContain(
      'const focusTapLine = useCallback(() => focusOnOpen(tapLineRef.current)',
    );
  });

  it('gives an unmatched sender the one scroll and a Choose the guest that wraps (sc-195818)', () => {
    const guest = readFileSync(
      join('src', 'components', 'messages', 'PersonConversation.tsx'),
      'utf8',
    );
    expect(guest).toMatch(/label=\{t\('eventMessages\.chooseGuest'\)\}\s+grows\s+onPress=/u);
  });

  it('keeps a lone More actions beside the title when there is no contact line', () => {
    const guest = readFileSync(
      join('src', 'components', 'messages', 'PersonConversation.tsx'),
      'utf8',
    );
    expect(guest).toContain('const compactMore = headLine == null && !phoneActions');
    expect(guest).toContain('action={compactMore ? writing.more : undefined}');
    expect(guest).toMatch(/detailActions=\{\s*!compactMore &&/u);
  });

  it('reads the title before the way back, then the line', () => {
    expect(bar.indexOf('{headFirst && head}')).toBeLessThan(bar.indexOf('{back}'));
    expect(bar.indexOf('{back}')).toBeLessThan(bar.indexOf('{!headFirst && head}'));
  });

  it('holds the stream to the foot and opens it at its last message', () => {
    expect(opened).toMatch(
      /<FootStream\s+phone=\{phone\}\s+least=\{phone && !keysUp \? CHECK_FOOT : 0\}[^>]*>\s*\{firstDayAt != null && <DayRule/,
    );
    expect(foot).toContain('styles.stream');
    expect(messages).toMatch(/ {2}stream: \{ flexGrow: 1, justifyContent: 'flex-end'/);
    expect(foot).toContain('const settle = reveal ? revealAfterMount : scrollToEnd;');
    expect(foot).toContain('scrollToEnd({ animated: false })');
  });

  it('is pushed over the list, which stays mounted and silent under it', () => {
    expect(messages).toMatch(
      /const pushed = pushedOpen \? \(\s*<Pushed key=\{openId\} drag=\{swipe\.taking \? swipe\.shift : undefined\}>\s*\{page\}\s*<\/Pushed>/,
    );
    expect(messages).toContain('{page != null && !pushedOpen ? (');
    expect(messages).toContain(
      "importantForAccessibility={pushedOpen ? 'no-hide-descendants' : 'auto'}",
    );
  });

  it('defers the open follow-up check on Android phones, keys up or down', () => {
    expect(opened).toContain('least={phone && !keysUp ? CHECK_FOOT : 0}');
    expect(opened).toMatch(
      /revealCheck=\{followToFolded && \(Platform\.OS === 'android' \|\| Platform\.OS === 'ios'\)\}/,
    );
    expect(foot).toContain('const reveal = revealCheck || revealCountdown;');
    expect(foot).toContain('pendingScroll.current = afterMount(');
  });

  it('scrolls To and the same follow-up composer together only while typing in phone landscape', () => {
    const scroller = messages.slice(
      messages.indexOf('function FollowUpScroll('),
      messages.indexOf('function FootStream('),
    );
    expect(opened).toContain(
      'lockedTo != null && !followToFolded && onItsSideTyping({ phone, ...frame, keysUp });',
    );
    expect(opened).toMatch(/detail=\{\s*followCheck != null \|\| scrollsWithComposer/u);
    expect(opened).toMatch(
      /<FollowUpScroll[\s\S]*?sideways=\{scrollsWithComposer\}[\s\S]*?foot=\{foot\}/u,
    );
    expect(opened).toContain('to={scrollsWithComposer ? lockedTo : null}');
    expect(scroller).toMatch(/\{children\}\s*\{composer\}/u);
    expect(scroller).toContain('scrollsChildToFocus={landscape && !sideways}');
    expect(scroller).toContain('keyboardShouldPersistTaps="handled"');
    expect(scroller).toContain('else page.current?.scrollToEnd({ animated: false });');
    expect(foot).toContain('scrollEnabled={!sideways}');
  });

  it('keeps the conversation and composer in the same scroll view when the phone turns', () => {
    const scroller = messages.slice(
      messages.indexOf('function FollowUpScroll('),
      messages.indexOf('function FootStream('),
    );
    expect(scroller.match(/\breturn\s*\(\s*</gu)).toHaveLength(1);
    expect(scroller).toMatch(/return \(\s*<ScrollView[\s\S]*?\{children\}\s*\{composer\}/u);
  });

  it('lets the Android portrait follow-up body give up height before Send is covered', () => {
    expect(opened).toContain(
      "const footShrinks = phone && (!keysUp || (Platform.OS === 'android' && !phoneLandscape));",
    );
    expect(opened).toContain('shrinks={footShrinks}');
    expect(opened).toContain(
      'footStyle={[phone && styles.phonePad, footShrinks && styles.shrink]}',
    );
  });

  it('wires the measured iPhone follow-up check to the shared settling rules', () => {
    expect(opened).toContain("holdCheckAtTop={Platform.OS === 'ios'}");
    expect(opened).toMatch(/<FollowUpCheckPosition>\s*<CheckCard\s+check=\{draft.step.check\}/);
    expect(foot).toContain('value={holdCheck ? onCheckLayout : undefined}');
    expect(foot).toContain('const to = settleTo({');
    expect(foot).toContain("kind: failed ? 'pressFailed' : 'pressAgain'");
    expect(opened).toContain("going={draft?.step.kind === 'check' ? draft.step.going : undefined}");
  });

  it('starts the tablet’s header with the message’s 44px tile', () => {
    const pane = opened.slice(opened.indexOf("else if (open.kind === 'message')"));
    expect(pane).toMatch(
      /<View style=\{styles\.paneHead\}>\s*<GroupLead eventId=\{event\.id\} side=\{44\} \/>/,
    );
  });

  it('takes the left-edge swipe from the stack while a page is pushed, and the page follows it back', () => {
    expect(messages).toContain(
      'const swipe = useEdgeSwipeBack(goesBack && open != null, () => back?.());',
    );
    expect(pushed).toContain('Animated.add(shift, drag)');
  });

  it('springs a swipe released part way back on the native driver, as the push it joins runs there (QA #131466)', () => {
    expect(pushed).toMatch(/Animated\.timing\(shift, \{[^}]*useNativeDriver: true/);
    expect(edgeSwipe).toMatch(/Animated\.spring\(shift, \{[^}]*useNativeDriver: true/);
    expect(edgeSwipe).not.toContain('useNativeDriver: false');
  });

  it('lays the pushed page on the card ground, as the demo does', () => {
    expect(pushed).toContain('backgroundColor: tokens.colorCard,');
    expect(pushed).not.toContain('colorPage');
  });
});

describe('Guest conversation triage (sc-3976)', () => {
  it('hides both actions after an answer and uses triage when the host marks the conversation', () => {
    const person = readFileSync(
      join('src', 'components', 'messages', 'PersonConversation.tsx'),
      'utf8',
    );
    expect(person).toContain('conversationTriage(conversation, waiting)');
    expect(person).toMatch(
      /\{triage != null && \(\s*<TextAction\b[^>]*onPress=\{\(\) => void mark\(\)\}\s*testID="messages\.conversation\.done"/u,
    );
    expect(person).toContain(
      "await api.markConversationDone(eventId, conversationKey, triage === 'markDone');",
    );
  });
});

describe('Who it reached on a phone (sc-3966, ux #131070)', () => {
  const reached = opened.slice(
    opened.indexOf('const reachedHead = phone ? ('),
    opened.indexOf('<FootStream'),
  );

  it('is laid over the whole frame as an opened message is', () => {
    expect(messages).toMatch(
      /const pushedOpen =\s*phone &&\s*page != null &&\s*\(open\?\.kind === 'message' \|\| open\?\.kind === 'reached' \|\| open\?\.kind === 'person'\)/,
    );
  });

  it('has its own top row, Back then the title and its line, clear of both safe areas', () => {
    expect(reached).toContain('marginTop: insets.top');
    expect(reached).toContain('Math.max(insets.bottom, tokens.spaceLg)');
    expect(reached).toMatch(
      /<View style=\{styles\.reachedTop\}>\s*<Back\s+label=\{backLabel\}\s+onPress=\{\(\) => latestBack\.current\?\.\(\)\}/,
    );
    expect(reached.indexOf('styles.reachedTop')).toBeLessThan(
      reached.indexOf('styles.reachedTitle'),
    );
    expect(reached.indexOf('styles.reachedTitle')).toBeLessThan(reached.indexOf('{reachedLine}'));
  });

  it('shows the sent metadata in the phone’s Who it reached header regardless of who is left', () => {
    expect(opened).toMatch(
      /const reachedLine =\s*phone && open\.kind === 'reached' && shown != null\s*\? reachedHeaderLine\(t, shown, zone, locale\)\s*: line;/,
    );
    expect(reached).toMatch(/<Text size=\{15\}[^>]*>\s*\{reachedLine\}/);
  });
});

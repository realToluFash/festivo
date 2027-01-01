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
const followUpPage = messages.slice(
  messages.indexOf('function FollowUpScroll('),
  messages.indexOf('function FootStream('),
);

describe('An opened message on its own screen (sc-125896)', () => {
  it('leaves the frame’s header, list and tab bar as they were under it on a phone, as ux has it on #129742', () => {
    expect(messages).toContain(
      "const ownBar = phone && (open?.kind === 'new' || givingWay != null);",
    );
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
    const phone = opened.slice(opened.indexOf('const conversationBar ='));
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
      'const under = wrapTitle && nameUnderBar(sides, tokens.spaceXl, BAR_INSET, action != null)',
    );
    expect(bar).toContain('guestTitleSides(sides, action != null, tokens.spaceXl, BAR_INSET)');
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
    expect(guest).toContain('action={compactMore && writing.more ? writing.more : undefined}');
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
      /const pushed = pushedOpen \? \(\s*<Pushed\s+key=\{openId \?\? sentDay\}\s+drag=\{swipe\.taking \? swipe\.shift : undefined\}\s+inPlace=\{givingWay != null\}\s+onDrawn=\{checkGaveWay\}\s*>\s*\{page\}/,
    );
    expect(messages).toContain(
      'const underPushed = pushedOpen ? (givingWay == null ? null : newPage) : page;',
    );
    expect(messages).toContain('{underPushed != null ? (');
    expect(messages).toContain(
      "importantForAccessibility={pushedOpen ? 'no-hide-descendants' : 'auto'}",
    );
  });

  it('defers positioning a portrait follow-up check until its card is measured', () => {
    expect(opened).toContain('least={phone && !keysUp ? CHECK_FOOT : 0}');
    expect(opened).toContain('revealCheck={followToFolded && !checkOnPage}');
    expect(foot).toContain('const reveal = revealCheck || revealCountdown;');
    expect(foot).toContain('pendingScroll.current = afterMount(');
  });

  it('scrolls To with the same follow-up composer while typing in phone landscape', () => {
    expect(opened).toContain(
      'lockedTo != null && !followToFolded && onItsSideTyping({ phone, ...frame, keysUp });',
    );
    expect(opened).toMatch(/detail=\{\s*followCheck != null \|\| scrollsWithComposer/u);
    expect(opened).toMatch(
      /<FollowUpScroll[\s\S]*?sideways=\{composerOnPage\}[\s\S]*?foot=\{foot\}/u,
    );
    expect(opened).toContain('to={scrollsWithComposer || sendOnPage ? lockedTo : null}');
    expect(followUpPage).toMatch(/\{children\}\s*<\/FollowUpCheckLayout.Provider>\s*\{composer\}/u);
    expect(followUpPage).toContain('scrollsChildToFocus={landscape && !onePage && !checking}');
    expect(followUpPage).toContain('keyboardShouldPersistTaps="handled"');
    expect(followUpPage).toContain(
      "else if (to === 'end') page.current?.scrollToEnd({ animated: false });",
    );
  });

  it('lets the page own scrolling from the measured check top in landscape', () => {
    expect(followUpPage.match(/\breturn\s*\(\s*</gu)).toHaveLength(1);
    expect(opened).toContain(
      'sideways={composerOnPage || checkOnPage || sendOnPage || miniOnPage}',
    );
    expect(followUpPage).toContain('onePage ? styles.wholePage : styles.pageHeld,');
    expect(messages).toContain('pageHeld: { flex: 1, flexShrink: 1 }');
    expect(followUpPage).toContain('top: checkAt, content, height');
    expect(followUpPage).toContain("holdAfter(hold.current, { kind: 'drag', kept: true })");
    expect(followUpPage).toMatch(
      /return \(\s*<>\s*<ScrollView[\s\S]*?\{bar\}[\s\S]*?\{children\}[\s\S]*?\{composer\}\s*<\/ScrollView>\s*\{sendBeside && <ComposerBesideSend>/u,
    );
  });

  it('keeps the Android portrait page enabled for TalkBack when the inner stream scrolls the check', () => {
    expect(followUpPage).toContain("scrollEnabled={onePage || Platform.OS === 'android'}");
    expect(followUpPage).toContain('disableScrollViewPanResponder={!onePage}');
  });

  it('keeps the Android landscape check and the portrait composer conversation reachable by touch', () => {
    expect(opened).toContain(
      'sideways={composerOnPage || checkOnPage || sendOnPage || miniOnPage}',
    );
    expect(foot).toContain("scrollEnabled={!sideways || Platform.OS === 'android'}");
    expect(foot).toContain('disableScrollViewPanResponder={sideways}');
    expect(foot).toContain('nestedScrollEnabled={nested && !sideways}');
  });

  it('reveals a failed landscape confirmation and keeps the scroll offset while a press waits', () => {
    expect(opened).toContain(
      "going={followCheck?.step.kind === 'check' ? followCheck.step.going : undefined}",
    );
    expect(followUpPage).toMatch(
      /if \(!checkOnPage \|\| going == null\) return;\s*const failed = going\.notSent != null;\s*hold\.current = holdAfter\(hold\.current, \{ kind: failed \? 'pressFailed' : 'pressAgain' \}\);\s*if \(failed\) settle\(\);/u,
    );
    expect(followUpPage).toMatch(
      /settleTo\(\{\s*heldAtTop: checkOnPage,\s*hold: hold\.current,[\s\S]*?if \(to === 'end' && checkOnPage\)\s*page\.current\?\.scrollTo\(\{ y: Math\.max\(0, footAt - height\)/u,
    );
  });

  it('keeps the landscape check scroll offset when a channel choice changes the draft', () => {
    expect(followUpPage).toMatch(
      /useLayoutEffect\(\(\) => \{\s*if \(!checkOnPage\) settle\(\);\s*\}, \[checkOnPage, conversationId, miniOnPage, settle, written\]\);/u,
    );
  });

  it('lets the bounded phone foot give up room to the stream with the keyboard down', () => {
    expect(opened).toContain('const footShrinks = phone && !keysUp && !sendOnPage && !miniOnPage;');
    expect(opened).toContain('shrinks={footShrinks}');
    expect(opened).toContain(
      'footStyle={[phone && styles.phonePad, footShrinks && styles.shrink]}',
    );
  });

  it('leaves the follow-up box its shadow: room under it on a phone, the pane’s own on a tablet (sc-203546)', () => {
    expect(opened).toMatch(
      /phone && !keysUp && foot != null[^]*?\? insets\.bottom \+ tokens\.spaceXs/u,
    );
    expect(opened).toContain('footRoom={footRoom}');
    expect(opened).toContain('paneSide={phone ? null : paneSide}');
    expect(followUpPage).toContain(
      'footRoom > 0 && { paddingTop: tokens.spaceXs, paddingBottom: footRoom }',
    );
    expect(followUpPage).toContain(
      'paneSide != null && { marginHorizontal: -paneSide, marginBottom: -PANE_FOOT }',
    );
    expect(followUpPage).toContain(
      'paneSide != null && { paddingHorizontal: paneSide, paddingBottom: PANE_FOOT }',
    );
  });

  it('keeps the sent audience under the fixed bar and brings Write a follow-up into view in landscape', () => {
    expect(opened).toMatch(
      /const miniOnPage =\s*phoneLandscape && !keysUp && !followingOpen && \(footing === 'on' \|\| footing === 'off'\);/u,
    );
    expect(opened).toMatch(
      /<FollowUpScroll\s+conversationId=\{openId\}[\s\S]*?miniOnPage=\{miniOnPage\}/u,
    );
    expect(opened).toContain('{!barScrolls && conversationBar}');
    expect(opened).toMatch(
      /detail=\{\s*followCheck != null \|\| scrollsWithComposer \|\| sendOnPage\s*\? null/u,
    );
    expect(opened).toMatch(
      /const foot =\s*composerFoot != null && footing !== 'readOnly' && stop != null[\s\S]*?<MessagesStopNotice[\s\S]*?\{composerFoot\}/u,
    );
    expect(followUpPage).toContain('const onePage = composerOnPage || checkOnPage || miniOnPage;');
    expect(followUpPage).toMatch(
      /hold\.current = holdAfter\(hold\.current, \{ kind: 'holdChanged' \}\);[\s\S]*?\}, \[checkOnPage, conversationId, miniOnPage, onePage, sideways, sendOnPage\]\);/u,
    );
  });

  it('leaves the conversation foot out while a Resend check is open', () => {
    expect(opened).toMatch(
      /const footing =\s*open\.kind !== 'message' \|\| editingOpen \|\| resending != null\s*\? 'none'/u,
    );
    expect(opened).toMatch(/const composerFoot =\s*footing === 'none' \? null/u);
  });

  it('wires the measured portrait follow-up check to the shared settling rules on both platforms', () => {
    expect(opened).toMatch(/<FollowUpCheckPosition>\s*<CheckCard\s+check=\{draft.step.check\}/);
    expect(foot).toContain('const holdCheck = revealCheck;');
    expect(foot).toContain('value={holdCheck ? onCheckLayout : outerCheck}');
    expect(foot).toContain('heldAtTop: holdCheck');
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
      /const pushedOpen =\s*phone &&\s*page != null &&\s*\(open\?\.kind === 'message' \|\|\s*open\?\.kind === 'reached' \|\|\s*open\?\.kind === 'person' \|\|\s*beforeOpen\)/,
    );
  });

  it('has its own top row, Back then the title and its line, clear of both safe areas', () => {
    expect(reached).toContain('marginTop: insets.top');
    expect(reached).toContain('Math.max(insets.bottom, tokens.spaceLg)');
    expect(reached).toMatch(
      /<View style=\{styles\.reachedTop\}>\s*<Back\s+label=\{backLabel\}\s+onPress=\{\(\) => latestBack\.current\?\.\(\)\}/,
    );
    expect(reached).toMatch(
      /<View style=\{styles\.reachedPhone\}>\s*<View style=\{styles\.reachedTop\}>/,
    );
    expect(messages).toContain('reachedPhone: { gap: tokens.spaceXl },');
    expect(reached).toMatch(/style=\{styles\.reachedName\}\s*>\s*\{title\}/);
    expect(messages).toContain('reachedName: { letterSpacing: -0.5, lineHeight: 26 * 1.15 },');
    expect(reached.indexOf('styles.reachedTop')).toBeLessThan(
      reached.indexOf('styles.reachedTitle'),
    );
    expect(reached.indexOf('styles.reachedTitle')).toBeLessThan(reached.indexOf('{reachedLine}'));
  });

  it('insets the whole page by a camera or navigation bar at either side, outside its own padding (sc-224949)', () => {
    expect(reached).toMatch(
      /open\.kind === 'reached' \? \(\s*<View\s+style=\{\[\s*styles\.fill,\s*phone && \{ marginTop: insets\.top \},\s*phone && sideInsets\('phone', insets\),\s*\]\}\s*>\s*\{shown == null \?/,
    );
    expect(reached).toContain('gutter={phone ? tokens.spaceXxl : 0}');
  });

  it('leaves the room under Resend to the tablet’s pane, as the demo does', () => {
    expect(
      messages.match(/bottom=\{phone \? Math\.max\(insets\.bottom, tokens\.spaceLg\) : 0\}/g),
    ).toHaveLength(2);
  });

  it('shows the sent metadata in every layout’s Who it reached header regardless of who is left', () => {
    expect(opened).toMatch(
      /const reachedLine =\s*open\.kind === 'reached' && shown != null\s*\? reachedHeaderLine\(t, shown, zone, locale\)\s*: line;/,
    );
    expect(reached.match(/<Text size=\{15\}[^>]*>\s*\{reachedLine\}/g)).toHaveLength(2);
  });
});

describe('Before you come’s Who it reached, as its demo (sc-224596)', () => {
  const sent = messages.slice(
    messages.indexOf("else if (open?.kind === 'sent') {"),
    messages.indexOf("} else if (open?.kind === 'new' && newPage != null)"),
  );

  it('is laid over the whole frame on a phone, and Reminders to answer is not', () => {
    expect(messages).toContain(
      "const beforeOpen = open?.kind === 'sent' && open.row.name === 'beforeYouCome';",
    );
    expect(messages).not.toMatch(/const pushedOpen =[^;]*'sent'/);
  });

  it('covers the receipt and its resend check alike, clear of the safe areas', () => {
    expect(sent).toMatch(
      /if \(beforeOpen && phone\)\s*page = \(\s*<View style=\{\[styles\.fill, \{ marginTop: insets\.top \}, sideInsets\('phone', insets\)\]\}>\s*\{page\}/,
    );
    expect(sent).toContain('paddingBottom: phone ? Math.max(insets.bottom, tokens.spaceLg) : 0,');
  });

  it('puts Back first on a phone only, then the heading', () => {
    expect(sent).toMatch(
      /\{phone && \(\s*<View style=\{styles\.reachedTop\}>\s*<Back\s[\s\S]*?<View style=\{styles\.beforeHead\}>\{sentHeader\}<\/View>/,
    );
  });

  it('keeps one spaceMd between the heading and who it went to', () => {
    const body = readFileSync(join('src', 'components', 'messages', 'AutomaticSent.tsx'), 'utf8');

    expect(messages).toContain(
      'beforeHead: { gap: tokens.spaceMd, paddingBottom: tokens.spaceMd },',
    );
    expect(body).toContain('beforeBody: { gap: tokens.spaceMd },');
    expect(body).toContain("name === 'beforeYouCome' ? styles.beforeBody : styles.body");
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const pushed = readFileSync(join('src', 'components', 'messages', 'Pushed.tsx'), 'utf8');
const bar = readFileSync(join('src', 'components', 'messages', 'PhoneBar.tsx'), 'utf8');
const opened = messages.slice(
  messages.indexOf("else if (open != null && open.kind !== 'new') {"),
  messages.indexOf('const whenItGoes ='),
);
const foot = messages.slice(
  messages.indexOf('function FootStream('),
  messages.indexOf('function NewPage('),
);

describe('An opened message on its own screen (sc-125896)', () => {
  it('takes the frame’s large title, bell and tab bar away on a phone', () => {
    expect(messages).toContain(
      "const ownBar = phone && (open?.kind === 'new' || open?.kind === 'message');",
    );
  });

  it('draws ‹ Messages and the title on one row, its line under them above a rule', () => {
    const phone = opened.slice(opened.indexOf("if (open.kind === 'message' && phone)"));
    expect(phone).toMatch(
      /<PhoneBar\s+title=\{title\}\s+onBack=\{\(\) => latestBack\.current\?\.\(\)\}\s+backLabel=\{t\('eventNav\.messages'\)\}\s+headRef=\{headRef\}\s+headFirst/,
    );
    expect(phone).toMatch(/<View style=\{styles\.phoneHead\}>\s*<Text[^>]*>\s*\{line\}/);
    expect(phone.indexOf('<PhoneBar')).toBeLessThan(phone.indexOf('styles.phoneHead'));
  });

  it('reads the title before the way back, then the line', () => {
    expect(bar.indexOf('{headFirst && head}')).toBeLessThan(bar.indexOf('{back}'));
    expect(bar.indexOf('{back}')).toBeLessThan(bar.indexOf('{!headFirst && head}'));
  });

  it('holds the stream to the foot and opens it at its last message', () => {
    expect(opened).toMatch(/<FootStream phone=\{phone\}>\s*\{shown != null && <DayRule/);
    expect(foot).toContain('styles.stream');
    expect(messages).toMatch(/ {2}stream: \{ flexGrow: 1, justifyContent: 'flex-end'/);
    expect(foot).toContain('onLayout={toEnd}');
    expect(foot).toContain('onContentSizeChange={toEnd}');
    expect(foot).toContain('scrollToEnd({ animated: false })');
  });

  it('is pushed over the list, which stays mounted and silent under it', () => {
    expect(messages).toMatch(
      /\{conversationOpen && \(\s*<Pushed key=\{openId\} drag=\{swipe\.taking \? swipe\.shift : undefined\}>\s*\{page\}\s*<\/Pushed>/,
    );
    expect(messages).toContain('{page != null && !conversationOpen ? (');
    expect(messages).toContain(
      "importantForAccessibility={conversationOpen ? 'no-hide-descendants' : 'auto'}",
    );
  });

  it('starts the tablet’s header with the message’s 44px tile', () => {
    const pane = opened.slice(opened.indexOf("else if (open.kind === 'message')"));
    expect(pane).toMatch(
      /<View style=\{styles\.paneHead\}>\s*<GroupLead eventId=\{event\.id\} side=\{44\} \/>/,
    );
  });

  it('takes the left-edge swipe from the stack while a page is pushed, and the page follows it back', () => {
    expect(messages).toContain(
      'const swipe = useEdgeSwipeBack(pushes && open != null, () => back?.());',
    );
    expect(pushed).toContain('Animated.add(shift, drag)');
  });

  it('lays the pushed page on the card ground, as the demo does', () => {
    expect(pushed).toContain('backgroundColor: tokens.colorCard,');
    expect(pushed).not.toContain('colorPage');
  });
});

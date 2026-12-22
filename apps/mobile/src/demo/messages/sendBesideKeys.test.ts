import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sideInsets } from '../../components/bodyEdges.ts';
import { refusalToSettleAt } from './MessagesModel.ts';

const read = (name: string) => readFileSync(join('src', 'demo', 'messages', name), 'utf8');
const screen = read('MessagesScreen.tsx');
const phone = screen.slice(
  screen.indexOf('function PhoneConversation('),
  screen.indexOf('function PaneConversation('),
);
const composers = read('Composers.tsx');
const conversation = read('Conversation.tsx');

describe('a phone on its side with the keys up keeps the focused field and a whole Send (sc-199878, dev2 #200590)', () => {
  it('scrolls the bar away with the page, so all the room above the keys is the composer’s', () => {
    expect(phone).toContain('const barScrolls = whole || sideways;');
    expect(phone).toContain('{!barScrolls && bar}');
    expect(phone).toContain('{barScrolls && bar}');
  });

  it('stands Send outside the page, so no scroll or focus can cut it', () => {
    expect(phone).toContain('const sendBeside = sideways && parts.send != null;');
    expect(phone).toMatch(
      /<\/ScrollView>\s+\{sendBeside && <View style=\{styles\.sendBeside\}>\{parts\.send\}<\/View>\}\s+<\/KeysClear>/u,
    );
    expect(screen).toContain('pageBesideSend: { marginRight: tokens.sizeHit + 14 }');
  });

  it('moves the page and Send in together past a navigation bar or the Dynamic Island on either side', () => {
    expect(phone).toMatch(
      /<KeysClear\s+style=\{\[\s+styles\.fill,\s+\{ paddingTop: insets\.top \},\s+narrow == null \? sideInsets\('phone', insets\) : /u,
    );
    expect(sideInsets('phone', { left: 59, right: 48 })).toEqual({
      paddingLeft: 59,
      paddingRight: 48,
    });
  });

  it('keeps the keys up as a drag over the messages scrolls the page', () => {
    expect(phone).toMatch(
      /scrollEnabled=\{!onePage\}[\s\S]{0,200}disableScrollViewPanResponder=\{onePage\}/u,
    );
  });

  it('draws one Send at a time', () => {
    expect(composers).toMatch(/\{sendBeside == null && \(\s+<SendButton ref=\{sendRef\}/u);
  });

  it('opens a focused Message at its own foot, not at Insert and Preview under it', () => {
    expect(phone).toMatch(
      /else if \(under != null && refusedAt == null\)\s+page\.current\?\.scrollTo\(\{\s+y: Math\.max\(0, content - tokens\.spaceMd - under - height\),/u,
    );
  });

  it('brings the Subject whole as it takes focus with the keys up, after a drag or a refusal under the Message', () => {
    expect(composers).toMatch(
      /onFocus=\{\(\) => \{\s+focus\.onFocus\(\);\s+sendBeside\?\.onSubjectFocus\(\);\s+\}\}\s+ref=\{subjectRef\}/u,
    );
    expect(phone).toMatch(
      /const onSubjectFocus = useCallback\(\(\) => \{\s+pageView\.current\.kept = false;\s+pageView\.current\.refusedAt = null;\s+settlePage\(\);/u,
    );
    expect(phone).toContain('sendBeside ? { onUnder, onSubjectFocus } : null');
  });

  it('brings the Subject whole as the keys come up for it, after a Send refused under the Message put them down', () => {
    const typing = { opening: true, subjectFocused: true };
    expect(refusalToSettleAt({ ...typing, refused: 'end' })).toBeNull();
    expect(refusalToSettleAt({ ...typing, refused: 'head' })).toBe('head');
    expect(refusalToSettleAt({ ...typing, subjectFocused: false, refused: 'end' })).toBe('end');
    expect(phone).toMatch(
      /const opening = onePage && !pageView\.current\.on;\s+pageView\.current\.on = onePage;\s+pageView\.current\.refusedAt = refusalToSettleAt\(\{\s+refused: pageView\.current\.refusedNow,\s+opening,\s+subjectFocused: subjectRef\.current\?\.isFocused\(\) === true,/u,
    );
  });

  it('settles at the line under the Message when Send is refused with the keys up, even from the Subject', () => {
    expect(refusalToSettleAt({ refused: 'end', opening: false, subjectFocused: true })).toBe('end');
  });

  it('hands Send over for New and for a follow-up to a sent message, a sent change and the invitation', () => {
    expect(conversation.match(/\bsend: own\.send,/gu)).toHaveLength(1);
    expect(conversation.match(/\bsend: own\?\.send,/gu)).toHaveLength(3);
  });

  it('finds To under the bar once the bar scrolls with the page', () => {
    expect(phone).toContain('y: pageView.current.streamAt + pageView.current.head,');
  });
});

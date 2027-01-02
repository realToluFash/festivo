import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { sideInsets } from '../../components/bodyEdges.ts';
import {
  reduce,
  refusalToSettleAt,
  refusedForTo,
  startOf,
  subjectTopAt,
  type Messages,
} from './MessagesModel.ts';
import { chosenAudience } from './ToAudience.ts';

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
    expect(phone).toContain('const barScrolls = whole || sideways || checkAtLargeText;');
    expect(phone).toContain('{!barScrolls && bar}');
    expect(phone).toContain('{barScrolls && bar}');
  });

  it('stands Send outside the page, so no scroll or focus can cut it', () => {
    expect(phone).toContain('const sendBeside = sideways && parts.send != null;');
    expect(phone).toMatch(
      /<\/ScrollView>\s+\{sendBeside && <ComposerBesideSend>\{parts\.send\}<\/ComposerBesideSend>\}\s+<\/KeysClear>/u,
    );
    expect(phone).toContain('sendBeside && pageBesideSend');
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
    expect(composers).toMatch(
      /\{sendBeside\?\.beside !== true && \(\s+<SendButton ref=\{sendRef\}/u,
    );
  });

  it('opens a focused Message at its own foot, not at Insert and Preview under it', () => {
    expect(phone).toMatch(
      /else if \(typing && under != null && refusedAt == null\)\s+page\.current\?\.scrollTo\(\{\s+y: messageFootScrollTop\(content, height, tokens\.spaceMd \+ under\),/u,
    );
  });

  it('brings the Subject whole as it takes focus with the keys up, after a drag or a refusal under the Message', () => {
    expect(composers).toMatch(
      /onFocus=\{\(\) => \{\s+focus\.onFocus\(\);\s+sendBeside\?\.onSubjectFocus\(\);\s+\}\}\s+ref=\{subjectRef\}/u,
    );
    expect(phone).toMatch(
      /const onSubjectFocus = useCallback\(\(\) => \{\s+pageView\.current\.atTo = false;\s+pageView\.current\.kept = false;\s+pageView\.current\.refusedAt = null;\s+settlePage\(\);/u,
    );
    expect(phone).toMatch(
      /sendBeside \|\| sendOnPage \|\| stopOnPage\s+\? \{ beside: sendBeside, onUnder, onSubjectFocus \}\s+: null/u,
    );
  });

  it('opens a tapped Subject at the composer’s top, under a stop notice in the same foot (dev2 #200905)', () => {
    expect(subjectTopAt({ footAt: 300, composerFoot: 700, composer: 220 })).toBe(480);
    expect(subjectTopAt({ footAt: 300, composerFoot: 700, composer: null })).toBe(300);
    expect(phone).toContain(
      'top: subjectTopAt({ footAt, composerFoot: content - tokens.spaceMd, composer }),',
    );
    expect(phone).toContain('pageView.current.composer = composer;');
    expect(composers).toContain(
      'sendBeside?.onUnder(laid.current.height - laid.current.toolsAt, laid.current.height),',
    );
  });

  it('opens at the field the keys come up for, after a refused Send put them down', () => {
    expect(refusalToSettleAt({ refused: 'end', opening: true })).toBeNull();
    expect(refusalToSettleAt({ refused: 'head', opening: true })).toBeNull();
    expect(phone).toMatch(
      /const opening =\s+onePage && \(!pageView\.current\.on \|\| \(composerOnPage && !pageView\.current\.typing\)\);\s+pageView\.current\.on = onePage;\s+pageView\.current\.typing = composerOnPage;\s+if \(composerOnPage\) pageView\.current\.atTo = false;\s+pageView\.current\.refusedAt = refusalToSettleAt\(\{\s+refused: pageView\.current\.refusedNow,\s+opening,\s+\}\);/u,
    );
  });

  it('settles at the refusal’s line when Send is refused with the keys up', () => {
    expect(refusalToSettleAt({ refused: 'end', opening: false })).toBe('end');
    expect(refusalToSettleAt({ refused: 'head', opening: false })).toBe('head');
  });

  it('hands Send over for New and for a follow-up to a sent message, a sent change and the invitation', () => {
    expect(conversation.match(/\bsend: own\.send,/gu)).toHaveLength(1);
    expect(conversation.match(/\bsend: own\?\.send,/gu)).toHaveLength(3);
  });

  it('finds To under the bar once the bar scrolls with the page', () => {
    expect(phone).toContain('y: pageView.current.streamAt + pageView.current.head,');
  });
});

describe('a phone on its side with the keys down keeps Send in reach (sc-199878, dev2 #200936)', () => {
  it('scrolls To, the channels and the composer as one page under the bar, while a composer is open', () => {
    expect(phone).toMatch(
      /const sendOnPage =\s+!keysUp && parts\.send != null && phoneOnItsSide\(\{ phone: true, width, height \}\);/u,
    );
    expect(phone).toContain(
      'composerOnPage || whole || checkOnPage || sendOnPage || stopOnPage || miniOnPage;',
    );
    expect(phone).toMatch(/const headFixed =\s+!sendOnPage &&\s+!stopOnPage &&\s+headFixedOf\(/u);
  });

  it('opens at the composer’s last row, where Send is, unless the Subject was refused', () => {
    expect(phone).toMatch(/\? typing && subjectRef\.current\?\.isFocused\(\) === true/u);
    expect(phone).toContain('else if (typing && under != null && refusedAt == null)');
  });

  it('brings To into sight when nobody matches, and stays there as Send puts the keys down', () => {
    expect(phone).toMatch(/pageView\.current\.kept = true;\s+pageView\.current\.atTo = true;/u);
    expect(phone).toMatch(/if \(atTo && !typing\)\s+page\.current\?\.scrollTo\(/u);
    expect(phone).toContain('if (composerOnPage) pageView.current.atTo = false;');
    expect(phone).toMatch(/if \(!sideways && !sendOnPage\) return;\s+toHeadRef\.current = /u);
  });

  it('knows To is refused until a To that somebody matches is chosen (lead’s #8043 review)', () => {
    const refused = (m: Messages) => m.draft != null && refusedForTo(m.draft);
    const nobody = startOf('nobody', false);
    expect(refused(nobody)).toBe(true);
    expect(refused(reduce(nobody, { type: 'chooseTo', to: 'all' }))).toBe(false);

    const none = reduce(
      reduce(startOf('write', false), { type: 'audience', audience: chosenAudience([]) }),
      { type: 'send' },
    );
    expect(refused(none)).toBe(true);
    expect(refused(reduce(none, { type: 'chooseTo', to: 'all' }))).toBe(false);
  });

  it('forgets the place at To once To is no longer refused, the page closes or the Subject is tapped', () => {
    expect(phone).toContain('const toRefused = draft != null && refusedForTo(draft);');
    expect(phone).toMatch(
      /if \(!toRefused \|\| !onePage\) pageView\.current\.atTo = false;\s+\}, \[toRefused, onePage\]\);/u,
    );
    expect(phone).toMatch(
      /const onSubjectFocus = useCallback\(\(\) => \{\s+pageView\.current\.atTo = false;/u,
    );
  });
});

describe('a sent message on a phone on its side keeps Write a follow-up in reach (sc-199878, qa3 #201152)', () => {
  it('scrolls the message, the stop notice and Write a follow-up as one page under the bar', () => {
    expect(phone).toMatch(
      /const miniOnPage =\s+!keysUp && parts\.mini === true && phoneOnItsSide\(\{ phone: true, width, height \}\);/u,
    );
    expect(phone).toMatch(/const barScrolls = whole \|\| sideways \|\| checkAtLargeText;/u);
    expect(phone).toContain('const checkAtLargeText = checking && fontScale >= HEAD_SCROLLS_FROM;');
  });

  it('settles again as Write a follow-up opens the composer, wherever the page was dragged', () => {
    expect(phone).toContain('[onePage, composerOnPage, miniOnPage, refusals, settlePage]');
  });

  it('does so for a New message just sent, opened as its own conversation', () => {
    const own = conversation.slice(
      conversation.indexOf('function ownParts('),
      conversation.indexOf('function draftParts('),
    );
    const draft = conversation.slice(
      conversation.indexOf('function draftParts('),
      conversation.indexOf('function manyMark('),
    );

    expect(own.match(/^ {4}mini: !talk\.m\.resending,$/gmu)).toHaveLength(1);
    expect(draft.match(/^ {4}mini: own\.mini,$/gmu)).toHaveLength(1);
  });

  it('has the stop notice over Write a follow-up, on every kind of sent message', () => {
    expect(conversation.match(/stopFoot\(\s+m,\s+<MiniComposer/gu)).toHaveLength(2);
    expect(conversation.match(/^ {6}mini,$/gmu)).toHaveLength(3);
    expect(startOf('messagesStoppedSent', false)).toMatchObject({
      open: { kind: 'many', key: 'parking' },
      soirelyStop: { seen: true },
    });
  });
});

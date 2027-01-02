import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FOLLOW_AUDIENCE_STATES, LONG_GROUP } from './FollowAudience.ts';
import {
  type Messages,
  followChip,
  followsUp,
  headFixedOf,
  reduce,
  resultOf,
  startOf,
} from './MessagesModel.ts';

const audience = readFileSync(
  join('src', 'components', 'messages', 'ComposerAudience.tsx'),
  'utf8',
);
const toChipDrawn = audience.slice(
  audience.indexOf('const label = `${toWord}, ${text}`;') +
    'const label = `${toWord}, ${text}`;'.length,
  audience.indexOf('const styles = StyleSheet.create('),
);
const miniToDrawn = audience.slice(
  audience.indexOf('return (', audience.indexOf('export function MiniTo(')),
  audience.indexOf('export function ToChip('),
);
const composers = readFileSync(join('src', 'demo', 'messages', 'Composers.tsx'), 'utf8');
const miniDrawn = composers.slice(
  composers.indexOf('return (', composers.indexOf('export function MiniComposer(')),
);
const lockedHead = composers.slice(
  composers.indexOf('if (locked)', composers.indexOf('export function ToHead(')),
  composers.indexOf(
    'return (\n    <View style={styles.head}>',
    composers.indexOf('export function ToHead('),
  ),
);
const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');
const followFoot = conversation.slice(
  conversation.indexOf('foot: talk.m.resending\n      ? null'),
  conversation.indexOf('placeholder={followUp}'),
);

function changed(m: Messages): Messages {
  return reduce(reduce(m, { type: 'send' }), { type: 'changeIt' });
}

describe('a follow-up to conditions or a group shows To once (sc-188197)', () => {
  it('names the original audience and its count in the chip, never To', () => {
    const who = startOf('followUpWho', false).draft;
    const group = startOf('followUpGroup', false).draft;
    if (who == null || group == null) throw new Error('no follow-up');

    expect(followChip(who)).toBe(
      `Guests who… Has an email address\u00a0·\u00a0${resultOf(who).count}`,
    );
    expect(followChip(group)).toBe(
      `Guests who… Is in group: ${LONG_GROUP}\u00a0·\u00a0${resultOf(group).count}`,
    );
    expect(resultOf(group).count).toBeGreaterThan(0);
  });

  it('keeps the dot and count of three wrapping conditions on one line (sc-199213)', () => {
    const long = startOf('followUpLong', false).draft;
    if (long == null) throw new Error('no follow-up');
    const count = resultOf(long).count;

    expect(count).toBeGreaterThan(0);
    expect(followChip(long)).toBe(
      `Guests who… Is coming · Has an email address · Has a mobile number\u00a0·\u00a0${count}`,
    );
    expect(LONG_GROUP).toHaveLength(60);
  });

  it('keeps Choose guests and its count together (sc-199213)', () => {
    const chosen = startOf('followUpChosen', false).draft;
    if (chosen == null) throw new Error('no follow-up');

    expect(followChip(chosen)).toBe('Choose guests\u00a0·\u00a03');
  });

  it.each(FOLLOW_AUDIENCE_STATES)('%s: Change it brings back the same chip and words', (state) => {
    const before = startOf(state, false);
    const after = changed(before);
    if (before.draft == null || after.draft == null) throw new Error('no follow-up');

    expect(after.draft.step).toBe('write');
    expect(after.draft.body).toBe(before.draft.body);
    expect(followChip(after.draft)).toBe(followChip(before.draft));
  });

  it('keeps the audience when Write a follow-up opens under a sent one', () => {
    const sent = startOf('followUpWho', false);
    const earlier = sent.thread?.earlier[0];
    if (earlier == null) throw new Error('no sent message');
    const m: Messages = {
      ...sent,
      thread: sent.thread == null ? null : { ...sent.thread, earlier: [] },
      draft: earlier,
    };
    const next = reduce(m, { type: 'followUp', base: null });

    expect(next.draft?.audience).toEqual(earlier.audience);
    expect(next.draft == null ? '' : followChip(next.draft)).toBe(followChip(earlier));
  });

  it('draws To once in the follow-up row: beside the chip, never inside it', () => {
    expect(followFoot).toContain('<MiniComposer\n            to={followChipLeft(draft)}');
    expect(miniDrawn.match(/<MiniTo toWord=\{toWord\}>/g)).toHaveLength(1);
    expect(miniDrawn).not.toContain('W.to');
    expect(miniToDrawn.match(/toWord/g)).toHaveLength(1);
    expect(toChipDrawn).toContain('accessibilityLabel={label}');
    expect(toChipDrawn).not.toContain('toWord');
    expect(toChipDrawn).not.toContain('W.to');
  });

  it.each(FOLLOW_AUDIENCE_STATES)('%s: goes by email, before Send and after Change it', (state) => {
    const before = startOf(state, false);
    const after = changed(before);

    for (const m of [before, after])
      expect(m.draft?.channels).toEqual({ email: true, sms: false, wa: false });
  });

  it('a follow-up written under a message sent by SMS still goes by email', () => {
    const sent = startOf('followUpWho', false);
    const earlier = sent.thread?.earlier[0];
    if (earlier == null) throw new Error('no sent message');
    const m: Messages = {
      ...sent,
      thread: sent.thread == null ? null : { ...sent.thread, earlier: [] },
      draft: { ...earlier, channels: { email: true, sms: true, wa: true } },
    };

    expect(reduce(m, { type: 'followUp', base: null }).draft?.channels).toEqual({
      email: true,
      sms: false,
      wa: false,
    });
  });

  it('draws the locked head as To and its chip alone, with no Let them know by', () => {
    expect(lockedHead).toContain('<ToChip ref={toRef} text={followChip(draft)} toWord={W.to} />');
    expect(lockedHead).not.toContain('letThemKnowBy');
    expect(lockedHead).not.toContain('ChannelReach');
    expect(lockedHead).not.toContain('onPress');
  });

  it.each(FOLLOW_AUDIENCE_STATES)('%s: a follow-up, so its To row is pinned', (state) => {
    const thread = startOf(state, false).thread;
    if (thread == null) throw new Error('no thread');

    expect(followsUp(thread)).toBe(true);
    expect(followsUp({ ...thread, base: null, earlier: [] })).toBe(false);
  });

  it.each([
    { keysUp: false, sideways: false, fixed: true },
    { keysUp: true, sideways: false, fixed: true },
    { keysUp: true, sideways: true, fixed: false },
  ])(
    'a follow-up head with keys up $keysUp, on its side $sideways: fixed $fixed',
    ({ keysUp, sideways, fixed }) => {
      expect(headFixedOf({ head: true, headPinned: true, keysUp, sideways })).toBe(fixed);
    },
  );

  it.each([
    { keysUp: false, sideways: false, fixed: true },
    { keysUp: true, sideways: false, fixed: false },
    { keysUp: true, sideways: true, fixed: false },
  ])(
    'a new message head with keys up $keysUp, on its side $sideways: fixed $fixed',
    ({ keysUp, sideways, fixed }) => {
      expect(headFixedOf({ head: true, headPinned: false, keysUp, sideways })).toBe(fixed);
    },
  );

  it('fixes no head when there is none', () => {
    expect(headFixedOf({ head: false, headPinned: true, keysUp: false, sideways: false })).toBe(
      false,
    );
  });
});

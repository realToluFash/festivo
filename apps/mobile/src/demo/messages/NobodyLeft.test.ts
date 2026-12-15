import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { startOf } from './MessagesModel.ts';
import { reachViewOf } from './Reach.ts';
import { W } from './MessagesWords.ts';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

describe('an invitation whose every guest has since gone (sc-174692)', () => {
  it('reads No recipients remain on the guest list in Who it reached, with no filter, rows or Resend', () => {
    const view = reachViewOf(startOf('invitedGoneReached', false), 'invite');

    expect(view).toMatchObject({
      title: 'No recipients remain on the guest list',
      gone: true,
      filter: false,
      groups: [],
      parts: [],
      resend: 0,
    });
  });

  it('counts as before while anyone is left', () => {
    const view = reachViewOf(startOf('invitedReached', false), 'invite');

    expect(view.gone).toBe(false);
    expect(view.title).toBe('Reached 140 of 142');
  });

  it('puts the line in the receipt and on the All messages row, and drops the now Invited line', () => {
    expect(read('Stream.tsx')).toMatch(/gone \? W\.noRecipientsLeft :/u);
    expect(read('MessagesList.tsx')).toMatch(/m\.inviteGone === true \? W\.noRecipientsLeft/u);
    expect(read('Conversation.tsx')).toMatch(
      /m\.inviteGone !== true && \(\s*<SystemLine text=\{say\.nowInvited/u,
    );
    expect(W.noRecipientsLeft).not.toMatch(/\d/u);
  });
});

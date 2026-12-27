import { readFileSync } from 'node:fs';
import { hasMessageWords, keepWaitingNew, latestWaitingNew } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('./EventMessages.tsx', import.meta.url), 'utf8');

const band = {
  id: 'band',
  draft: { subject: 'Band call at five', message: 'In the garden.' },
  cancelledAt: '2030-11-10T09:36:00+01:00',
};
const reply = {
  id: 'reply',
  draft: { subject: 'Reply by Friday', message: 'Can you come?' },
  cancelledAt: '2030-11-10T09:38:00+01:00',
};

describe('New messages cancelled elsewhere (sc-173263)', () => {
  it.each(['a follow-up', 'another New'])(
    'queues the row and announces without touching %s',
    () => {
      const away = page.slice(
        page.indexOf("if (active?.kind !== 'message' || active.id !== id)"),
        page.indexOf('setDraft(returned);', page.indexOf('const returned = { ...NEW_DRAFT')),
      );
      expect(away).toContain('draft: returned, cancelledAt: snapshot.sentAt');
      expect(away).toContain("readOut(t('eventMessages.cancelledSaid'));");
      expect(away).not.toMatch(/setDraft\(|setOpen\(|tell\(|focusField\(/);
    },
  );

  it('untags a row when opened, keeps the displaced New, and opens Message with the phone banner', () => {
    const open = page.slice(
      page.indexOf('const openWaitingNew = ('),
      page.indexOf('const leavesReminder'),
    );
    expect(open).toContain('leaveWriting();');
    expect(open).toContain('was.filter((one) => one.id !== row.id)');
    expect(open).toContain('setDraft({ ...row.draft, rowId: row.id });');
    expect(open).toContain(
      "if (row.draft.cancelled && phone) tell(t('eventMessages.cancelledBack'))",
    );
    expect(open).toContain('setTimeout(focusDraftBody, SETTLED_MS);');
    expect(open).toContain('focusBody.current = true');

    const otherNew = { id: 'other', draft: { subject: 'Set aside', message: '' } };
    const opened = keepWaitingNew([band], otherNew).filter((one) => one.id !== band.id);
    expect(latestWaitingNew(opened)).toEqual(otherNew);
    expect(latestWaitingNew([band])).toBeUndefined();
  });

  it('clears the cancelled notice on a Message edit so reopening the draft cannot show it again', () => {
    const write = page.slice(page.indexOf('const write = ('), page.indexOf('const refuseSend'));
    expect(write).toContain('cancelled: was.cancelled === true && next.message == null');
  });

  it('keeps every New separate in sent order and removes only the selected draft', () => {
    const rows = keepWaitingNew(keepWaitingNew([], reply), band);
    expect(rows).toEqual([reply, band]);
    expect(rows.filter((row) => row.id !== band.id)).toEqual([reply]);
    const went = page.slice(
      page.indexOf('const newWent ='),
      page.indexOf('const send = (written:'),
    );
    expect(went).toContain('was.filter((one) => one.draft.request?.key !== request.key)');
    expect(went).toContain('was?.request?.key === request.key ? null : was');

    const drafts = Array.from({ length: 20 }, (_, index) => ({
      id: String(index),
      draft: band.draft,
    }));
    const all = drafts.reduce<readonly (typeof drafts)[number][]>(
      (was, row) => keepWaitingNew(was, row),
      [],
    );
    expect(all).toHaveLength(20);
    expect(latestWaitingNew(all)).toEqual(drafts.at(-1));
  });

  it('keeps a subject or a message and drops a New when both are emptied', () => {
    expect(hasMessageWords('Subject only', '')).toBe(true);
    expect(hasMessageWords('', 'Message only')).toBe(true);
    expect(hasMessageWords('  ', '\n')).toBe(false);
    expect(page).toContain('if (hasMessageWords(draft.written.subject, draft.written.message))');
  });
});

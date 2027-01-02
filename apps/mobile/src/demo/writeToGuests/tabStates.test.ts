import { describe, expect, it } from 'vitest';

import { TAB_KEYS, TAB_STARTS, tabHref, tabKeyOf } from './tabStates.ts';
import { groupsOf, missedBy, needsYou, reduce, threadOf } from './writeFlow.ts';

const AT = '2026-10-24T08:41:00Z';
const idsOf = (items: ReturnType<typeof groupsOf>['needs']) =>
  items.map((item) =>
    item.kind === 'talk' ? item.talk.id : item.kind === 'message' ? item.message.id : 'invitation',
  );

describe('each state of the Messages tab (sc-213302)', () => {
  it.each(TAB_KEYS)('%s starts, and its link opens it', (key) => {
    const { flow } = TAB_STARTS[key]();
    const { page } = flow;
    const found =
      page.kind === 'guest'
        ? flow.talks.some((one) => one.id === page.id)
        : page.kind !== 'message' || flow.messages.some((one) => one.id === page.id);

    expect(found).toBe(true);
    expect(tabKeyOf(new URL(tabHref(key, 'fr'), 'https://demo').searchParams.get('state')!)).toBe(
      key,
    );
  });

  it('opens the list for a name it does not know', () => {
    expect([tabKeyOf('nothing'), tabKeyOf(undefined)]).toEqual(['list', 'list']);
  });
});

describe('the list’s two groups', () => {
  it('moves a conversation to Done once it is marked, and back', () => {
    const { flow } = TAB_STARTS.list();
    const done = reduce(flow, { do: 'settle', id: 'amara-okafor', done: true, at: AT });
    const back = reduce(done, { do: 'settle', id: 'amara-okafor', done: false, at: AT });
    const groups = [flow, done, back].map((one) => groupsOf(one, AT));

    expect(groups.map(({ needs }) => idsOf(needs).includes('amara-okafor'))).toEqual([
      true,
      false,
      true,
    ]);
    expect(groups.map((one) => idsOf(one.done).includes('amara-okafor'))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('keeps a message that missed somebody in Needs you until it is marked as done', () => {
    const { flow } = TAB_STARTS['part-not-reached']();
    const [message] = flow.messages;
    if (message == null) throw new Error('nothing was sent');
    const done = reduce(flow, { do: 'settle', id: message.id, done: true, at: AT });

    expect([missedBy(message), needsYou(flow, message)]).toEqual([1, true]);
    expect(idsOf(groupsOf(flow, AT).needs)).toContain(message.id);
    expect(idsOf(groupsOf(done, AT).done)).toContain(message.id);
  });
});

describe('a follow-up', () => {
  const sendsNow = () => {
    const { flow } = TAB_STARTS['follow-up']();

    return reduce(reduce(flow, { do: 'send' }), { do: 'confirm', at: AT, without: null });
  };

  it('counts down under the message it follows, and Cancel puts its words back', () => {
    const { flow } = TAB_STARTS['follow-up']();
    const counting = sendsNow();
    const last = threadOf(counting, 'shuttles').at(-1);
    if (last == null) throw new Error('nothing follows');
    const cancelled = reduce(counting, { do: 'cancel', id: last.id });

    expect([last.state, last.under]).toEqual(['counting', 'shuttles']);
    expect(counting.page).toEqual({ kind: 'message', id: 'shuttles' });
    expect([cancelled.under, cancelled.written.wire]).toEqual(['shuttles', flow.written.wire]);
    expect(threadOf(cancelled, 'shuttles')).toHaveLength(1);
  });

  it('goes to the same guests once its ten seconds are up', () => {
    let flow = sendsNow();
    for (let second = 0; second < 10; second += 1) flow = reduce(flow, { do: 'tick' });
    const [first, second] = threadOf(flow, 'shuttles');

    expect([second?.state, second?.people]).toEqual(['sent', first?.people]);
    expect(idsOf(groupsOf(flow, AT).done).filter((id) => id === 'shuttles')).toHaveLength(1);
  });
});

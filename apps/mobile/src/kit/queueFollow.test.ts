import {
  type FloorRead,
  type NextOffer,
  type SectionQueueRead,
  type ServiceTableRead,
  withSectionQueue,
} from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { QUEUE_UNHEARD, hearQueue, queueFollower, toastFor } from './queueFollow.ts';

const table = (key: string) => ({ key, name: key }) as ServiceTableRead;
const offer = (key: string) =>
  ({ table: table(key), courseId: 'main', plates: [{ owed: false }] }) as unknown as NextOffer;
const read = (changed: SectionQueueRead['changed'], places = ['Table 2', 'Table 5']) =>
  ({
    you: 'u-kunle',
    queues: [{ section: { id: 'A', name: 'Section A' }, places, version: 1, changed }],
  }) as unknown as FloorRead;
const byIfeoma = { by: { id: 'u-ifeoma', name: 'Ifeoma Nduka' }, at: '2027-03-06T20:41:00Z' };
const next = (key: string) => ({ tray: null, offer: offer(key) });

describe("the waiter's Next is told of a lead's change (sc-36033)", () => {
  it('shows the toast once, and keeps Moved up by on the table for Floor too', () => {
    const store = queueFollower();
    store.hear('e1', read(null), next('Table 2'));
    store.hear('e1', read(byIfeoma, ['Table 5', 'Table 2']), next('Table 5'));
    const told = store.get('e1').told;

    expect(told).toMatchObject({ by: 'Ifeoma Nduka', n: 1 });
    expect(toastFor(told, 0, true).show?.table.key).toBe('Table 5');

    store.hear('e1', read(byIfeoma, ['Table 5', 'Table 2']), next('Table 5'));
    expect(store.get('e1').told?.n).toBe(1);
    expect(toastFor(store.get('e1').told, 1, true).show).toBeNull();
    expect(store.get('e1').follow.moved?.table.key).toBe('Table 5');
  });

  it('shows nothing when the next table stays where it was', () => {
    const first = hearQueue(QUEUE_UNHEARD, read(null), next('Table 2'));
    const after = hearQueue(first, read(byIfeoma, ['Table 2', 'Table 5']), next('Table 2'));

    expect([after.told, after.follow.moved]).toEqual([null, null]);
  });

  it('shows nothing on the phone of the lead who made the change', () => {
    const own = { ...byIfeoma, by: { id: 'u-kunle', name: 'Kunle Ajayi' } };
    const first = hearQueue(QUEUE_UNHEARD, read(null), next('Table 2'));

    expect(hearQueue(first, read(own, ['Table 5', 'Table 2']), next('Table 5')).told).toBeNull();
  });

  it('shows no toast for a change heard while Next is not the tab showing', () => {
    const told = { by: 'Ifeoma Nduka', table: table('Table 5'), n: 1 };

    expect(toastFor(told, 0, false)).toEqual({ show: null, shownN: 1 });
  });

  it('follows afresh once Next is gone, so an earlier change is never told late', () => {
    const store = queueFollower();
    store.hear('e1', read(null), next('Table 2'));
    store.forget('e1');
    store.hear('e1', read(byIfeoma, ['Table 5', 'Table 2']), next('Table 5'));

    expect(store.get('e1').told).toBeNull();
  });

  it('tells on the queue event itself, and not again when the Floor read after it brings the same change', () => {
    const store = queueFollower();
    const before = read(null);
    store.hear('e1', before, next('Table 2'));
    const event = {
      ...before.queues![0]!,
      places: ['Table 5', 'Table 2'],
      version: 2,
      changed: byIfeoma,
    };
    store.hear('e1', withSectionQueue(before, event), next('Table 5'));

    expect(store.get('e1').told).toMatchObject({ by: 'Ifeoma Nduka', n: 1 });

    store.hear('e1', { ...before, queues: [event] }, next('Table 5'));
    expect(store.get('e1').told?.n).toBe(1);
  });
});

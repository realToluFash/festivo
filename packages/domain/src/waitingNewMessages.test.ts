import { describe, expect, it } from 'vitest';

import { keepWaitingNew, leftMessages, waitingNewId } from './waitingNewMessages.ts';

describe('the New messages left in Messages (sc-216604)', () => {
  it('keeps a message left before Messages closed beside one left after it opened again', () => {
    const news = leftMessages<string>();
    news.taken('ev_1')(keepWaitingNew([], { id: waitingNewId(), draft: 'First' }));

    const back = news.of('ev_1');
    news.taken('ev_1');
    const rows = keepWaitingNew(back, { id: waitingNewId(), draft: 'Second' });

    expect(rows.map((row) => row.draft)).toEqual(['Second', 'First']);
  });

  it('gives each event its own, once', () => {
    const news = leftMessages<string>();
    const rows = [{ id: waitingNewId(), draft: 'First' }];
    news.taken('ev_1')(rows);

    expect(news.of('ev_2')).toEqual([]);
    expect(news.of('ev_1')).toEqual(rows);
    news.taken('ev_1');
    expect(news.of('ev_1')).toEqual([]);
  });

  it('holds nothing after a sign-out, even from a page that closes after it', () => {
    const news = leftMessages<string>();
    const rows = [{ id: waitingNewId(), draft: 'First' }];
    const leave = news.taken('ev_1');
    leave(rows);

    news.forget();
    expect(news.of('ev_1')).toEqual([]);
    leave(rows);
    expect(news.of('ev_1')).toEqual([]);
  });
});

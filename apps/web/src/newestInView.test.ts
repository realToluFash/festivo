import { describe, expect, it } from 'vitest';

import { TALL_BODY, seedOf } from './demo/messages.ts';
import { newestInView, newestMarkedInView } from './newestInView.ts';

const PANE = 600;

function stream(tops: readonly number[], height: number) {
  const list = document.createElement('ol');
  let scrollTop = 0;
  const max = () => Math.max(0, height - PANE);

  Object.defineProperty(list, 'clientHeight', { get: () => PANE });
  Object.defineProperty(list, 'scrollHeight', { get: () => height });
  Object.defineProperty(list, 'scrollTop', {
    get: () => scrollTop,
    set: (to: number) => {
      scrollTop = Math.min(Math.max(0, to), max());
    },
  });
  list.getBoundingClientRect = () => ({ top: 100 }) as DOMRect;

  const add = (top: number) => {
    const item = document.createElement('li');

    item.getBoundingClientRect = () => ({ top: 100 + top - scrollTop }) as DOMRect;
    list.append(item);
  };

  tops.forEach(add);

  return {
    list,
    add,
    grow: (to: number) => {
      height = to;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('A conversation opens at its newest message, and follows it (sc-3942, #94879)', () => {
  it('opens at the foot when the newest message fits the pane', () => {
    const { list } = stream([0, 2000, 2400], 2600);

    newestInView(list);

    expect(list.scrollTop).toBe(2000);
  });

  it('opens at the start of a newest message taller than the pane', () => {
    const { list } = stream([0, 300], 3600);

    newestInView(list);

    expect(list.scrollTop).toBe(300);
  });

  it('follows a message the host adds, its Sending… in view', async () => {
    const pane = stream([0, 300], 3600);

    newestInView(pane.list);
    pane.grow(3800);
    pane.add(3600);
    await settle();

    expect(pane.list.scrollTop).toBe(3200);
  });

  it('leaves a reader who scrolled up where they are when the newest changes, and still follows a new message', async () => {
    const pane = stream([0, 300], 3600);

    newestInView(pane.list);
    pane.list.scrollTop = 1200;
    pane.list.dispatchEvent(new Event('scroll'));
    pane.list.lastElementChild?.append('Sent');
    await settle();

    expect(pane.list.scrollTop).toBe(1200);

    pane.grow(3800);
    pane.add(3600);
    await settle();

    expect(pane.list.scrollTop).toBe(3200);
  });

  it('stops when the conversation closes', async () => {
    const pane = stream([0, 300], 3600);
    const stop = newestInView(pane.list);

    stop?.();
    pane.list.scrollTop = 0;
    pane.grow(3800);
    pane.add(3600);
    await settle();

    expect(pane.list.scrollTop).toBe(0);
  });

  it('draws a thread taller than the pane, under the Message’s 10,000', () => {
    const tall = seedOf('tallMessage');
    const follow = seedOf('tallFollowUp');

    expect(TALL_BODY.length).toBeGreaterThan(3000);
    expect(TALL_BODY.length).toBeLessThan(10000);
    expect(tall.outs).toHaveLength(1);
    expect(follow.outs.map((one) => one.stage)).toEqual(['sent', 'sending']);
  });
});

describe('A stream that marks where each new item starts (sc-149332)', () => {
  function marked(tops: readonly (number | string)[][], height: number) {
    const pane = stream([], height);

    for (const [top, name] of tops) {
      pane.add(top as number);
      if (name != null) (pane.list.lastElementChild as HTMLElement).dataset.newest = String(name);
    }

    return pane;
  }

  it('opens at the start of the last marked item, not at the stream’s last element', () => {
    const { list } = marked([[0, 'm_1'], [1500, 'm_2'], [1520]], 3600);

    newestMarkedInView(list);

    expect(list.scrollTop).toBe(1500);
  });

  it('opens at the top when nothing is marked', () => {
    const { list } = marked([[0], [2000]], 3600);

    newestMarkedInView(list);

    expect(list.scrollTop).toBe(0);
  });

  it('moves for a newly marked item, and not for a change under the one it shows', async () => {
    const pane = marked([[0, 'm_1'], [1500, 'm_2'], [1520]], 3600);

    newestMarkedInView(pane.list);
    pane.list.scrollTop = 200;
    pane.list.dispatchEvent(new Event('scroll'));
    pane.add(2400);
    await settle();

    expect(pane.list.scrollTop).toBe(200);

    pane.add(2800);
    (pane.list.lastElementChild as HTMLElement).dataset.newest = 'check';
    await settle();

    expect(pane.list.scrollTop).toBe(2800);

    pane.list.lastElementChild?.remove();
    await settle();

    expect(pane.list.scrollTop).toBe(1500);
  });

  it('with removal staying, leaves a reader where they are when the newest item is taken away, and still moves for a new one', async () => {
    const pane = marked([[0, 'm_1'], [1500, 'm_2'], [1520]], 3600);

    newestMarkedInView(pane.list, { removalStays: true });
    pane.add(2400);
    (pane.list.lastElementChild as HTMLElement).dataset.newest = 'm_3';
    await settle();
    pane.list.scrollTop = 200;
    pane.list.dispatchEvent(new Event('scroll'));
    pane.list.lastElementChild?.remove();
    await settle();

    expect(pane.list.scrollTop).toBe(200);

    pane.add(2800);
    (pane.list.lastElementChild as HTMLElement).dataset.newest = 'm_4';
    await settle();

    expect(pane.list.scrollTop).toBe(2800);
  });

  it('shows a newest item holding a countdown at the foot, and keeps the foot when the countdown goes', async () => {
    const pane = marked([[0, 'm_1']], 3600);

    newestMarkedInView(pane.list);
    pane.grow(6000);
    pane.add(3600);
    const follow = pane.list.lastElementChild as HTMLElement;
    follow.dataset.newest = 'm_2';
    const countdown = document.createElement('div');
    countdown.dataset.newestEnd = '';
    follow.append(countdown);
    await settle();

    expect(pane.list.scrollTop).toBe(5400);

    pane.list.dispatchEvent(new Event('scroll'));
    countdown.replaceWith('Sending…');
    pane.grow(6100);
    await settle();

    expect(pane.list.scrollTop).toBe(5500);
  });

  it('leaves a host who scrolled up where they are when the countdown goes', async () => {
    const pane = marked([[0, 'm_1']], 3600);

    newestMarkedInView(pane.list);
    pane.grow(6000);
    pane.add(3600);
    const follow = pane.list.lastElementChild as HTMLElement;
    follow.dataset.newest = 'm_2';
    const countdown = document.createElement('div');
    countdown.dataset.newestEnd = '';
    follow.append(countdown);
    await settle();
    pane.list.scrollTop = 1000;
    pane.list.dispatchEvent(new Event('scroll'));
    countdown.replaceWith('Sending…');
    await settle();

    expect(pane.list.scrollTop).toBe(1000);
  });

  it('keeps a newest item shown at its foot there when the pane is laid out again, after its own scroll', () => {
    const was = globalThis.ResizeObserver;
    const watchers: (() => void)[] = [];
    globalThis.ResizeObserver = class {
      constructor(changed: () => void) {
        watchers.push(changed);
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const pane = marked(
        [
          [0, 'm_1'],
          [2000, 'm_2'],
        ],
        3600,
      );
      const end = document.createElement('div');
      end.dataset.newestEnd = '';
      pane.list.lastElementChild?.append(end);

      newestMarkedInView(pane.list);
      expect(pane.list.scrollTop).toBe(3000);
      pane.list.dispatchEvent(new Event('scroll'));
      pane.grow(4200);
      watchers.forEach((changed) => changed());

      expect(pane.list.scrollTop).toBe(3600);
    } finally {
      globalThis.ResizeObserver = was;
    }
  });

  it('opens a tall follow-up still counting down at its countdown, at the foot', () => {
    const { list } = marked(
      [
        [0, 'm_1'],
        [3600, 'm_2'],
      ],
      6000,
    );
    const countdown = document.createElement('div');
    countdown.dataset.newestEnd = '';
    list.lastElementChild?.append(countdown);

    newestMarkedInView(list);

    expect(list.scrollTop).toBe(5400);
  });

  it('opens a tall follow-up whose countdown has ended at its start', () => {
    const { list } = marked(
      [
        [0, 'm_1'],
        [3600, 'm_2'],
      ],
      6000,
    );

    newestMarkedInView(list);

    expect(list.scrollTop).toBe(3600);
  });

  function countingBefore() {
    const pane = marked([[0, 'm_1'], [1000, 'm_2'], [1040]], 1400);
    const countdown = document.createElement('div');
    countdown.dataset.newestEnd = '';
    pane.list.lastElementChild?.append(countdown);
    const check = () => {
      pane.grow(2100);
      pane.add(1400);
      (pane.list.lastElementChild as HTMLElement).dataset.newest = 'resend';
    };

    return { ...pane, countdown, check };
  }

  it('opens at the start of a check drawn after a message still counting down, and stays there when the countdown goes (sc-207881)', async () => {
    const { list, countdown, check } = countingBefore();
    check();

    newestMarkedInView(list);
    expect(list.scrollTop).toBe(1400);

    list.dispatchEvent(new Event('scroll'));
    countdown.replaceWith('Sending…');
    await settle();

    expect(list.scrollTop).toBe(1400);
  });

  it('moves from a countdown at the foot to the start of a check added after it, and back to the foot when it closes (sc-207881)', async () => {
    const { list, grow, check } = countingBefore();

    newestMarkedInView(list);
    expect(list.scrollTop).toBe(800);

    check();
    await settle();
    expect(list.scrollTop).toBe(1400);

    list.lastElementChild?.remove();
    grow(1400);
    await settle();
    expect(list.scrollTop).toBe(800);
  });
});

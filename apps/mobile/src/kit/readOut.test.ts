import { describe, expect, it } from 'vitest';

import {
  howToReadOut,
  handOverMs,
  howToReadOutOnFrame,
  KEYBOARD_HIDDEN_SAID_MS,
  lastSayMs,
  newWords,
  saidInFullMs,
  sendingName,
  spokenMs,
  settleMs,
  shownAtMount,
  shownBeforeAnswer,
  shownOnceSaid,
  TALKBACK_SETTLE_MS,
  talkBackWaitMs,
  turningSaid,
  TYPING_PAUSE_MS,
  type HandOver,
  type Reading,
} from './readOut.ts';

describe('a message read out', () => {
  it('is said as it appears', () => {
    expect(newWords(null, 'Saved.')).toBe('Saved.');
  });

  it('is said again when its words change', () => {
    expect(newWords('Saved.', 'Not saved.')).toBe('Not saved.');
  });

  it('is not said again while its words stay', () => {
    expect(newWords('Saved.', 'Saved.')).toBeNull();
  });

  it('says nothing as it goes', () => {
    expect(newWords('Saved.', null)).toBeNull();
  });
});

describe('a message that answers a tap', () => {
  const reading = { os: 'ios', interrupts: false, afterTyping: false };
  const said = (answered: unknown, answer: unknown) =>
    howToReadOut(
      shownBeforeAnswer('That did not work', answered, answer),
      'That did not work',
      reading,
    ).handOver?.words ?? null;

  it('is said again for a new tap, in the same words', () => {
    expect(said({ kind: 'failed' }, { kind: 'failed' })).toBe('That did not work');
  });

  it('is said for the first tap it answers', () => {
    expect(said(undefined, { kind: 'failed' })).toBe('That did not work');
  });

  it('is not said again while it answers the same tap', () => {
    const answer = { kind: 'failed' };

    expect(said(answer, answer)).toBeNull();
  });

  it('is not said again while it answers nothing', () => {
    expect(said(undefined, undefined)).toBeNull();
  });
});

describe('a message read out once the typing stops', () => {
  const nothing = (typed: string) => `No time zone matches “${typed}”.`;
  const typing = { interrupts: false, afterTyping: true };

  it('waits for the pause on both, TalkBack’s settle within it', () => {
    for (const os of ['ios', 'android']) {
      expect(howToReadOut(null, nothing('Atlantis'), { ...typing, os }).handOver).toEqual({
        words: nothing('Atlantis'),
        queue: true,
        afterMs: TYPING_PAUSE_MS,
      });
    }
    expect(TYPING_PAUSE_MS).toBeGreaterThan(TALKBACK_SETTLE_MS);
  });

  it('takes back what is still waiting at a key that brings back the words last said', () => {
    expect(
      howToReadOut(nothing('Atlantis'), nothing('Atlantis'), { ...typing, os: 'android' }).takeBack,
    ).toBe(true);
  });

  it('keeps the words last said as `before` while new words wait', () => {
    expect(
      howToReadOut(nothing('Atlantis'), nothing('Atlantisx'), { ...typing, os: 'ios' }).shown,
    ).toBe(nothing('Atlantis'));
  });

  it('is said again with new words after the last said', () => {
    expect(
      howToReadOut(nothing('Atlantis'), nothing('Atlantisxy'), { ...typing, os: 'ios' }).handOver
        ?.words,
    ).toBe(nothing('Atlantisxy'));
  });

  it('is not said again for a key that leaves its words as they were said', () => {
    expect(
      howToReadOut(nothing('Atlantis'), nothing('Atlantis'), { ...typing, os: 'ios' }).handOver,
    ).toBeNull();
  });
});

/** The words said, and when, as a message shows each key's words at its time in ms, as `useReadOut` would. */
function saidAsTyped(keys: [number, string | null][], reading: Reading) {
  const said: [number, string][] = [];
  let shown: string | null = null;
  let waiting: { at: number; handOver: HandOver } | null = null;
  const sayWaiting = () => {
    if (waiting == null) return;
    said.push([waiting.at, waiting.handOver.words]);
    shown = shownOnceSaid(shown, waiting.handOver, reading);
    waiting = null;
  };

  for (const [at, now] of keys) {
    if (waiting != null && waiting.at <= at) sayWaiting();
    const answer = howToReadOut(shown, now, reading);
    shown = answer.shown;
    if (answer.takeBack) waiting = null;
    if (answer.handOver != null) {
      waiting = { at: at + answer.handOver.afterMs, handOver: answer.handOver };
    }
  }
  sayWaiting();

  return said;
}

describe('the time zone’s no-match line, typed key by key (sc-11930)', () => {
  const nothing = (typed: string) => `No time zone matches “${typed}”.`;
  const keys = (from: number, every: number, lines: (string | null)[]) =>
    lines.map((line, i): [number, string | null] => [from + i * every, line]);

  for (const os of ['ios', 'android']) {
    const typing = { os, interrupts: false, afterTyping: true };

    it(`on ${os}, says nothing while keys come every 1.2 s, then the last words 2 s after the last key`, () => {
      const typed = keys(0, 1200, [
        nothing('Atlantis'),
        nothing('Atlantisx'),
        nothing('Atlantisxy'),
      ]);

      expect(saidAsTyped(typed, typing)).toEqual([[2400 + TYPING_PAUSE_MS, nothing('Atlantisxy')]]);
    });

    it(`on ${os}, says it once more with new words typed after it was said`, () => {
      const typed = [
        [0, nothing('Atlantis')],
        ...keys(5000, 1200, [nothing('Atlantisx'), nothing('Atlantisxy')]),
      ] satisfies [number, string | null][];

      expect(saidAsTyped(typed, typing)).toEqual([
        [TYPING_PAUSE_MS, nothing('Atlantis')],
        [6200 + TYPING_PAUSE_MS, nothing('Atlantisxy')],
      ]);
    });

    it(`on ${os}, does not say it again for a space after the s`, () => {
      expect(
        saidAsTyped(
          [
            [0, nothing('Atlantis')],
            [5000, nothing('Atlantis')],
          ],
          typing,
        ),
      ).toEqual([[TYPING_PAUSE_MS, nothing('Atlantis')]]);
    });

    it(`on ${os}, never says a line gone before the typing stops`, () => {
      expect(
        saidAsTyped(
          [
            [0, nothing('Atlantis')],
            [300, null],
          ],
          typing,
        ),
      ).toEqual([]);
    });

    it(`on ${os}, says nothing for an x typed and deleted again before the pause`, () => {
      const typed = [
        [0, nothing('Atlantis')],
        [5000, nothing('Atlantisx')],
        [5600, nothing('Atlantis')],
      ] satisfies [number, string | null][];

      expect(saidAsTyped(typed, typing)).toEqual([[TYPING_PAUSE_MS, nothing('Atlantis')]]);
    });
  }
});

/** The words handed over as a message shows each of `steps` in turn, from what it showed at mount. */
function handedOver(atMount: string | null, steps: (string | null)[], reading: Reading) {
  let shown = atMount;

  return steps.map((now) => {
    const answer = howToReadOut(shown, now, reading);
    shown = answer.shown;

    return answer.handOver;
  });
}

describe('which screen reader gets a message, and how', () => {
  const plain = { afterTyping: false, interrupts: false };

  it('on iOS, every new message is handed to VoiceOver at once', () => {
    expect(howToReadOut(null, 'Saved.', { ...plain, os: 'ios' })).toEqual({
      shown: 'Saved.',
      handOver: { words: 'Saved.', queue: true, afterMs: 0 },
      takeBack: true,
    });
  });

  it('on Android, every new message is handed to TalkBack once its focus has settled', () => {
    expect(howToReadOut(null, 'Saved.', { ...plain, os: 'android' })).toEqual({
      shown: 'Saved.',
      handOver: { words: 'Saved.', queue: true, afterMs: TALKBACK_SETTLE_MS },
      takeBack: true,
    });
  });

  it('a message that interrupts is not queued', () => {
    const interrupting = { afterTyping: false, interrupts: true };

    expect(howToReadOut(null, 'Not saved.', { ...interrupting, os: 'ios' }).handOver).toEqual({
      words: 'Not saved.',
      queue: false,
      afterMs: 0,
    });
  });

  it('hands nothing over once the message has gone', () => {
    expect(howToReadOut('Saved.', null, { ...plain, os: 'android' }).handOver).toBeNull();
  });

  it('says nothing of words already there at mount, when quiet at mount', () => {
    const intro = 'Check your inbox.';

    expect(handedOver(shownAtMount(intro, true), [intro], { ...plain, os: 'ios' })).toEqual([null]);
    expect(handedOver(shownAtMount(intro, false), [intro], { ...plain, os: 'ios' })).toEqual([
      { words: intro, queue: true, afterMs: 0 },
    ]);
  });

  it('says a message again once it has gone and come back', () => {
    expect(handedOver(null, ['Saved.', null, 'Saved.'], { ...plain, os: 'ios' })).toEqual([
      { words: 'Saved.', queue: true, afterMs: 0 },
      null,
      { words: 'Saved.', queue: true, afterMs: 0 },
    ]);
  });
});

describe('words still waiting to be said', () => {
  const plain = { os: 'android', afterTyping: false, interrupts: false };

  it('are taken back as the message goes, though the screen stays', () => {
    const nothing = 'No time zone matches “Atlantis”.';

    expect(howToReadOut(nothing, null, { ...plain, afterTyping: true }).takeBack).toBe(true);
    expect(howToReadOut('You cannot ask to join that organisation.', null, plain).takeBack).toBe(
      true,
    );
  });

  it('are taken back when new words replace them', () => {
    expect(howToReadOut('Saved.', 'Not saved.', plain).takeBack).toBe(true);
  });

  it('are kept while the words stay', () => {
    expect(howToReadOut('Saved.', 'Saved.', plain).takeBack).toBe(false);
  });
});

describe('the settle before words are handed over', () => {
  it('is TalkBack’s alone', () => {
    expect(settleMs('android')).toBe(TALKBACK_SETTLE_MS);
    expect(settleMs('ios')).toBe(0);
  });
});

describe('a refusal’s words, said in full before focus moves on (sc-43907)', () => {
  const summary = '3 fields need fixing, so nothing was sent.';
  const longer = '3 campos precisam de correção, então nada foi enviado.';

  it('wait for TalkBack to settle and then to say every word', () => {
    expect(saidInFullMs('android', summary)).toBeGreaterThan(TALKBACK_SETTLE_MS + 2500);
  });

  it('wait longer as the words grow', () => {
    expect(saidInFullMs('android', longer)).toBeGreaterThan(saidInFullMs('android', summary));
  });

  it('wait for TalkBack to say the keyboard is hidden when it closes with them', () => {
    expect(saidInFullMs('android', summary, true)).toBe(
      saidInFullMs('android', summary) + KEYBOARD_HIDDEN_SAID_MS,
    );
  });

  it('leave iOS as it was', () => {
    expect(saidInFullMs('ios', summary)).toBe(0);
    expect(saidInFullMs('ios', summary, true)).toBe(0);
  });
});

describe('a message on a frame that is not in front (sc-110091)', () => {
  const reading = { os: 'android', interrupts: false, afterTyping: false };

  it('takes back words still waiting as the frame goes behind, and forgets they were shown', () => {
    expect(
      howToReadOutOnFrame(false, 'Loading events…', 'Loading events…', reading, { before: null }),
    ).toEqual({ shown: null, handOver: null, takeBack: true });
  });

  it('says nothing as its words change behind', () => {
    expect(howToReadOutOnFrame(false, null, 'Events could not load', reading, null)).toEqual({
      shown: null,
      handOver: null,
      takeBack: false,
    });
  });

  it('says the words still showing as it comes back', () => {
    expect(
      howToReadOutOnFrame(true, null, 'Events could not load', reading, null).handOver,
    ).toEqual({ words: 'Events could not load', queue: true, afterMs: TALKBACK_SETTLE_MS });
  });

  it('says nothing as it comes back with the words gone', () => {
    expect(howToReadOutOnFrame(true, null, null, reading, null).handOver).toBeNull();
  });

  it('does not say again words said before it went behind', () => {
    const behind = howToReadOutOnFrame(false, 'Saved.', 'Saved.', reading, null);

    expect(behind.shown).toBe('Saved.');
    expect(howToReadOutOnFrame(true, behind.shown, 'Saved.', reading, null).handOver).toBeNull();
  });

  it('reads words taken back as it went behind once it is in front again', () => {
    const behind = howToReadOutOnFrame(false, 'Loading…', 'Loading…', reading, { before: null });

    expect(howToReadOutOnFrame(true, behind.shown, 'Loading…', reading, null).handOver?.words).toBe(
      'Loading…',
    );
  });
});

describe('words that cut nothing off, as TalkBack has no queue (sc-110091)', () => {
  it('waits for words still being said', () => {
    expect(talkBackWaitMs(1000, 2500)).toBe(1500);
  });

  it('says at once once they are said in full', () => {
    expect(talkBackWaitMs(2500, 2500)).toBe(0);
    expect(talkBackWaitMs(3000, 2500)).toBe(0);
  });

  it('counts the time words take to say by their length', () => {
    expect(spokenMs('Now working in Casa Lumen.')).toBeGreaterThan(spokenMs('Saved.'));
  });

  it('says last words after a whole settle more on Android, at once on iOS', () => {
    expect(lastSayMs('android')).toBe(TALKBACK_SETTLE_MS);
    expect(lastSayMs('ios')).toBe(0);
  });

  it('hands last words over a settle after the rest', () => {
    expect(handOverMs(TALKBACK_SETTLE_MS, true, 'android')).toBe(
      TALKBACK_SETTLE_MS + lastSayMs('android'),
    );
    expect(handOverMs(TALKBACK_SETTLE_MS, false, 'android')).toBe(TALKBACK_SETTLE_MS);
  });
});

describe('a button’s name while it sends, its words read out instead (sc-162335)', () => {
  it('stays as it was on Android, so TalkBack has no new name to say', () => {
    expect(sendingName('android', 'Add', 'Adding…')).toBe('Add');
  });

  it('becomes the sending words on iOS', () => {
    expect(sendingName('ios', 'Add', 'Adding…')).toBe('Adding…');
  });

  it('is the name itself while nothing is sending', () => {
    expect(sendingName('android', 'Add', undefined)).toBe('Add');
    expect(sendingName('ios', 'Add', undefined)).toBe('Add');
  });
});

describe('a button showing only the turning mark, as it goes busy (sc-170868)', () => {
  it('says its words once', () => {
    expect(turningSaid({ sent: false, turning: ['Checking…'] })).toBe('Checking…');
  });

  it('says them once however many buttons turn together', () => {
    expect(turningSaid({ sent: false, turning: ['One moment…', 'One moment…'] })).toBe(
      'One moment…',
    );
  });

  it('says nothing when a button beside it says its sending words', () => {
    expect(turningSaid({ sent: true, turning: ['One moment…'] })).toBeNull();
  });

  it('says nothing when no button turns', () => {
    expect(turningSaid({ sent: true, turning: [] })).toBeNull();
    expect(turningSaid({ sent: false, turning: [] })).toBeNull();
  });
});

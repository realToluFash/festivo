import { AssistantCutOff } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type Kept,
  type Streamer,
  type TalkEnd,
  assistantTalks,
  readKept,
} from './assistantTalks.ts';

const KEY = 'assistant.conversation.u1:e1';

interface Call {
  text: (fragment: string, references?: Record<string, { name: string }>) => void;
  done: (text: string, lookedAt?: string[]) => void;
  fail: (error: unknown) => void;
  signal: AbortSignal;
  messages: readonly { role: string; content: string }[];
}

function harness() {
  const calls: Call[] = [];
  const kept: Kept[] = [];
  const ends: TalkEnd[] = [];
  let clock = 1_000;
  let n = 0;
  let timers: { at: number; then: () => void }[] = [];
  const talks = assistantTalks({
    keep: (_, one) => kept.push(one),
    fresh: () => `s${++n}`,
    now: () => clock,
    after: (ms, then) => {
      const timer = { at: clock + ms, then };
      timers.push(timer);

      return () => {
        timers = timers.filter((one) => one !== timer);
      };
    },
  });
  talks.load(KEY, null);
  talks.watch(KEY, (end) => ends.push(end));
  const stream: Streamer = (ask, onText, signal) =>
    new Promise((resolve, reject) => {
      calls.push({
        text: (fragment, references = {}) => onText(fragment, references),
        done: (text, lookedAt = []) => resolve({ text, lookedAt, references: {} }),
        fail: reject,
        signal,
        messages: ask.messages,
      });
    });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const refused = (status: number, code: string) => ({ status, is: (one: string) => one === code });

  return {
    talks,
    calls,
    kept,
    ends,
    stream,
    settle,
    refused,
    tick: (ms: number) => {
      clock += ms;
      const due = timers.filter((timer) => timer.at <= clock);
      timers = timers.filter((timer) => timer.at > clock);
      for (const timer of due) timer.then();
    },
    now: () => talks.talk(KEY),
    ask: (question: string, again = false) => talks.ask(KEY, question, stream, { again }),
  };
}

describe('the answer as it is written', () => {
  it('is Working until the first fragment, then written in a few words at a time', () => {
    const h = harness();
    h.talks.type(KEY, 'Who has not replied?');
    h.ask('Who has not replied?');
    expect(h.now().asking).toMatchObject({ question: 'Who has not replied?', written: '' });
    expect(h.now().typed).toBe('');

    h.calls[0]!.text('Three guests ', { r1: { name: 'Ada' } });
    h.calls[0]!.text('have not replied.');
    expect(h.now().asking).toMatchObject({
      written: 'Three guests have not replied.',
      names: { r1: 'Ada' },
    });
  });

  it('lands the finished answer with its Looked at, and tells the assistant once', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.text('Ada.');
    h.calls[0]!.done('Ada.', ['Guests']);
    await h.settle();

    expect(h.now().asking).toBeNull();
    expect(h.now().conversation.turns).toEqual([
      { question: 'Who?', answer: 'Ada.', lookedAt: ['Guests'], names: {} },
    ]);
    expect(h.ends).toEqual([{ kind: 'answered', turn: h.now().conversation.turns[0] }]);
  });
});

describe('Stop', () => {
  it('closes the stream and keeps what was written, marked Stopped, with no Looked at', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.text('Three guests');
    h.talks.stop(KEY);

    expect(h.calls[0]!.signal.aborted).toBe(true);
    expect(h.now().asking).toBeNull();
    expect(h.now().conversation.turns).toEqual([
      { question: 'Who?', answer: 'Three guests', lookedAt: [], names: {}, end: 'stopped' },
    ]);
    expect(h.ends).toEqual([{ kind: 'stopped' }]);

    h.calls[0]!.text(' more');
    h.calls[0]!.done('Three guests more');
    await h.settle();
    expect(h.now().conversation.turns).toHaveLength(1);
    expect(h.ends).toHaveLength(1);
  });

  it('before any text keeps the question, marked Stopped, and leaves the input empty', () => {
    const h = harness();
    h.ask('Who?');
    h.talks.stop(KEY);

    expect(h.now().conversation.turns[0]).toMatchObject({
      question: 'Who?',
      answer: '',
      end: 'stopped',
    });
    expect(h.now().typed).toBe('');
  });
});

describe('Start again during a turn', () => {
  it('ends the answer and clears the conversation, that turn included', async () => {
    const h = harness();
    h.ask('First?');
    h.calls[0]!.done('One.');
    await h.settle();
    h.ask('Second?');
    h.calls[1]!.text('Partly');
    h.talks.restart(KEY);

    expect(h.calls[1]!.signal.aborted).toBe(true);
    expect(h.now().asking).toBeNull();
    expect(h.now().conversation.turns).toEqual([]);
    expect(h.now().conversation.sessionId).toBe('s2');
  });
});

describe('a dropped stream', () => {
  it('keeps the text so far as a cut-off turn', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.text('Three');
    h.calls[0]!.fail(new AssistantCutOff());
    await h.settle();

    expect(h.now().conversation.turns).toEqual([
      { question: 'Who?', answer: 'Three', lookedAt: [], names: {}, end: 'cutOff' },
    ]);
    expect(h.now().typed).toBe('');
    expect(h.ends).toEqual([{ kind: 'cutOff' }]);
  });

  it('before any text keeps the question as cut off, not back in the input', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.fail(new AssistantCutOff());
    await h.settle();

    expect(h.now().conversation.turns[0]).toMatchObject({ answer: '', end: 'cutOff' });
    expect(h.now().notice).toBeNull();
    expect(h.now().typed).toBe('');
  });

  it('asks the same question again as a new turn below, leaving the cut-off one and what was typed', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.text('Three');
    h.calls[0]!.fail(new AssistantCutOff());
    await h.settle();
    h.talks.type(KEY, 'half typed');
    h.ask('Who?', true);

    expect(h.now().typed).toBe('half typed');
    expect(h.calls[1]!.messages).toEqual([
      { role: 'user', content: 'Who?' },
      { role: 'assistant', content: 'Three' },
      { role: 'user', content: 'Who?' },
    ]);
    h.calls[1]!.done('Three guests.');
    await h.settle();
    expect(h.now().conversation.turns.map((turn) => turn.end)).toEqual(['cutOff', undefined]);
  });
});

describe('a request with no stream, or an error part way', () => {
  it('shows sc-3983’s notice with the question back in the input when no stream came', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.fail(h.refused(503, 'assistant_busy'));
    await h.settle();

    expect(h.now().conversation.turns).toEqual([]);
    expect(h.now().notice).toBe('busy');
    expect(h.now().typed).toBe('Who?');
  });

  it('holds no Try again after Busy or Could not answer', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.fail(h.refused(503, 'assistant_busy'));
    await h.settle();
    expect(h.now().held).toBe(false);

    h.ask('Who?');
    h.calls[1]!.fail(new Error('500'));
    await h.settle();
    expect(h.now().notice).toBe('failed');
    expect(h.now().held).toBe(false);
  });

  it('removes the partial text of an error part way, and shows its notice', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.text('Three guests');
    h.calls[0]!.fail(h.refused(422, 'assistant_refused'));
    await h.settle();

    expect(h.now().asking).toBeNull();
    expect(h.now().conversation.turns).toEqual([]);
    expect(h.now().notice).toBe('refused');
    expect(h.now().typed).toBe('Who?');
  });

  it('holds Try again on a 429 until Retry-After', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.fail({
      status: 429,
      is: () => false,
      response: { headers: { get: () => '30' } },
    });
    await h.settle();

    expect(h.now().notice).toBe('busy429');
    expect(h.now().held).toBe(true);
    h.tick(29_999);
    expect(h.now().held).toBe(true);
    h.tick(1);
    expect(h.now().held).toBe(false);
  });

  it('tells the assistant of Off and Unavailable without a notice', async () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.fail(h.refused(503, 'assistant_unavailable'));
    await h.settle();

    expect(h.now().notice).toBeNull();
    expect(h.ends).toEqual([{ kind: 'refused', refusal: { kind: 'unavailable' } }]);
  });
});

describe('Try again on a cut-off turn that gets no stream (sc-165763)', () => {
  const cutOff = async (h: ReturnType<typeof harness>) => {
    h.ask('Who?');
    h.calls[0]!.text('Three');
    h.calls[0]!.fail(new AssistantCutOff());
    await h.settle();
  };

  it('leaves an empty input empty, the cut-off turn as it was and no new turn', async () => {
    const h = harness();
    await cutOff(h);
    h.ask('Who?', true);
    h.calls[1]!.fail(new TypeError('Network request failed'));
    await h.settle();

    expect(h.now().typed).toBe('');
    expect(h.now().notice).toBe('failed');
    expect(h.now().again).toBe(true);
    expect(h.now().conversation.turns).toEqual([
      { question: 'Who?', answer: 'Three', lookedAt: [], names: {}, end: 'cutOff' },
    ]);
  });

  it('keeps what was typed word for word', async () => {
    const h = harness();
    await cutOff(h);
    h.talks.type(KEY, 'And the  tables? ');
    h.ask('Who?', true);
    h.calls[1]!.fail(h.refused(503, 'assistant_busy'));
    await h.settle();

    expect(h.now().typed).toBe('And the  tables? ');
    expect(h.now().notice).toBe('busy');
  });

  it('holds until Retry-After after a 429, as after Ask', async () => {
    const h = harness();
    await cutOff(h);
    h.ask('Who?', true);
    h.calls[1]!.fail({ status: 429, is: () => false, response: { headers: { get: () => '30' } } });
    await h.settle();

    expect(h.now().typed).toBe('');
    expect(h.now().notice).toBe('busy429');
    expect(h.now().held).toBe(true);
    h.tick(30_000);
    expect(h.now().held).toBe(false);
  });

  it('lets Busy after a 429 end the hold at once, as on the web', async () => {
    const h = harness();
    await cutOff(h);
    h.ask('Who?', true);
    h.calls[1]!.fail({ status: 429, is: () => false, response: { headers: { get: () => '30' } } });
    await h.settle();
    h.talks.type(KEY, 'Anyone else?');
    h.ask('Anyone else?');
    h.calls[2]!.fail(h.refused(503, 'assistant_busy'));
    await h.settle();

    expect(h.now().notice).toBe('busy');
    expect(h.now().held).toBe(false);
    h.tick(30_000);
    expect(h.now().held).toBe(false);
  });

  it('ends qa3’s sequence with an empty input and exactly one new turn', async () => {
    const h = harness();
    await cutOff(h);
    h.ask('Who?', true);
    h.calls[1]!.fail(new TypeError('Network request failed'));
    await h.settle();
    h.ask('Who?', true);
    h.calls[2]!.done('Three guests.');
    await h.settle();

    expect(h.now().typed).toBe('');
    expect(h.now().notice).toBeNull();
    expect(h.now().again).toBe(false);
    expect(h.now().conversation.turns.map((turn) => [turn.question, turn.end])).toEqual([
      ['Who?', 'cutOff'],
      ['Who?', undefined],
    ]);
  });

  it('still gives a question asked with Ask back to the input with its notice', async () => {
    const h = harness();
    await cutOff(h);
    h.ask('Anyone else?');
    h.calls[1]!.fail(h.refused(503, 'assistant_busy'));
    await h.settle();

    expect(h.now().typed).toBe('Anyone else?');
    expect(h.now().again).toBe(false);
  });
});

describe('leaving and coming back', () => {
  it('asks nothing before the device has answered, so the kept turns are never written over', () => {
    const talks = assistantTalks({ keep: () => undefined, fresh: () => 'new' });
    const asked: string[] = [];
    const stream: Streamer = (ask) => {
      asked.push(ask.sessionId);
      return new Promise(() => undefined);
    };
    const kept = {
      sessionId: 'old',
      turns: [{ question: 'Who?', answer: 'Ada', lookedAt: [], names: {} }],
    };

    talks.ask(KEY, 'And now?', stream);
    expect(asked).toEqual([]);

    talks.load(KEY, kept);
    expect(talks.talk(KEY).conversation).toEqual(kept);
    talks.ask(KEY, 'And now?', stream);
    expect(asked).toEqual(['old']);
    expect(talks.talk(KEY).conversation.turns).toHaveLength(1);
  });

  it('goes on writing while nobody watches, and is there finished on return', async () => {
    const h = harness();
    const left = h.talks.watch(KEY, () => undefined);
    h.ask('Who?');
    left();
    h.calls[0]!.text('Ada');
    h.calls[0]!.done('Ada', ['Guests']);
    await h.settle();

    expect(h.now().conversation.turns).toHaveLength(1);
    h.talks.load(KEY, { sessionId: 'old', turns: [] });
    expect(h.now().conversation.turns).toHaveLength(1);
  });

  it('keeps the turn in progress on the device, which reads back as cut off after a relaunch', () => {
    const h = harness();
    h.ask('Who?');
    h.calls[0]!.text('Three');
    const last = h.kept.at(-1)!;

    expect(last.asking).toEqual({ question: 'Who?', written: 'Three', names: {} });
    expect(readKept(JSON.stringify(last))?.turns).toEqual([
      { question: 'Who?', answer: 'Three', lookedAt: [], names: {}, end: 'cutOff' },
    ]);
  });

  it('keeps a stopped or cut-off turn as shown across a relaunch', () => {
    const h = harness();
    h.ask('Who?');
    h.talks.stop(KEY);

    expect(readKept(JSON.stringify(h.kept.at(-1)))?.turns[0]?.end).toBe('stopped');
  });

  it('ends every answer at sign-out', () => {
    const h = harness();
    h.ask('Who?');
    h.talks.forget();

    expect(h.calls[0]!.signal.aborted).toBe(true);
    expect(h.talks.talk(KEY).conversation.turns).toEqual([]);
  });
});

describe('a running order proposed in Schedule (sc-3995)', () => {
  const card = {
    interactionId: 'i1',
    callId: 'c1',
    lines: [],
    leftOut: [],
    discarded: null,
    recorded: null,
  };

  it('lands the turn with its card only once the proposal has come back', async () => {
    const h = harness();
    let proposed: (value: { schedule: typeof card }) => void = () => undefined;
    h.talks.ask(KEY, 'Draft it', h.stream, {
      follow: () =>
        new Promise((resolve) => {
          proposed = resolve;
        }),
    });
    h.calls[0]!.done('Here is a draft.');
    await h.settle();
    expect(h.now().asking).not.toBeNull();
    expect(h.now().conversation.turns).toEqual([]);

    proposed({ schedule: card });
    await h.settle();
    expect(h.now().asking).toBeNull();
    expect(h.now().conversation.turns[0]).toMatchObject({
      answer: 'Here is a draft.',
      schedule: card,
    });
    expect(h.ends).toEqual([{ kind: 'answered', turn: h.now().conversation.turns[0] }]);
  });

  it('gives the question back with its notice when the proposal is refused', async () => {
    const h = harness();
    h.talks.ask(KEY, 'Draft it', h.stream, {
      follow: () => Promise.reject(h.refused(503, 'assistant_busy')),
    });
    h.calls[0]!.done('Here is a draft.');
    await h.settle();
    expect(h.now().asking).toBeNull();
    expect(h.now().conversation.turns).toEqual([]);
    expect(h.now().typed).toBe('Draft it');
    expect(h.ends[0]).toMatchObject({ kind: 'refused' });
  });

  it('keeps a card change made after the turn has landed', async () => {
    const h = harness();
    h.talks.ask(KEY, 'Draft it', h.stream, { follow: async () => ({ schedule: card }) });
    h.calls[0]!.done('Here is a draft.');
    await h.settle();

    h.talks.update(KEY, (now) => ({
      ...now,
      turns: now.turns.map((turn) => ({ ...turn, schedule: { ...card, discarded: 'all' } })),
    }));
    expect(h.now().conversation.turns[0]?.schedule?.discarded).toBe('all');
    expect(h.kept.at(-1)?.turns[0]).toMatchObject({ schedule: { discarded: 'all' } });
  });
});

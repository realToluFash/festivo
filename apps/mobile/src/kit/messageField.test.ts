import { TOKEN_CLOSE, TOKEN_OPEN } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  EDGE,
  fieldHint,
  fieldOfWire,
  fieldSegments,
  fieldWire,
  holdsBraces,
  inserted,
  keepWhole,
  tokenHint,
  tokenText,
} from './messageField.ts';

const NAMES = { greeting: 'Greeting', event: 'Event', date: 'Date', hosts: 'Hosts' } as const;
const line = (name: string) => `${name}, filled in for each guest.`;
const at = (text: string) => ({ start: text.length, end: text.length });

describe('the Message field hint', () => {
  it("says the braces line while typed braces stand, after the tokens' lines", () => {
    const braces = 'Anything you type in braces shows exactly as typed.';

    expect(fieldHint(`${tokenText('greeting', NAMES)} {plus one}`, NAMES, line, braces)).toBe(
      `Greeting, filled in for each guest. ${braces}`,
    );
    expect(fieldHint('Bring a {plus one}', NAMES, line, braces)).toBe(braces);
    expect(fieldHint(tokenText('event', NAMES), NAMES, line, null)).toBe(
      'Event, filled in for each guest.',
    );
    expect(fieldHint('Hello there', NAMES, line, null)).toBe('');
  });

  it('has no line for a message with no token', () => {
    expect(tokenHint('Hello there', NAMES, line)).toBe('');
  });

  it('names one token once', () => {
    expect(tokenHint(`Dear ${tokenText('greeting', NAMES)}`, NAMES, line)).toBe(
      'Greeting, filled in for each guest.',
    );
  });

  it('names a token used twice once, and two kinds in the order each first stands', () => {
    const text = `${tokenText('event', NAMES)} ${tokenText('greeting', NAMES)} ${tokenText('event', NAMES)}`;

    expect(tokenHint(text, NAMES, line)).toBe(
      'Event, filled in for each guest. Greeting, filled in for each guest.',
    );
  });

  it('does not read typed words as a token', () => {
    expect(tokenHint('Greeting {greeting}', NAMES, line)).toBe('');
  });
});

describe('a token in the field', () => {
  it('goes in at the caret, which lands just after it', () => {
    const put = inserted('Dear ', at('Dear '), 'greeting', NAMES);

    expect(put.text).toBe(`Dear ${EDGE}Greeting${EDGE}`);
    expect(put.caret).toBe(put.text.length);
  });

  it('is taken whole by one Backspace', () => {
    const was = `Dear ${tokenText('greeting', NAMES)}`;
    const one = keepWhole(was, was.slice(0, -1), NAMES, true);

    expect(one).toEqual({ text: 'Dear ', caret: 5 });
  });

  it('between two tokens loses the one before the caret', () => {
    const two = `${tokenText('event', NAMES)}${tokenText('date', NAMES)}`;
    const mid = tokenText('event', NAMES).length;
    const next = two.slice(0, mid - 1) + two.slice(mid);

    expect(keepWhole(two, next, NAMES, true).text).toBe(tokenText('date', NAMES));
  });
});

describe('what is sent', () => {
  it('sends typed braces as typed and only Insert makes a token', () => {
    expect(fieldSegments('Hi {Greeting}', NAMES)).toEqual([
      { kind: 'text', text: 'Hi {Greeting}' },
    ]);
    expect(holdsBraces('Hi {Greeting}', NAMES)).toBe(true);
    expect(fieldWire('Hi {Greeting}', NAMES)).toBe('Hi {Greeting}');
  });

  it('sends a message with no token exactly as written', () => {
    expect(fieldWire('Doors at 6.', NAMES)).toBe('Doors at 6.');
  });

  it('sends the web’s wire for an inserted token, and reads it back', () => {
    const text = `Dear ${tokenText('greeting', NAMES)},`;
    const wire = fieldWire(text, NAMES);

    expect(wire).toBe(`Dear ${TOKEN_OPEN}greeting${TOKEN_CLOSE},`);
    expect(fieldOfWire(wire, NAMES)).toBe(text);
  });

  it('keeps braces around an inserted token out of the braces warning', () => {
    expect(holdsBraces(tokenText('event', NAMES), NAMES)).toBe(false);
  });
});

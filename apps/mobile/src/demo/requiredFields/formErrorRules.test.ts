import { describe, expect, it } from 'vitest';

import {
  afterChange,
  afterLeave,
  firstRefused,
  serverTakesFocus,
  shownCheck,
  type ShownErrors,
} from './formErrorRules.ts';

const NAME = { kind: 'required', line: 'Give the event a name.' } as const;
const TYPE = { kind: 'required', line: 'Choose what kind of event it is.' } as const;
const SHAPE = { kind: 'format', line: 'That does not look like an email address.' } as const;
const SERVER = { kind: 'server', line: 'That is not a mobile number for United Kingdom.' } as const;

describe('a required error', () => {
  const refused: ShownErrors = { name: NAME, type: TYPE };

  it('clears as soon as the value passes, and leaves the other field refused', () => {
    expect(afterChange(refused, 'name', true)).toEqual({ type: TYPE });
  });

  it('stays while the value is still missing', () => {
    expect(afterChange(refused, 'name', false)).toBe(refused);
  });

  it('stays when the field is left empty', () => {
    expect(afterLeave(refused, 'name', null)).toBe(refused);
  });

  it('does not come back on a change once cleared, only at the next submit', () => {
    expect(afterChange({ type: TYPE }, 'name', false)).toEqual({ type: TYPE });
  });
});

describe('a format error', () => {
  const refused: ShownErrors = { email: SHAPE };

  it('stays in place while the value is edited', () => {
    expect(afterChange(refused, 'email', true)).toBe(refused);
  });

  it('shows the current message on leaving with a wrong value', () => {
    const now = afterLeave({}, 'email', 'Check it has an @ and a domain.');

    expect(now.email).toEqual({ kind: 'format', line: 'Check it has an @ and a domain.' });
  });

  it('clears on leaving with a valid or empty value', () => {
    expect(afterLeave(refused, 'email', null)).toEqual({});
  });
});

describe('a server error', () => {
  const refused: ShownErrors = { mobile: SERVER };

  it('clears on the first change to its field', () => {
    expect(afterChange(refused, 'mobile', true)).toEqual({});
  });

  it('stays on leaving the field unchanged, or on editing another', () => {
    expect(afterLeave(refused, 'mobile', null)).toBe(refused);
    expect(afterChange(refused, 'greetAs', true)).toBe(refused);
  });

  it('takes focus unless the host moved it while the request was out', () => {
    expect(serverTakesFocus(null, null)).toBe(true);
    expect(serverTakesFocus('mobile', 'mobile')).toBe(true);
    expect(serverTakesFocus('mobile', 'greetAs')).toBe(false);
  });
});

describe('the first refused field', () => {
  it('follows the order the form shows its fields', () => {
    const order = ['name', 'type', 'starts'];

    expect(firstRefused(order, { type: TYPE, name: NAME })).toBe('name');
    expect(firstRefused(order, { type: TYPE })).toBe('type');
    expect(firstRefused(order, {})).toBeNull();
  });

  it('counts as missing only the fields still showing a required error, and names the rest after them', () => {
    const label = (key: string) => key.toUpperCase();

    expect(shownCheck(['name', 'type', 'email'], { email: SHAPE, type: TYPE }, label)).toEqual({
      missing: ['TYPE'],
      others: ['EMAIL'],
    });
  });
});

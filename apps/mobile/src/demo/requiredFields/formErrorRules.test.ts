import { describe, expect, it } from 'vitest';

import {
  afterChange,
  afterLeave,
  firstRefused,
  footInForm,
  offsetShowingRefused,
  refusalStands,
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

describe('a server refusal that comes back late', () => {
  it('stands only for the value that was sent', () => {
    expect(refusalStands('01632 960000', '01632 960000 ')).toBe(true);
    expect(refusalStands('01632 960000', '07700 900123')).toBe(false);
  });
});

describe('where a refusal scrolls to', () => {
  const summary = { contentY: 20, height: 70 };
  const type = { contentY: 230, height: 100, offset: 900, shown: 600, margin: 16 };

  it('shows the summary with the field when pressed from below and both fit', () => {
    expect(offsetShowingRefused(type, summary)).toBe(4);
  });

  it('shows the summary with the field when the field is below the sight', () => {
    const to = offsetShowingRefused({ ...type, contentY: 510, offset: 0 }, summary);
    expect(to).toBe(15);
  });

  it('shows the field alone when the two cannot fit', () => {
    const ends = { ...type, contentY: 1100, offset: 1500 };
    expect(offsetShowingRefused(ends, summary)).toBe(1084);
  });

  it('holds the scroll when the whole field already shows, the summary in sight or not', () => {
    expect(offsetShowingRefused({ ...type, offset: 200 }, summary)).toBeNull();
    expect(offsetShowingRefused({ ...type, offset: 0 }, summary)).toBeNull();
  });

  it('shows the box and error of a field taller than the sight, not its label alone', () => {
    const tall = { ...type, height: 320, shown: 246 };
    expect(offsetShowingRefused(tall, summary)).toBe(230 + 320 + 16 - 246);
  });
});

describe('the footer at accessibility text sizes', () => {
  it('leaves the keys for the form only while they are up', () => {
    expect(footInForm(true, 3.1)).toBe(true);
    expect(footInForm(false, 3.1)).toBe(false);
    expect(footInForm(true, 1.35)).toBe(false);
  });
});

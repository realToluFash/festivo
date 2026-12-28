import { describe, expect, it } from 'vitest';

import {
  alreadyMember,
  holdsRole,
  inviteProblem,
  inviteProblemOnChange,
  inviteProblemOnLeave,
  LUCIA,
  MARTA,
  PRIYA,
  samplePeople,
} from './members.ts';
import { emailLine, emailLineOnLeave, lineAfterTyping, withLine } from './rules.ts';

const BLANK = emailLine('') ?? '';
const SHAPE = emailLine('folake@') ?? '';

describe('Sign in after a refused submit', () => {
  it('clears a required line as soon as something is typed', () => {
    expect(lineAfterTyping(BLANK, 'f')).toBeUndefined();
    expect(lineAfterTyping('Enter your password.', 'x')).toBeUndefined();
  });

  it('keeps a required line while the field is still empty', () => {
    expect(lineAfterTyping(BLANK, '  ')).toBe(BLANK);
  });

  it('keeps a shape line while the address is edited', () => {
    expect(lineAfterTyping(SHAPE, 'folake@ire')).toBe(SHAPE);
  });

  it('rechecks the shape on leaving Email', () => {
    expect(emailLineOnLeave(SHAPE, 'folake@ire.events')).toBeUndefined();
    expect(emailLineOnLeave(SHAPE, '')).toBeUndefined();
    expect(emailLineOnLeave(undefined, 'folake@')).toBe(SHAPE);
    expect(emailLineOnLeave(BLANK, '')).toBe(BLANK);
  });

  it('drops a cleared line and keeps the other', () => {
    expect(withLine({ email: BLANK, password: 'p' }, 'email', undefined)).toEqual({
      password: 'p',
    });
  });
});

describe('Invite somebody', () => {
  const blank = inviteProblem('');
  const shape = inviteProblem('chidi.okafor');

  it('clears Enter their email address on typing, and keeps a shape problem', () => {
    expect(inviteProblemOnChange('c', blank)).toBeNull();
    expect(inviteProblemOnChange('chidi.okafor@', shape)).toBe(shape);
  });

  it('rechecks the shape on leaving Email', () => {
    expect(inviteProblemOnLeave('chidi.okafor@gmail.com', shape)).toBeNull();
    expect(inviteProblemOnLeave('chidi', null)).toBe(shape);
    expect(inviteProblemOnLeave('', shape)).toBeNull();
    expect(inviteProblemOnLeave('', blank)).toBe(blank);
  });

  it('names the address and the organisation in the server refusal', () => {
    expect(alreadyMember('priya@ire.events')).toMatch(/^priya@ire\.events is already a member of /);
  });

  it('refuses only a membership that holds a role, as the API does', () => {
    const people = samplePeople();
    expect(holdsRole(people, ` ${PRIYA.toUpperCase()} `)).toBe(true);
    expect(holdsRole(people, MARTA)).toBe(true);
    expect(holdsRole(people, LUCIA)).toBe(false);
    expect(holdsRole(people, 'daniel.kim@ire.events')).toBe(false);
    expect(holdsRole(people, 'chidi.okafor@gmail.com')).toBe(false);
  });
});

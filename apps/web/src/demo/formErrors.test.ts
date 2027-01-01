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
import { emailProblemOnLeave, problemAfterTyping, signInProblems } from './rules.ts';

describe('Sign in after a refused submit', () => {
  it('says why each field is refused', () => {
    expect(signInProblems('', '')).toEqual({ email: 'blank', password: 'blank' });
    expect(signInProblems('folake@', 'x')).toEqual({ email: 'shape' });
    expect(signInProblems('folake@ire.events', 'x')).toEqual({});
  });

  it('clears a required line as soon as something is typed', () => {
    expect(problemAfterTyping('email', 'blank', 'f')).toBeUndefined();
    expect(problemAfterTyping('password', 'blank', 'x')).toBeUndefined();
  });

  it('counts a space as typed in Password, as the next submit does, and not in Email', () => {
    expect(problemAfterTyping('password', 'blank', ' ')).toBeUndefined();
    expect(signInProblems('folake@ire.events', ' ')).toEqual({});
    expect(problemAfterTyping('email', 'blank', ' ')).toBe('blank');
  });

  it('keeps a shape line while the address is edited', () => {
    expect(problemAfterTyping('email', 'shape', 'folake@ire')).toBe('shape');
  });

  it('rechecks the shape on leaving Email', () => {
    expect(emailProblemOnLeave('shape', 'folake@ire.events')).toBeUndefined();
    expect(emailProblemOnLeave('shape', '')).toBeUndefined();
    expect(emailProblemOnLeave(undefined, 'folake@')).toBe('shape');
    expect(emailProblemOnLeave('blank', '')).toBe('blank');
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

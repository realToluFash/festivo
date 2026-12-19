import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { answered, left, tapped, triedAgain } from './leadsCheck.ts';

describe('Leave and Remove check what the person leads before their Ask (sc-120407)', () => {
  it('checks on the first tap and ignores a second while it checks', () => {
    expect(tapped('idle')).toBe('checking');
    expect(tapped('checking')).toBe('checking');
    expect(tapped('notLoaded')).toBe('notLoaded');
  });

  it('opens the Ask whole only once the list is in', () => {
    expect(answered('checking', true)).toEqual({ check: 'idle', opens: true });
    expect(answered('checking', false)).toEqual({ check: 'notLoaded', opens: false });
  });

  it('opens nothing for a check that no longer runs', () => {
    expect(answered('idle', true)).toEqual({ check: 'idle', opens: false });
    expect(answered(left('checking'), true)).toEqual({ check: 'idle', opens: false });
    expect(answered(left('checking'), false)).toEqual({ check: 'idle', opens: false });
  });

  it('makes Try again the first tap again, never the Ask growing in place', () => {
    expect(triedAgain('notLoaded')).toBe('checking');
    expect(triedAgain('idle')).toBe('idle');
    expect(answered(triedAgain('notLoaded'), true)).toEqual({ check: 'idle', opens: true });
  });

  it('leaves a failed Ask open when the person goes nowhere', () => {
    expect(left('notLoaded')).toBe('notLoaded');
    expect(left('idle')).toBe('idle');
  });
});

describe('the opener checks on its own row and the Ask has no checking of its own (sc-120407)', () => {
  const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
  const handover = read('Handover.tsx');
  const ask = handover.slice(
    handover.indexOf('export function HandoverAsk'),
    handover.indexOf('export function NotLoadedAsk'),
  );
  const notLoaded = handover.slice(
    handover.indexOf('export function NotLoadedAsk'),
    handover.indexOf('function Checking'),
  );
  const kit = read('SummaryRows.tsx');
  const action = kit.slice(
    kit.indexOf('export function TextAction'),
    kit.indexOf('export function Line'),
  );

  it('opens the handover Ask only on a list that is in', () => {
    expect(ask).toMatch(/^\s*work: Work;$/mu);
    expect(ask).not.toMatch(/<Checking|onRetry|notLoaded/u);
    expect(read('LeaveHandover.tsx')).toMatch(/\{work != null && \(\s*<HandoverAsk/u);
    expect(read('MemberHandover.tsx')).toMatch(/\{loaded != null && \(\s*<HandoverAsk/u);
  });

  it('puts Try again in the failed Ask’s body and only the way back in its row', () => {
    expect(notLoaded).toMatch(/body=\{[\s\S]*accessibilityRole="alert"[\s\S]*<TextAction/u);
    expect(notLoaded).toContain('confirm={null}');
    expect(notLoaded).toContain('onPress={onTryAgain}');
  });

  it('takes no tap and shows no press while the row checks, its words read out in the line’s place', () => {
    expect(action).toContain('onPress={off || busy ? undefined : onPress}');
    expect(action).toContain('pressed && !busy && styles.pressed');
    expect(action).toContain('{busy && <TurningMark side={14} />}');
    expect(action).toMatch(/<ReadOut words=\{checking\}/u);
  });

  it('checks from Leave, Remove and Hand over now before their Asks open', () => {
    const ownership = read('OrganisationOwnership.tsx');
    const person = read('MemberPerson.tsx');

    expect(ownership).toContain('else if (handsOver) leads.tap();');
    expect(ownership).toMatch(/step === 'leave' && leads\.check === 'checking'/u);
    expect(person).toContain('else removeLeads.tap();');
    expect(person).toContain('handLeads.tap();');
    expect(person).not.toMatch(/setRemoving\(true\);?\s*\n\s*\}/u);
  });

  it('fails the check unanswered at the band’s 20 s, never the reread under an open Ask (sc-191506)', () => {
    expect(handover).toMatch(
      /\(underAsk \? loading : answeredWithin\(loading, \(\) => new Error\('unanswered'\)\)\)/u,
    );
  });

  it('reads the list again in place under the Ask on the refusal', () => {
    for (const file of ['LeaveHandover.tsx', 'MemberHandover.tsx'])
      expect(read(file), file).toMatch(/setSending\('refused'\);\s*leads\.reread\(\);/u);
  });
});

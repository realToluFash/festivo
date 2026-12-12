import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { SAMPLE_NAME } from '../createOrg/CreateWalk.ts';
import {
  FOUNDED_LANDING,
  NAME_100,
  askedViewOf,
  TERMS_WORDS_PT,
  termsModeOf,
  termsNameOf,
  termsOf,
  termsSentence,
  termsUnits,
} from './terms.ts';

const APP = join(__dirname, '..', '..', '..');

function read(...path: string[]): string {
  return readFileSync(join(APP, ...path), 'utf8');
}

describe('the Terms line at founding (sc-150522)', () => {
  it('names the organisation, or reads your organisation while the name is blank', () => {
    expect(termsSentence('Lumen Feiras')).toBe(
      'By creating Lumen Feiras, you accept Soirely’s Terms for it, including their Data Processing Agreement.',
    );
    expect(termsSentence('  ')).toBe(
      'By creating your organisation, you accept Soirely’s Terms for it, including their Data Processing Agreement.',
    );
  });

  it('keeps a 100-character name whole', () => {
    expect([...NAME_100].length).toBe(100);
    expect(termsSentence(NAME_100).includes(NAME_100)).toBe(true);
  });

  it('has a Portuguese proposal for the board, settled by the linguist', () => {
    expect(termsSentence('', TERMS_WORDS_PT)).toBe(
      'Ao criar a sua organização, aceita os Termos da Soirely para ela, incluindo o seu Acordo de Tratamento de Dados.',
    );
  });

  it('sets the line as sibling units that keep the name’s comma on its line, and read as the sentence', () => {
    const units = termsUnits('Lumen Feiras');

    expect(units.map((unit) => unit.map((piece) => piece.text).join('')).join('')).toBe(
      termsSentence('Lumen Feiras'),
    );
    expect(units[3]).toEqual([
      { text: 'Feiras', ink: 'name' },
      { text: ', ', ink: 'plain' },
    ]);
    expect(units.find((unit) => unit.some((piece) => piece.ink === 'terms'))).toEqual([
      { text: 'Terms', ink: 'terms' },
      { text: ' ', ink: 'plain' },
    ]);
    expect(termsUnits('').some((unit) => unit.some((piece) => piece.ink === 'name'))).toBe(false);
  });

  it('reads ?terms= as the line, the long name, or none while unpublished', () => {
    expect(termsModeOf('line')).toBe('line');
    expect(termsModeOf('long')).toBe('line');
    expect(termsModeOf('unpublished')).toBe('unpublished');
    expect(termsModeOf(undefined)).toBeNull();
    expect(termsNameOf('long')).toBe(NAME_100);
    expect(termsOf('line')).toEqual({ mode: 'line', name: SAMPLE_NAME });
    expect(termsOf(undefined)).toBeNull();
  });

  it('draws step 3 with the line over Create organisation, opening Terms as sc-29938 does', () => {
    const window = read('src', 'demo', 'termsAtFounding', 'TermsReadyWindow.tsx');
    const line = read('src', 'demo', 'termsAtFounding', 'TermsLine.tsx');

    expect(window.indexOf('{line}')).toBeLessThan(window.indexOf('{primary}'));
    expect(window).toMatch(/const line = shown && <TermsLine/u);
    expect(line).toMatch(/pathname: '\/demo\/legal-link', params: \{ doc: 'terms' \}/u);
    expect(line).toMatch(/accessibilityRole="link"/u);
    expect(line).not.toMatch(/Checkbox|checkbox/u);
  });

  it('turns the phone status bar dark again on coming back from Terms, and puts the page under it back only on closing', () => {
    const window = read('src', 'demo', 'termsAtFounding', 'TermsReadyWindow.tsx');

    expect(window).toMatch(
      /useFocusEffect\(\s*useCallback\(\(\) => \{\s*if \(phone\) setStatusBarStyle\('dark'\);\s*\}, \[phone\]\),/u,
    );
    expect(window).toMatch(
      /return \(\) => setStatusBarStyle\(statusBar\);\s*\}, \[phone, statusBar\]\);/u,
    );
  });

  it('puts the line over Continue on Your organisation, never naming it (pm, #153042), and none while unpublished', () => {
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');

    expect(step).toMatch(
      /\{lined && <TermsLine name="" testID="demo\.organisation\.terms" \/>\}\s*<PrimaryButton label="Continue"/u,
    );
    expect(step.match(/const lined = termsModeOf\(terms\) !== 'unpublished';/gu)).toHaveLength(2);
  });

  it('opens the founding fields once Start my own organisation instead withdraws the request, or at once for ?state=withdrawn (#154223)', () => {
    expect(askedViewOf('waiting', undefined)).toBe('waiting');
    expect(askedViewOf('waiting', {})).toBe('founding');
    expect(askedViewOf('withdrawn', undefined)).toBe('founding');
    expect(askedViewOf(undefined, {})).toBeNull();
    expect(askedViewOf('managed', {})).toBeNull();
  });

  it('swaps waiting for the fields inside one step, the heading taking the tap, as complete-profile.tsx does', () => {
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');

    expect(step).toMatch(/const asked = askedViewOf\(state, withdrawn\);/u);
    expect(step).toMatch(/<WaitingToJoin onWithdrawn=\{\(\) => setWithdrawn\(\{\}\)\} \/>/u);
    expect(step).toMatch(/setTimeout\(onWithdrawn, WAIT_MS\)/u);
    expect(step).toMatch(/<Heading title="Your organisation" answer=\{withdrawn\} \/>/u);
    expect(step.match(/<DemoScreen\b/gu)).toHaveLength(3);
  });

  it('lays the fields out as the product does after a withdrawn request: labels over them, the line over Save and continue under Country, landing on Today', () => {
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');
    const founding = step.slice(
      step.indexOf('function FoundOrganisation('),
      step.indexOf('function OwnOrganisation('),
    );

    expect(founding).toMatch(/<Field\s+label="Organisation name"/u);
    expect(founding.indexOf('<Field label="Country"')).toBeLessThan(founding.indexOf('<TermsLine'));
    expect(founding).not.toMatch(/foot=|InsideField/u);
    expect(founding).toMatch(
      /\{lined && <TermsLine name="" testID="demo\.organisation\.terms" \/>\}\s*<PrimaryButton\s+label=\{saving \? 'Saving…' : 'Save and continue'\}/u,
    );
    expect(founding).toMatch(/router\.replace\(FOUNDED_LANDING\)/u);
    expect(FOUNDED_LANDING).toBe('/demo/today');
  });
});

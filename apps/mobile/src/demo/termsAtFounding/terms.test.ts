import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { SAMPLE_NAME } from '../createOrg/CreateWalk.ts';
import {
  NAME_100,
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

  it('puts the line over Continue, or Save and continue after a withdrawn request (#154223), on Your organisation, never naming it (pm, #153042), and none while unpublished', () => {
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');

    expect(step).toMatch(
      /\{lined && <TermsLine name="" testID="demo\.organisation\.terms" \/>\}\s*<PrimaryButton\s+label=\{withdrawn != null \? 'Save and continue' : 'Continue'\}/u,
    );
    expect(step).toMatch(/const lined = termsModeOf\(terms\) !== 'unpublished';/u);
  });
});

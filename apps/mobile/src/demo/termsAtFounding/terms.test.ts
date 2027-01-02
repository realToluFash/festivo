import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { SAMPLE_NAME } from '../createOrg/CreateWalk.ts';
import {
  FOUNDED_LANDING,
  NAME_100,
  REFUSED_WORDS,
  REFUSED_WORDS_PT,
  askedViewOf,
  TERMS_WORDS_PT,
  termsAskOf,
  termsModeOf,
  termsPressed,
  termsRefusal,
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
    expect(window).toMatch(/const shown = accepting\.line;/u);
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
      /\{ask\.line && <TermsLine name="" testID="demo\.organisation\.terms" \/>\}\s*<PrimaryButton\s+label=\{refusing != null \? 'Saving…' : 'Continue'\}/u,
    );
    expect(step.match(/useState\(\(\) => termsAskOf\(termsModeOf\(terms\)\)\)/gu)).toHaveLength(2);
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
    const swap = step.slice(
      step.indexOf('function Ready('),
      step.indexOf('function WaitingToJoin('),
    );

    expect(swap.match(/<OrganisationStep\b/gu)).toHaveLength(1);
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
      /\{ask\.line && <TermsLine name="" testID="demo\.organisation\.terms" \/>\}\s*<PrimaryButton\s+label=\{saving \? 'Saving…' : 'Save and continue'\}/u,
    );
    expect(founding).toMatch(/router\.replace\(FOUNDED_LANDING\)/u);
    expect(FOUNDED_LANDING).toBe('/demo/today');
  });
});

describe('a press that did not accept the Terms in force (sc-158263)', () => {
  const plain = { line: true, told: false, refuses: false };

  it('reads ?terms=changed, missing and refused, keeping line, long and unpublished as they were', () => {
    expect(termsModeOf('changed')).toBe('changed');
    expect(termsModeOf('missing')).toBe('missing');
    expect(termsModeOf('refused')).toBe('refused');
    expect(termsModeOf('long')).toBe('line');
    expect(termsModeOf('other')).toBeNull();
    expect(termsOf('refused')).toEqual({ mode: 'refused', name: SAMPLE_NAME });
  });

  it('shows the line before the press unless unpublished or not loaded, and refuses only the first press of changed and missing', () => {
    expect(termsAskOf(null)).toEqual(plain);
    expect(termsAskOf('line')).toEqual(plain);
    expect(termsAskOf('unpublished')).toEqual({ line: false, told: false, refuses: false });
    expect(termsAskOf('changed')).toEqual({ line: true, told: false, refuses: true });
    expect(termsAskOf('missing')).toEqual({ line: false, told: false, refuses: true });
    expect(termsAskOf('refused')).toEqual({ line: true, told: true, refuses: false });
  });

  it('answers a refused press with the words over the line, even one not shown before, and founds on the next', () => {
    const refusal = termsRefusal(termsAskOf('missing'));

    expect(refusal).toEqual({ line: true, told: true, refuses: false });
    expect(termsRefusal(termsAskOf('changed'))).toEqual(refusal);
    expect(termsRefusal(refusal ?? plain)).toBeNull();
    expect(termsRefusal(termsAskOf('refused'))).toBeNull();
    expect(termsRefusal(termsAskOf('line'))).toBeNull();
    expect(termsRefusal(termsAskOf('unpublished'))).toBeNull();
  });

  it('keeps the words until the next press', () => {
    expect(termsPressed(termsAskOf('refused'))).toEqual(plain);
    expect(termsPressed(termsAskOf('missing'))).toEqual(termsAskOf('missing'));
  });

  it('takes the words away on every press of both Your organisation forms, before the fields are checked', () => {
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');

    for (const handler of ['found', 'next']) {
      const body = step.match(
        new RegExp(`function ${handler}\\(\\): void \\{([\\s\\S]*?)\\n  \\}`, 'u'),
      )?.[1];

      expect(body?.trimStart().startsWith('setAsk(termsPressed(ask));')).toBe(true);
      expect(body?.match(/termsPressed/gu)).toHaveLength(1);
    }
  });

  it('says nothing was created and asks to check the Terms, never as the failure says it', () => {
    expect(REFUSED_WORDS).toBe(
      'Nothing was created. Creating your organisation accepts Soirely’s Terms, so check them, then try again.',
    );
    expect(REFUSED_WORDS).not.toMatch(/did not work/u);
    expect(REFUSED_WORDS_PT).toBe(
      'Não foi criado nada. Ao criar a sua organização aceita os Termos da Soirely, por isso consulte-os e tente de novo.',
    );
    expect(`${REFUSED_WORDS}${REFUSED_WORDS_PT}`).not.toMatch(/—/u);
  });

  it('draws the words as an attention notice read out with each refusal', () => {
    const told = read('src', 'demo', 'termsAtFounding', 'TermsRefused.tsx');

    expect(told).toMatch(
      /<Notice tone="attention" mark="!" body=\{REFUSED_WORDS\} answer=\{answer\} \/>/u,
    );
  });

  it('sets the words 12 over the line in a foot whose own gap is less', () => {
    const told = read('src', 'demo', 'termsAtFounding', 'TermsRefused.tsx');
    const window = read('src', 'demo', 'termsAtFounding', 'TermsReadyWindow.tsx');

    expect(told).toMatch(/overXs: \{ marginBottom: tokens\.spaceLg - tokens\.spaceXs \}/u);
    expect(told).toMatch(/overSm: \{ marginBottom: tokens\.spaceLg - tokens\.spaceSm \}/u);
    expect(window).toMatch(/foot: \{\s*gap: tokens\.spaceSm,/u);
    expect(window).toMatch(/wideFoot: \{[^}]*gap: tokens\.spaceXl \}/u);
  });

  it('holds the name while Continue reads Saving…', () => {
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');
    const own = step.slice(step.indexOf('function OwnOrganisation('));

    expect(own).toMatch(/submitting=\{refusing != null\}\s*testID="demo\.organisation"/u);
  });

  it('puts the words over the line, the line over the button, on all three founding screens', () => {
    const window = read('src', 'demo', 'termsAtFounding', 'TermsReadyWindow.tsx');
    const step = read('app', 'demo', '(steps)', 'organisation.tsx');

    expect(window).toMatch(
      /\{told && <TermsRefused answer=\{refused\} gap="sm" \/>\}\s*\{line\}\s*\{primary\}/u,
    );
    expect(window).toMatch(
      /\{told && <TermsRefused answer=\{refused\} \/>\}\s*\{shown && <TermsLine name=\{walk\.name\} testID=\{LINE_ID\} flush \/>\}/u,
    );
    expect(
      step.match(
        /\{ask\.told && <TermsRefused answer=\{told\} gap="xs" \/>\}\s*\{ask\.line && <TermsLine name="" testID="demo\.organisation\.terms" \/>\}\s*<PrimaryButton/gu,
      ),
    ).toHaveLength(2);
  });
});

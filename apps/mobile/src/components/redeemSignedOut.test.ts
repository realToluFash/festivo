import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (...path: string[]) => readFileSync(join(...path), 'utf8');
const redeem = read('src', 'components', 'Redeem.tsx');
const route = read('app', 'd', 'index.tsx');
const locales = ['en', 'es', 'fr', 'pt'].map(
  (locale) =>
    JSON.parse(read('src', 'i18n', 'locales', `${locale}.json`)) as {
      redeem: { signedOut: string };
    },
);

const functionNames = () =>
  [...redeem.matchAll(/^function (\w+)\(/gmu)].flatMap((match) => match[1] ?? []);

function functionBody(name: string): string {
  const start = redeem.indexOf(`\nfunction ${name}(`);
  const next = redeem.slice(start + 1).search(/\n(?:export )?(?:async )?function \w+\(/u);
  return next === -1 ? redeem.slice(start) : redeem.slice(start, start + 1 + next);
}

describe('Sign out lands on an empty Enter a door code that says Signed out. (sc-4235)', () => {
  it('leaves "You’re in for…" for the first step, nothing filled in', () => {
    expect(redeem).toMatch(
      /setAccount\(null\);\s*go\(\{ kind: 'enter', typed: '', line: null, busy: false, signedOut: true \}\);/u,
    );
  });

  it('says Signed out. above the heading, read out without focus moving, until the next step', () => {
    expect(redeem).toMatch(
      /\{step\.signedOut === true && <SignedOutInView \/>\}\s*<Heading title=\{t\('redeem\.enterTitle'\)\} \/>/u,
    );
    expect(redeem).toMatch(/const words = t\('redeem\.signedOut'\);\s*useReadOut\(words\);/u);
    expect(redeem).toMatch(/busy: true, signedOut: false \}\)/u);
  });

  it('opens signed out from Sign out elsewhere in the app, by its link', () => {
    expect(route).toMatch(/<Redeem code="" signedOut=\{signedOut === '1'\} \/>/u);
  });

  it('uses the browser’s words in every locale', () => {
    expect(locales.map((locale) => locale.redeem.signedOut)).toEqual([
      'Signed out.',
      'Sesión cerrada.',
      'Session fermée.',
      'Sessão encerrada.',
    ]);
  });
});

describe('Sign out on Join as {name} stays on that code (sc-108230)', () => {
  const joinAs = redeem.slice(redeem.indexOf("case 'event':"), redeem.indexOf("case 'member':"));
  const eventStep = redeem.slice(redeem.indexOf('function EventStep('));

  it('lands on the same code’s name-and-number step, nothing typed kept, saying Signed out., for any account', () => {
    expect(joinAs).toMatch(
      /onSignedOut=\{\(\) => \{\s*setAccount\(null\);\s*go\(\{ kind: 'event', code: step\.code, opened: step\.opened, signedOut: true \}\);\s*\}\}/u,
    );
    expect(joinAs).not.toMatch(/hasPassword|kind: 'enter'/u);
  });

  it('says Signed out. above the event tile, read out without focus moving, and asks the name first', () => {
    expect(eventStep).toMatch(
      /\{step\.signedOut === true && !signedIn && <SignedOutLine ref=\{status\} \/>\}\s*<EventTile id=\{event\.id\} \/>/u,
    );
    expect(eventStep).toMatch(/autoFocus=\{step\.typed == null\}/u);
  });

  it('drops Signed out. once the phone code is sent, and coming back from it', () => {
    expect(redeem).toMatch(
      /go\(\{ kind: 'event', code: step\.code, opened: step\.opened, typed: step\.typed \}\)/u,
    );
  });

  it('keeps Signed out. in view with the focused field, on this step and on Enter a door code (ux #108226)', () => {
    expect(eventStep).toMatch(/name: nameBlock, number: numberBlock, status \}/u);
    expect(functionBody('SignedOutInView')).toMatch(
      /useStatusInView\(status, true\);\s*return <SignedOutLine ref=\{status\} \/>;/u,
    );
  });

  it('calls useStatusInView only below a StepScreen, where its scroll is provided (sc-29069)', () => {
    const callers = functionNames().filter((name) =>
      functionBody(name).includes('useStatusInView('),
    );
    expect(callers).toEqual(['SignedOutInView']);
    expect(functionBody('SignedOutInView')).not.toMatch(/<StepScreen/u);
    const enterStep = functionBody('EnterStep');
    const children = enterStep.slice(enterStep.indexOf('>\n      {step.signedOut'));
    expect(children).toMatch(/<SignedOutInView \/>[\s\S]*<\/StepScreen>/u);
  });
});

import { describe, expect, it } from 'vitest';

import { LANGUAGES, type Say, speechIn } from '../addingGuests/addingGuestsWords.ts';
import {
  SETTLED,
  addedLine,
  companionNameLabel,
  discardLine,
  formSays,
  problemLine,
  removedLine,
  toFixWords,
} from './guestFormWords.ts';

const inEach = (say: (t: Say) => string) => LANGUAGES.map((language) => say(speechIn(language).t));
const base = (key: string) => key.replace(/_(?:one|many|other)$/u, '');
const { t } = speechIn('en');

describe('the words of the form', () => {
  it('has the same settled lines in Spanish, French and Portuguese', () => {
    const keys = Object.keys(SETTLED.es).sort();

    expect(Object.keys(SETTLED.fr).sort()).toEqual(keys);
    expect(Object.keys(SETTLED.pt).sort()).toEqual(keys);
    for (const key of keys) expect(Object.keys(SETTLED.en).map(base)).toContain(base(key));
  });

  it('reads English where nothing is settled, and never a key', () => {
    for (const key of Object.keys(SETTLED.en))
      for (const words of inEach((say) =>
        say(`form.${base(key)}`, {
          count: 2,
          nth: 2,
          name: 'Ada',
          fields: 'Email',
        }),
      ))
        expect(words).not.toMatch(/^form\.|\{\{/u);
    expect(inEach((say) => formSays(say, 'retrySave'))).toEqual(Array(4).fill('Retry save'));
  });

  it('counts every companion, and names the guest alone when there is none', () => {
    const name = 'Dr. Ada Okafor';

    expect(inEach((say) => addedLine(say, name, 0))).toEqual([
      'Dr. Ada Okafor added.',
      'Se ha añadido a Dr. Ada Okafor.',
      'Dr. Ada Okafor est maintenant sur la liste.',
      'Dr. Ada Okafor está agora na lista.',
    ]);
    expect(inEach((say) => addedLine(say, name, 1))).toEqual([
      'Added Dr. Ada Okafor and 1 companion.',
      'Se ha añadido a Dr. Ada Okafor y a 1 acompañante.',
      'Vous avez ajouté Dr. Ada Okafor et 1 accompagnant.',
      'Adicionou Dr. Ada Okafor e 1 acompanhante.',
    ]);
    expect(inEach((say) => addedLine(say, name, 10))).toEqual([
      'Added Dr. Ada Okafor and 10 companions.',
      'Se ha añadido a Dr. Ada Okafor y a 10 acompañantes.',
      'Vous avez ajouté Dr. Ada Okafor et 10 accompagnants.',
      'Adicionou Dr. Ada Okafor e 10 acompanhantes.',
    ]);
  });

  it('says the full name, with its title, wherever a save is waited for or asked about', () => {
    const name = 'Dr. Ada Okafor';

    for (const key of ['checking', 'retrying', 'unknownTitle', 'leaveLine'] as const)
      expect(formSays(t, key, { name })).toContain(` ${name}`);
  });

  it('names a companion removed with their title, or says Companion', () => {
    expect(inEach((say) => removedLine(say, ' Chief Bola Ojo '))).toEqual([
      'Chief Bola Ojo removed.',
      'Se ha quitado a Chief Bola Ojo.',
      'Vous avez retiré Chief Bola Ojo.',
      'Removeu Chief Bola Ojo.',
    ]);
    expect(removedLine(t, '  ')).toBe('Companion removed.');
  });

  it('labels a companion’s name with no "1 of 3"', () => {
    expect(inEach(companionNameLabel)).toEqual([
      'Companion’s full name',
      'Nombre completo del acompañante',
      'Nom complet de l’accompagnant',
      'Nome completo do acompanhante',
    ]);
  });

  it('splits the fields to fix into the notice’s two lines, for one and for several', () => {
    const inBoth = (count: number) =>
      LANGUAGES.map((language) => toFixWords(speechIn(language).t, count));

    expect(inBoth(1)).toEqual([
      { title: 'One field needs fixing', body: 'Nothing was saved.' },
      { title: 'Hay un campo que corregir', body: 'No se ha guardado nada.' },
      { title: 'Un champ est à corriger', body: 'Rien n’a été enregistré.' },
      { title: 'Há um campo a corrigir', body: 'Não foi guardado nada.' },
    ]);
    expect(inBoth(2)).toEqual([
      { title: '2 fields need fixing', body: 'Nothing was saved.' },
      { title: 'Hay 2 campos que corregir', body: 'No se ha guardado nada.' },
      { title: '2 champs sont à corriger', body: 'Rien n’a été enregistré.' },
      { title: 'Há 2 campos a corrigir', body: 'Não foi guardado nada.' },
    ]);
  });

  it('asks about a guest with no name without a gap where the name would be', () => {
    expect(discardLine(t, 'Ada')).toBe('Your changes to Ada have not been saved.');
    expect(discardLine(t, ' ')).toBe('What you changed here is not saved.');
  });

  it('has a line for every refusal', () => {
    const problems = [
      'blank',
      'tooLong',
      'greetAsTooLong',
      'emailShape',
      'noCountry',
      'phoneTooShort',
      'phoneTooLong',
    ] as const;

    for (const problem of problems)
      for (const line of inEach((say) => problemLine(say, problem, 'Ghana')))
        expect(line).not.toMatch(/^\w+\.\w+$|\{\{/u);
    expect(problemLine(t, { refused: 'As the API says it.' }, '')).toBe('As the API says it.');
  });
});

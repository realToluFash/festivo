import { describe, expect, it } from 'vitest';

import { LANGUAGES, type Say, speechIn, story } from '../addingGuests/addingGuestsWords.ts';
import {
  SETTLED,
  addedLine,
  companionNameLabel,
  discardLine,
  formSays,
  problemLine,
  removedLine,
  sentLine,
  toFixWords,
} from './guestFormWords.ts';

const inEach = (say: (t: Say) => string) => LANGUAGES.map((language) => say(speechIn(language).t));
const base = (key: string) => key.replace(/_(?:one|many|other)$/u, '');
const { t } = speechIn('en');

describe('the words of the form', () => {
  it('has every line in all four languages, with the third plural outside English', () => {
    const inEnglish = Object.keys(SETTLED.en);
    const counted = inEnglish.filter((key) => key.endsWith('_other'));
    const keys = [...inEnglish, ...counted.map((key) => `${base(key)}_many`)].sort();

    for (const language of ['es', 'fr', 'pt'] as const)
      expect(
        Object.keys(SETTLED[language])
          .filter((key) => !key.includes('_today'))
          .sort(),
      ).toEqual(keys);
  });

  it('fills every line, and never reads a key', () => {
    for (const key of Object.keys(SETTLED.en))
      for (const words of inEach((say) =>
        say(`form.${base(key)}`, {
          count: 2,
          nth: 2,
          name: 'Ada',
          when: 'at 09:32',
          field: 'Email',
          fields: ['Email'],
        }),
      ))
        expect(words).not.toMatch(/^form\.|\{\{/u);
    expect(inEach((say) => formSays(say, 'retrySave'))).toEqual([
      'Retry save',
      'Volver a guardar',
      'Réessayer',
      'Voltar a guardar',
    ]);
    expect(inEach((say) => formSays(say, 'retrySaid'))).toEqual([
      'Retry save',
      'Volver a guardar',
      'Réessayer l’enregistrement',
      'Voltar a guardar',
    ]);
  });

  it('says what a save was with nobody named, and that it was not made', () => {
    const line = (companions: number) =>
      inEach((say) => {
        const [day, time] = ['today', '01:05'] as const;
        const when = story(say, 'whenToday', { time });

        return sentLine(say, { name: null, companions, day, time, when });
      }).map((words) => words.replaceAll(/[\u00a0\u202f]/gu, ' '));

    expect([0, 1, 2, 1_000_000].map(line)).toEqual([
      [
        'Add guest · No companions · Sent at 01:05',
        'Añadir invitado · Sin acompañantes · Envío a las 01:05',
        'Ajouter un invité · Sans accompagnant · Envoi à 01:05',
        'Adicionar convidado · Sem acompanhantes · Hora de envio: 01:05',
      ],
      [
        'Add guest · 1 companion · Sent at 01:05',
        'Añadir invitado · 1 acompañante · Envío a las 01:05',
        'Ajouter un invité · 1 accompagnant · Envoi à 01:05',
        'Adicionar convidado · 1 acompanhante · Hora de envio: 01:05',
      ],
      [
        'Add guest · 2 companions · Sent at 01:05',
        'Añadir invitado · 2 acompañantes · Envío a las 01:05',
        'Ajouter un invité · 2 accompagnants · Envoi à 01:05',
        'Adicionar convidado · 2 acompanhantes · Hora de envio: 01:05',
      ],
      [
        'Add guest · 1,000,000 companions · Sent at 01:05',
        'Añadir invitado · 1.000.000 de acompañantes · Envío a las 01:05',
        'Ajouter un invité · 1 000 000 d’accompagnants · Envoi à 01:05',
        'Adicionar convidado · 1 000 000 de acompanhantes · Hora de envio: 01:05',
      ],
    ]);
    expect(
      inEach((say) =>
        [formSays(say, 'namelessNotAdded'), formSays(say, 'namelessNothingSaved')].join(' '),
      ),
    ).toEqual([
      'The guest was not added. Nothing was saved.',
      'No se ha añadido a nadie. No se ha guardado nada.',
      'L’ajout n’a pas abouti. Rien n’a été enregistré.',
      'Não foi adicionado ninguém. Nada foi guardado.',
    ]);
  });

  it('counts what is missing in each language’s plurals, a million too', () => {
    const missing = (count: number) => inEach((say) => formSays(say, 'missing', { count }));

    expect(missing(1)).toEqual([
      '1 required field is missing',
      'Falta 1 campo obligatorio',
      'Il manque 1 champ obligatoire',
      'Falta preencher 1 campo obrigatório',
    ]);
    expect(missing(2)).toEqual([
      '2 required fields are missing',
      'Faltan 2 campos obligatorios',
      'Il manque 2 champs obligatoires',
      'Falta preencher 2 campos obrigatórios',
    ]);
    for (const words of missing(1_000_000)) expect(words).toMatch(/^\D+1\D000\D000 |^1,000,000 /u);
  });

  it('lists the other fields to fix as each language lists things', () => {
    const fields = ['A', 'B', 'C › D'];

    expect(inEach((say) => formSays(say, 'alsoFix', { fields }))).toEqual([
      'Also fix: A, B and C › D.',
      'Corrija también: A, B y C › D.',
      'Corrigez aussi\u00a0: A, B et C › D.',
      'Corrija também: A, B e C › D.',
    ]);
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

import { createInstance, type TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { termsAddress, termsPieces, termsSpoken, termsUnits } from './termsLine.ts';

let t: TFunction;

beforeAll(async () => {
  const i18n = createInstance();
  await i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
  t = i18n.t;
});

const NAME_100 =
  'Lumen Feiras, Congressos e Celebrações de Lisboa, do Porto e do Algarve para Empresas e Famílias Lda';

describe('termsPieces', () => {
  it('names the organisation in ink and sets Terms apart on Ready to create it?', () => {
    expect(termsPieces(t, 'Ìrè Events')).toEqual([
      { text: 'By creating ', ink: 'plain' },
      { text: 'Ìrè Events', ink: 'name' },
      { text: ', you accept Soirely’s ', ink: 'plain' },
      { text: 'Terms', ink: 'terms' },
      { text: ' for it, including their Data Processing Agreement.', ink: 'plain' },
    ]);
  });

  it('reads your organisation on the sign-up step, which never names it', () => {
    expect(termsSpoken(termsPieces(t, null))).toBe(
      'By creating your organisation, you accept Soirely’s Terms for it, including their Data Processing Agreement.',
    );
  });

  it('keeps a name that looks like the sentence’s own slots as typed', () => {
    expect(termsSpoken(termsPieces(t, '{{terms}} & <b>Co</b>'))).toBe(
      'By creating {{terms}} & <b>Co</b>, you accept Soirely’s Terms for it, including their Data Processing Agreement.',
    );
  });
});

describe('termsUnits', () => {
  it('wraps a 100-character name word by word, every letter kept, a comma never starting a line', () => {
    const units = termsUnits(termsPieces(t, NAME_100));

    expect(
      units
        .flat()
        .map((piece) => piece.text)
        .join(''),
    ).toBe(termsSpoken(termsPieces(t, NAME_100)));
    expect(units.every((unit) => !/^[,.]/u.test(unit[0]?.text ?? ''))).toBe(true);
    expect(units.find((unit) => unit.some((piece) => piece.text.startsWith('Lda')))).toEqual([
      { text: 'Lda', ink: 'name' },
      { text: ', ', ink: 'plain' },
    ]);
  });
});

it('opens the web’s /terms in the app’s language', () => {
  expect(termsAddress('https://app.soirely.com', 'pt')).toBe(
    'https://app.soirely.com/terms?lang=pt',
  );
});

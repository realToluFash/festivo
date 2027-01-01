import type { SwatchName } from './coverChoiceRules.ts';

/** sc-206890's Cover colour picker, by CC-04. `needsPhoto` and `defaultTakesPhoto` are put to the linguist after the rest. */
export const COLOUR_WORDS = {
  en: {
    useAs: 'Use as the cover',
    optionDefault: 'Default',
    colour: 'Colour',
    violet: 'Violet',
    cobalt: 'Cobalt',
    forest: 'Forest',
    berry: 'Berry',
    terracotta: 'Terracotta',
    charcoal: 'Charcoal',
    noColour: 'No colour chosen yet',
    needsSwatch: 'Choose a colour to save it.',
    needsPhoto: 'Upload a photo to save it.',
    colourTakesPhoto: 'Saving a colour removes the photo and its description.',
    defaultTakesPhoto: 'Saving the default removes the photo and its description.',
    savedColour: 'Cover saved · Colour · {{colour}}',
    rowColour: 'Colour · {{colour}}',
  },
  es: {
    useAs: 'Usar como portada',
    optionDefault: 'Predeterminada',
    colour: 'Color',
    violet: 'Violeta',
    cobalt: 'Cobalto',
    forest: 'Verde bosque',
    berry: 'Frutos rojos',
    terracotta: 'Terracota',
    charcoal: 'Gris carbón',
    noColour: 'Aún no se ha elegido un color',
    needsSwatch: 'Elija un color para poder guardar.',
    needsPhoto: 'Suba una foto para poder guardar.',
    colourTakesPhoto: 'Al guardar un color, se quitarán la foto y su descripción.',
    defaultTakesPhoto:
      'Al guardar la portada predeterminada, se quitarán la foto y su descripción.',
    savedColour: 'Portada guardada · Color · {{colour}}',
    rowColour: 'Color · {{colour}}',
  },
  fr: {
    useAs: 'Utiliser comme image de couverture',
    optionDefault: 'Par défaut',
    colour: 'Couleur',
    violet: 'Violet',
    cobalt: 'Cobalt',
    forest: 'Vert forêt',
    berry: 'Fruits rouges',
    terracotta: 'Terre cuite',
    charcoal: 'Anthracite',
    noColour: 'Aucune couleur sélectionnée',
    needsSwatch: 'Choisissez une couleur pour pouvoir enregistrer.',
    needsPhoto: 'Importez une photo pour pouvoir enregistrer.',
    colourTakesPhoto: 'En enregistrant une couleur, vous retirez la photo et sa description.',
    defaultTakesPhoto:
      'En enregistrant la couverture par défaut, vous retirez la photo et sa description.',
    savedColour: 'Image de couverture enregistrée · Couleur · {{colour}}',
    rowColour: 'Couleur · {{colour}}',
  },
  pt: {
    useAs: 'Usar como capa',
    optionDefault: 'Predefinida',
    colour: 'Cor',
    violet: 'Violeta',
    cobalt: 'Cobalto',
    forest: 'Verde-floresta',
    berry: 'Frutos vermelhos',
    terracotta: 'Terracota',
    charcoal: 'Cinzento-carvão',
    noColour: 'Ainda sem cor',
    needsSwatch: 'Escolha uma cor para poder guardar.',
    needsPhoto: 'Carregue uma fotografia para poder guardar.',
    colourTakesPhoto: 'Ao guardar uma cor, a fotografia e a descrição são removidas.',
    defaultTakesPhoto: 'Ao guardar a capa predefinida, a fotografia e a descrição são removidas.',
    savedColour: 'Capa guardada · Cor · {{colour}}',
    rowColour: 'Cor · {{colour}}',
  },
} as const;

export type ColourWords = Readonly<Record<keyof (typeof COLOUR_WORDS)['en'], string>>;

/** A whole message with the swatch's own name in it, in the message's language. */
export function withColour(
  words: ColourWords,
  message: 'savedColour' | 'rowColour',
  swatch: SwatchName,
): string {
  return words[message].replace('{{colour}}', words[swatch]);
}

import { useLocalSearchParams } from 'expo-router';

import { TilesSizeScreen } from '../../src/demo/tilesSize/TilesSizeScreen.tsx';
import {
  TILES_CHOSEN,
  TILES_COUNTS,
  TILES_LANGUAGES,
  TILES_SIZES,
  TILES_WIDTHS,
  tilesKeyOf,
} from '../../src/demo/tilesSize/tilesSizeRules.ts';

export default function DemoTilesSize() {
  const { width, size, lang, chosen, count } = useLocalSearchParams<{
    width?: string;
    size?: string;
    lang?: string;
    chosen?: string;
    count?: string;
  }>();
  const start = {
    width: tilesKeyOf(TILES_WIDTHS, width, 'narrow'),
    size: tilesKeyOf(TILES_SIZES, size, 'android200'),
    language: tilesKeyOf(TILES_LANGUAGES, lang, 'pt'),
    chosen: tilesKeyOf(TILES_CHOSEN, chosen, 'none'),
    count: tilesKeyOf(TILES_COUNTS, count, 'one'),
  };

  return <TilesSizeScreen key={JSON.stringify(start)} start={start} />;
}

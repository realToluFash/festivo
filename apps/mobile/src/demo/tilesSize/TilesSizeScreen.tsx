import { numberFormat } from '@soirely/domain';
import { useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { wordsIn } from '../../layout/textSize.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import { Choices } from '../focusedHeader/FocusedHeaderScreen.tsx';
import { frameTitleCap } from '../frameTitleCap.ts';
import {
  TILE,
  TILE_FIGURES,
  TILES_CHOSEN,
  TILES_COUNTS,
  TILES_LANGUAGES,
  TILES_SIZES,
  TILES_WIDTHS,
  type TileFigures,
  type TileWidest,
  type TilesChosen,
  type TilesCount,
  type TilesLanguage,
  type TilesSize,
  type TilesWidth,
  tileSizes,
  tileStarts,
  tilesScale,
  tilesStacked,
  tilesWidth,
} from './tilesSizeRules.ts';

export interface TilesSizeStart {
  width: TilesWidth;
  size: TilesSize;
  language: TilesLanguage;
  chosen: TilesChosen;
  count: TilesCount;
}

type Tile = Exclude<TilesChosen, 'none'>;

const TILE_NAME: Record<Tile, string> = {
  invited: 'eventsScreen.tileInvited',
  replied: 'eventsScreen.tileReplied',
};

const TILE_READS: Record<Tile, string> = {
  invited: 'eventsScreen.tileInvitedReads',
  replied: 'eventsScreen.tileRepliedReads',
};

const PAGE_SIDE = tokens.spaceXl;

/** sc-131078: Events' two guest tiles on a phone the board chooses the width of, at a stand-in Font size, every word whole. */
export function TilesSizeScreen({ start }: { start: TilesSizeStart }) {
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(start.width);
  const [size, setSize] = useState(start.size);
  const [language, setLanguage] = useState(start.language);
  const [chosen, setChosen] = useState(start.chosen);
  const [count, setCount] = useState(start.count);
  const words = useMemo(
    () => i18n.cloneInstance({ lng: language, initAsync: false }),
    [i18n, language],
  );
  const stage = tilesWidth(width, window.width);
  const scale = tilesScale(size, window.fontScale);
  const cap = frameTitleCap(false, stage, scale);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
    >
      <NavBar />
      <ScrollView horizontal contentContainerStyle={styles.stageRow}>
        <I18nextProvider i18n={words}>
          <View style={[styles.stage, { width: stage }]} testID="demo.tilesSize.stage">
            <Text
              size={cap}
              weight="bold"
              allowFontScaling={false}
              accessibilityRole="header"
              style={{ lineHeight: Math.ceil(cap * tokens.typeTitleFrame.lineHeight) }}
            >
              {words.t('eventsScreen.title')}
            </Text>
            <GuestTiles
              room={stage - 2 * PAGE_SIDE}
              scale={scale}
              cap={cap}
              figures={TILE_FIGURES[count]}
              locale={language}
              chosen={chosen}
              onTile={(tile) => setChosen((now) => (now === tile ? 'none' : tile))}
            />
          </View>
        </I18nextProvider>
      </ScrollView>
      <View style={styles.page}>
        <DemoOnly title="Stand-ins for the phone’s width, its Font size, its language and the organisation’s guests. Both tiles draw on a phone the width chosen at the size chosen; tapping a tile chooses it and tapping it again clears it, as on Events. From 180%, once a word in either tile would not fit whole side by side, the tiles stand one above the other, each the page’s width; a word still too wide there steps its own label down, never under main’s size. At the default size the tiles are main’s. Nothing is sent and no string is added.">
          <Choices
            heading="Width"
            options={TILES_WIDTHS}
            chosen={width}
            onChoose={setWidth}
            id="width"
            prefix="demo.tilesSize"
          />
          <Choices
            heading="Font size"
            options={TILES_SIZES}
            chosen={size}
            onChoose={setSize}
            id="size"
            prefix="demo.tilesSize"
          />
          <Choices
            heading="Language"
            options={TILES_LANGUAGES}
            chosen={language}
            onChoose={setLanguage}
            id="language"
            prefix="demo.tilesSize"
          />
          <Choices
            heading="Chosen"
            options={TILES_CHOSEN}
            chosen={chosen}
            onChoose={setChosen}
            id="chosen"
            prefix="demo.tilesSize"
          />
          <Choices
            heading="Guests"
            options={TILES_COUNTS}
            chosen={count}
            onChoose={setCount}
            id="count"
            prefix="demo.tilesSize"
          />
        </DemoOnly>
      </View>
    </ScrollView>
  );
}

function GuestTiles({
  room,
  scale,
  cap,
  figures,
  locale,
  chosen,
  onTile,
}: {
  room: number;
  scale: number;
  cap: number;
  figures: TileFigures;
  locale: string;
  chosen: TilesChosen;
  onTile: (tile: Tile) => void;
}) {
  const { t } = useTranslation();
  const number = numberFormat(locale);
  const shown = [
    {
      id: 'invited',
      name: t(TILE_NAME.invited),
      figure: number.format(figures.invited),
      line: t('guestList.countComing', { count: figures.coming }),
    },
    {
      id: 'replied',
      name: t(TILE_NAME.replied),
      figure: number.format(figures.replied),
      line: t('guestList.havent', { count: figures.notReplied }),
    },
  ] as const;
  const starts = tileStarts(scale, cap);
  const names = useWidths(
    shown.map((one) => one.name),
    starts.name,
  );
  const lines = useWidths(
    shown.map((one) => one.line),
    starts.line,
  );
  const counted = useWidths(
    shown.map((one) => one.figure),
    starts.figure,
  );
  const tiles = shown.map((one) => ({
    ...one,
    widest: {
      name: names.widest(one.name),
      line: lines.widest(one.line),
      figure: counted.widest(one.figure),
    } satisfies TileWidest,
  }));
  const ready = names.ready && lines.ready && counted.ready;
  const stacked =
    ready &&
    tilesStacked(
      scale,
      room,
      tiles.map((one) => one.widest),
    );
  const tileWidth = stacked ? room : (room - tokens.spaceMd) / 2;

  return (
    <View>
      <MeasuredWords
        words={names.words}
        size={starts.name}
        weight="semibold"
        allowFontScaling={false}
        onWidth={names.onWidth}
      />
      <MeasuredWords
        words={lines.words}
        size={starts.line}
        weight="medium"
        allowFontScaling={false}
        style={styles.figures}
        onWidth={lines.onWidth}
      />
      <MeasuredWords
        words={counted.words}
        size={starts.figure}
        weight="bold"
        allowFontScaling={false}
        style={styles.figures}
        onWidth={counted.onWidth}
      />
      <View style={[styles.tiles, stacked && styles.tilesStacked]} testID="demo.tilesSize.tiles">
        {tiles.map((one) => {
          const on = chosen === one.id;
          const drawn = ready ? tileSizes(scale, cap, tileWidth, one.widest) : starts;

          return (
            <Pressable
              key={one.id}
              style={({ pressed }) => [
                styles.tile,
                stacked && styles.tileWhole,
                on && styles.tileOn,
                pressed && styles.pressed,
              ]}
              onPress={() => onTile(one.id)}
              accessibilityRole="togglebutton"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t(TILE_READS[one.id], { figure: one.figure, line: one.line })}
              testID={`demo.tilesSize.${one.id}`}
            >
              <View style={styles.tileName}>
                <Text
                  size={drawn.name}
                  weight="semibold"
                  allowFontScaling={false}
                  style={[styles.secondary, styles.grow]}
                  testID={`demo.tilesSize.${one.id}.name`}
                >
                  {one.name}
                </Text>
                <View
                  style={!on && styles.tickKept}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  testID={on ? `demo.tilesSize.${one.id}.tick` : undefined}
                >
                  <Glyph name="tick" size={TILE.tick} ink={tokens.colorAccentText} weight={2.6} />
                </View>
              </View>
              <Text
                size={drawn.figure}
                weight="bold"
                allowFontScaling={false}
                style={[styles.figures, { lineHeight: Math.ceil(drawn.figure * 1.15) }]}
                testID={`demo.tilesSize.${one.id}.figure`}
              >
                {one.figure}
              </Text>
              <Text
                size={drawn.line}
                weight="medium"
                allowFontScaling={false}
                style={[
                  styles.secondary,
                  styles.figures,
                  { lineHeight: Math.ceil(drawn.line * 1.45) },
                ]}
                testID={`demo.tilesSize.${one.id}.line`}
              >
                {one.line}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Each word of `texts` measured hidden at `start`, and a text's widest word there. */
function useWidths(texts: readonly string[], start: number) {
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const words = wordsIn(texts);
  const at = (word: string) => measured[`${start}|${word}`];

  return {
    words,
    onWidth: (word: string, width: number) => {
      const key = `${start}|${word}`;
      setMeasured((now) => (now[key] === width ? now : { ...now, [key]: width }));
    },
    ready: words.every((word) => at(word) != null),
    widest: (text: string) => Math.max(0, ...wordsIn([text]).map((word) => at(word) ?? 0)),
  };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorCard },
  stageRow: { flexGrow: 1, justifyContent: 'center' },
  stage: {
    gap: tokens.spaceLg,
    paddingHorizontal: PAGE_SIDE,
    paddingVertical: tokens.spaceLg,
    backgroundColor: tokens.colorPage,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: tokens.colorBorder,
  },
  page: { paddingHorizontal: tokens.spaceXl, paddingTop: tokens.spaceLg },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  tiles: { flexDirection: 'row', gap: tokens.spaceMd },
  tilesStacked: { flexDirection: 'column' },
  tile: {
    flex: 1,
    minWidth: 0,
    minHeight: tokens.sizeHit,
    gap: tokens.spaceHair,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  tileWhole: { flex: 0 },
  tileOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  tileName: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  tickKept: { opacity: 0 },
});

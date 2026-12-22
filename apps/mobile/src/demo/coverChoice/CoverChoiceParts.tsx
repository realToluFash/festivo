import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Choices,
  CoverPhotoFields,
  CoverUpload,
  type Position,
} from '../../components/EventEdits.tsx';
import { EventMesh } from '../../components/EventMesh.tsx';
import { PhotoFill } from '../../components/EventThumb.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { meshFor } from '../../kit/today.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  CHOICES,
  type Choice,
  type Draft,
  SAMPLE,
  SWATCHES,
  type Saved,
  type SwatchName,
  missingLine,
  replacesLine,
  swatchOf,
} from './coverChoiceRules.ts';

export type Shown = Saved | { kind: 'none' };

const SWATCH = 48;
const RING = 3;

/** The cover as every surface draws it: the default mesh, the photo, or the swatch as one solid colour. */
export function CoverFill({ shown, id }: { shown: Shown; id: string }) {
  switch (shown.kind) {
    case 'default':
      return <EventMesh event={{ mesh: meshFor(SAMPLE.meshKey), photo: null }} />;
    case 'photo':
      return (
        <View style={[StyleSheet.absoluteFill, styles.centred]}>
          <PhotoFill id={id} />
          <Glyph name="photo" size={56} ink={tokens.colorInkOnDark} weight={1.6} />
        </View>
      );
    case 'colour':
      return (
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: swatchOf(shown.swatch).hex }]}
          testID={`demo.cover.swatch.${shown.swatch}`}
        />
      );
    case 'none':
      return (
        <View style={[StyleSheet.absoluteFill, styles.centred, styles.none]}>
          <Text size={tokens.typeBodyPhone.size} muted>
            No colour chosen yet
          </Text>
        </View>
      );
  }
}

/** A 16:9 cover frame; a title on it is white, which every swatch holds at 4.5:1. */
export function CoverFrame({
  shown,
  id,
  title,
  line,
  radius = tokens.radiusCardPhone,
  aspect = 16 / 9,
}: {
  shown: Shown;
  id: string;
  title?: string;
  line?: string;
  radius?: number;
  aspect?: number;
}) {
  return (
    <View
      style={[styles.frame, { borderRadius: radius, aspectRatio: aspect }]}
      accessible={shown.kind === 'photo' || title != null}
      accessibilityRole={shown.kind === 'photo' ? 'image' : undefined}
      accessibilityLabel={title ?? (shown.kind === 'photo' ? SAMPLE.description : undefined)}
    >
      <CoverFill shown={shown} id={id} />
      {title != null && (
        <View style={styles.onCover}>
          <Text size={tokens.typeTitlePage.size} weight="bold" style={styles.white}>
            {title}
          </Text>
          {line != null && (
            <Text size={tokens.typeBodyPhone.size} weight="medium" style={styles.white}>
              {line}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/** One radio group: each swatch says its name, and selected is a ring and a tick, never the colour alone. */
export function SwatchPicker({
  on,
  onPick,
  wide,
}: {
  on: SwatchName | null;
  onPick: (name: SwatchName) => void;
  wide: boolean;
}) {
  return (
    <View accessibilityRole="radiogroup" style={styles.swatches}>
      {SWATCHES.map((swatch) => {
        const chosen = swatch.name === on;

        return (
          <Pressable
            key={swatch.name}
            onPress={() => onPick(swatch.name)}
            style={({ pressed }) => [
              styles.swatchTile,
              wide ? styles.sixth : styles.third,
              pressed && styles.pressed,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: chosen, selected: chosen }}
            accessibilityLabel={swatch.label}
            testID={`demo.cover.pick.${swatch.name}`}
          >
            <View style={[styles.ring, chosen && styles.ringOn]}>
              <View style={[styles.swatch, { backgroundColor: swatch.hex }]}>
                {chosen && <Glyph name="tick" size={22} ink={tokens.colorInkOnDark} weight={2.6} />}
              </View>
            </View>
            <Text
              size={tokens.typeSmall.size}
              weight={chosen ? 'semibold' : 'regular'}
              muted={!chosen}
              style={styles.name}
            >
              {swatch.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface PhotoDraft {
  position: Position;
  described: string;
}

/** Default | Photo | Colour, the frame showing what Save would keep, and each choice's own controls under it. */
export function CoverChoiceBody({
  saved,
  draft,
  photo,
  wide,
  onDraft,
  onPhoto,
}: {
  saved: Saved;
  draft: Draft;
  photo: PhotoDraft;
  wide: boolean;
  onDraft: (draft: Draft) => void;
  onPhoto: (photo: PhotoDraft) => void;
}) {
  const shown: Shown =
    draft.choice === 'colour'
      ? draft.swatch == null
        ? { kind: 'none' }
        : { kind: 'colour', swatch: draft.swatch }
      : draft.choice === 'photo'
        ? draft.photo == null
          ? saved.kind === 'colour'
            ? saved
            : { kind: 'default' }
          : { kind: 'photo', description: photo.described }
        : { kind: 'default' };
  const missing = missingLine(draft);
  const replaces = replacesLine(saved, draft);

  return (
    <View style={styles.body}>
      <CoverFrame shown={shown} id="cover-choice" />
      <Choices<Choice>
        items={CHOICES}
        on={draft.choice}
        onPick={(choice) => onDraft({ ...draft, choice })}
        testID="demo.cover.choice"
      />
      {draft.choice === 'default' && (
        <Text size={15} weight="medium" muted>
          The default cover for this type of event, in its own colours.
        </Text>
      )}
      {draft.choice === 'colour' && (
        <SwatchPicker
          on={draft.swatch}
          wide={wide}
          onPick={(swatch) => onDraft({ ...draft, swatch })}
        />
      )}
      {draft.choice === 'photo' &&
        (draft.photo == null ? (
          <CoverUpload
            onUpload={() => {
              onDraft({ ...draft, photo: 'new' });
              onPhoto({ position: 'middle', described: '' });
            }}
            testID="demo.cover.upload"
          />
        ) : (
          <CoverPhotoFields
            position={photo.position}
            onPosition={(position) => {
              onPhoto({ ...photo, position });
              onDraft({ ...draft, photoEdited: true });
            }}
            described={photo.described}
            onDescribed={(typed) => {
              onPhoto({ ...photo, described: typed.slice(0, DESCRIBE_MOST) });
              onDraft({ ...draft, photoEdited: true });
            }}
            count={[...photo.described].length}
            most={DESCRIBE_MOST}
            onChange={() => {
              onDraft({ ...draft, photo: 'new' });
              onPhoto({ position: 'middle', described: '' });
            }}
            onRemove={() => onDraft({ ...draft, choice: 'default', photo: null })}
          />
        ))}
      {missing != null && <Hint words={missing} />}
      {replaces != null && <Hint words={replaces} />}
    </View>
  );
}

const DESCRIBE_MOST = 250;

function Hint({ words }: { words: string }) {
  return (
    <View style={styles.hint} accessible accessibilityLabel={words}>
      <Glyph name="info" size={tokens.sizeMark} ink={tokens.colorInkSecondary} />
      <Text size={15} muted style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

export function Surface({
  name,
  source,
  children,
}: {
  name: string;
  source: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.surface}>
      <Text size={17} weight="bold" accessibilityRole="header">
        {name}
      </Text>
      <Text size={tokens.typeSmall.size} muted>
        {source}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  centred: { alignItems: 'center', justifyContent: 'center' },
  none: {
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
  },
  frame: { width: '100%', overflow: 'hidden', justifyContent: 'flex-end' },
  onCover: { padding: tokens.spaceXl, gap: tokens.spaceXxs },
  white: { color: tokens.colorInkOnDark },
  body: { gap: tokens.spaceXl },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: tokens.spaceLg },
  swatchTile: {
    minHeight: tokens.sizeHit,
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceXxs,
  },
  third: { width: '33.33%' },
  sixth: { width: '16.66%' },
  pressed: { opacity: tokens.opacityPressed },
  ring: {
    padding: RING,
    borderRadius: (SWATCH + RING * 4) / 2,
    borderWidth: RING,
    borderColor: 'transparent',
  },
  ringOn: { borderColor: tokens.colorInk },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { textAlign: 'center' },
  hint: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  grow: { flex: 1 },
  surface: { gap: tokens.spaceSm },
});

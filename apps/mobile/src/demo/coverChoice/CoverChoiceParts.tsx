import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { EventMesh } from '../../components/EventMesh.tsx';
import { Text } from '../../components/Text.tsx';
import { meshFor } from '../../kit/today.ts';
import { tokens } from '../../theme/tokens.ts';
import { SAMPLE, type Shown, swatchOf } from './coverChoiceRules.ts';

/** The cover as every surface draws it: the default mesh, or the swatch as one solid colour. */
function CoverFill({ shown }: { shown: Shown }) {
  if (shown.kind === 'default')
    return <EventMesh event={{ mesh: meshFor(SAMPLE.meshKey), photo: null }} />;

  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: swatchOf(shown.swatch).hex }]}
      testID={`demo.cover.swatch.${shown.swatch}`}
    />
  );
}

/** A 16:9 cover frame; a title on it is white, which every swatch holds at 4.5:1. */
export function CoverFrame({
  shown,
  title,
  line,
  radius = tokens.radiusCardPhone,
  aspect = 16 / 9,
}: {
  shown: Shown;
  title?: string;
  line?: string;
  radius?: number;
  aspect?: number;
}) {
  return (
    <View
      style={[styles.frame, { borderRadius: radius, aspectRatio: aspect }]}
      accessible={title != null}
      accessibilityLabel={title}
    >
      <CoverFill shown={shown} />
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
  frame: { width: '100%', overflow: 'hidden', justifyContent: 'flex-end' },
  onCover: { padding: tokens.spaceXl, gap: tokens.spaceXxs },
  white: { color: tokens.colorInkOnDark },
  surface: { gap: tokens.spaceSm },
});

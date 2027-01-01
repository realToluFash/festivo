import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { PageHeader, StatusPill } from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { CoverFrame, Surface } from './CoverChoiceParts.tsx';
import { SAMPLE, type Shown } from './coverChoiceRules.ts';

const KEY_LINE = `${SAMPLE.date} · ${SAMPLE.venue}`;

/** A saved swatch wherever the product shows the event's cover; a colour has no photo, so nothing describes it. */
export function WhereItShows() {
  const saved: Shown = { kind: 'colour', swatch: 'berry' };
  const { kind } = useLayout();
  const tablet = kind !== 'phone';

  return (
    <PatternPage back="Demo">
      {() => (
        <View style={styles.stack}>
          <PageHeader title="Where a saved colour shows" tablet={tablet} />
          <Text size={15} muted>
            Berry, saved on another device. The same solid colour everywhere, whatever this viewer’s
            Personalisation scheme.
          </Text>
          <View style={[styles.surfaces, tablet && styles.surfacesWide]}>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Event overview" source="The cover at the top of the event">
                <CoverFrame shown={saved} title={SAMPLE.name} line={KEY_LINE} />
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Events card" source="Events, the event’s card">
                <View style={styles.card}>
                  <CoverFrame shown={saved} radius={0} aspect={2.4} />
                  <View style={styles.cardWords}>
                    <Text size={17} weight="semibold">
                      {SAMPLE.name}
                    </Text>
                    <Text size={15} muted>
                      {`${SAMPLE.dateShort} · ${SAMPLE.starts}`}
                    </Text>
                    <StatusPill word="Live" />
                  </View>
                </View>
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Today cover" source="Today, on the day of the event">
                <CoverFrame
                  shown={saved}
                  title={SAMPLE.name}
                  line={`Today · ${SAMPLE.starts} · ${SAMPLE.venue}`}
                  aspect={4 / 3}
                />
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Guest invitation page" source="What a guest opens from the link">
                <View style={styles.card}>
                  <CoverFrame shown={saved} radius={0} />
                  <View style={styles.cardWords}>
                    <Text size={tokens.typeTitlePage.size} weight="bold">
                      {SAMPLE.name}
                    </Text>
                    <Text size={15} muted>
                      {KEY_LINE}
                    </Text>
                  </View>
                </View>
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface
                name="Link preview"
                source="A fresh invitation link in a message, for a Live event"
              >
                <View style={styles.bubble}>
                  <CoverFrame shown={saved} radius={0} aspect={1.91} />
                  <View style={styles.cardWords}>
                    <Text size={15} weight="semibold">
                      {SAMPLE.name}
                    </Text>
                    <Text size={tokens.typeSmall.size} muted>
                      {SAMPLE.link}
                    </Text>
                  </View>
                </View>
              </Surface>
            </View>
          </View>
        </View>
      )}
    </PatternPage>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.space3xl },
  surfaces: { gap: tokens.space3xl },
  surfacesWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space3xl },
  surfaceCell: { width: '100%' },
  half: { width: '47%' },
  card: {
    overflow: 'hidden',
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardWords: { padding: tokens.spaceXl, gap: tokens.spaceXs, alignItems: 'flex-start' },
  bubble: {
    width: '82%',
    overflow: 'hidden',
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
});

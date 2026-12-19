import { Fragment, type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { CoverFrame } from '../coverChoice/CoverChoiceParts.tsx';
import { StatusPill } from '../pagePattern/PagePatternParts.tsx';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';
import { type SampleEvent, bannerLine, settingWord } from './overviewHomeRules.ts';

const CONTROL = PROPOSED.typeControl;
const BANNER_PHONE = 16 / 9;
const BANNER_TABLET = 3;

/** The cover with the name and the date, time and venue line on it; status and countdown sit at its top. */
export function CoverBanner({ event, tablet }: { event: SampleEvent; tablet: boolean }) {
  return (
    <View>
      <CoverFrame
        shown={{ kind: 'default' }}
        id="overview-home"
        title={event.name}
        line={bannerLine(event)}
        aspect={tablet ? BANNER_TABLET : BANNER_PHONE}
      />
      <View style={styles.onTop} pointerEvents="none">
        <StatusPill word={event.status} />
        {event.countdown != null && (
          <View style={styles.countdown}>
            <Glyph name="hourglass" size={tokens.sizeMark} ink={tokens.colorInk} />
            <Text
              size={PROPOSED.typeStatus.size}
              weight={PROPOSED.typeStatus.weight}
              wholeLines={PROPOSED.typeStatus.lineHeight}
            >
              {event.countdown}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** A card of rows that each push a page: a glyph, the title, one short line and the chevron. */
export function LinkCard({
  links,
}: {
  links: readonly {
    glyph: GlyphName;
    title: string;
    line: string;
    onPress: () => void;
    testID: string;
  }[];
}) {
  return (
    <View style={styles.card}>
      {links.map((link, index) => (
        <Fragment key={link.testID}>
          {index > 0 && <View style={styles.hairline} />}
          <Pressable
            onPress={link.onPress}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${link.title}. ${link.line}`}
            testID={link.testID}
          >
            <View style={styles.linkMark}>
              <Glyph name={link.glyph} size={tokens.sizeMark} ink={tokens.colorAccent} />
            </View>
            <View style={styles.grow}>
              <Text
                size={CONTROL.size}
                weight="semibold"
                wholeLines={CONTROL.lineHeight}
                numberOfLines={2}
              >
                {link.title}
              </Text>
              <Text
                size={tokens.typeSmall.size}
                muted
                wholeLines={tokens.typeSmall.lineHeight}
                numberOfLines={1}
              >
                {link.line}
              </Text>
            </View>
            <Glyph name="chevron" size={PROPOSED.sizeChevron} ink={tokens.colorInkSecondary} />
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

/** A setting's switch with its word beside it, so its state is never the track's colour alone, and one line of help. */
export function SettingSwitch({
  label,
  help,
  start,
  testID,
}: {
  label: string;
  help: string;
  start: boolean;
  testID: string;
}) {
  const [on, setOn] = useState(start);

  return (
    <View style={styles.switchRow}>
      <View style={styles.grow}>
        <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight}>
          {label}
        </Text>
        <Text
          size={tokens.typeSmall.size}
          muted
          wholeLines={tokens.typeSmall.lineHeight}
          numberOfLines={1}
        >
          {help}
        </Text>
      </View>
      <Text size={CONTROL.size} muted wholeLines={CONTROL.lineHeight} accessible={false}>
        {settingWord(on)}
      </Text>
      <Switch
        value={on}
        onValueChange={setOn}
        trackColor={{ true: tokens.colorAccent, false: tokens.colorTrack }}
        ios_backgroundColor={tokens.colorTrack}
        accessibilityLabel={label}
        accessibilityHint={help}
        testID={testID}
      />
    </View>
  );
}

/** A Manage row; one that removes or stops the event reads in the broken ink, with its glyph saying the same. */
export function ManageRow({
  glyph,
  label,
  line,
  removes = false,
  onPress,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  line: string;
  removes?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.manage, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${line}`}
      testID={testID}
    >
      <Glyph
        name={glyph}
        size={tokens.sizeMark}
        ink={removes ? tokens.colorBrokenText : tokens.colorAccent}
      />
      <View style={styles.grow}>
        <Text
          size={CONTROL.size}
          weight="semibold"
          wholeLines={CONTROL.lineHeight}
          style={removes ? styles.removes : undefined}
        >
          {label}
        </Text>
        <Text
          size={tokens.typeSmall.size}
          muted
          wholeLines={tokens.typeSmall.lineHeight}
          numberOfLines={1}
        >
          {line}
        </Text>
      </View>
      <Glyph name="chevron" size={PROPOSED.sizeChevron} ink={tokens.colorInkSecondary} />
    </Pressable>
  );
}

/** A paragraph inside a section card, such as the event's description. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.prose}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  onTop: {
    position: 'absolute',
    top: tokens.spaceLg,
    left: tokens.spaceLg,
    flexDirection: 'row',
    gap: tokens.spaceSm,
  },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    minHeight: PROPOSED.sizeStatusPill,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorCard,
  },
  card: {
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  hairline: { height: 1, backgroundColor: tokens.colorBorder },
  link: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceMd,
  },
  linkMark: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.radiusInset,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  switchRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
  },
  manage: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
  },
  removes: { color: tokens.colorBrokenText },
  prose: { paddingVertical: tokens.spaceXs },
});

import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { Back } from '../../components/SettingsParts.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { barTitlePlace, titleUnderBar } from '../../components/messages/barTitlePlace.ts';
import { tokens } from '../../theme/tokens.ts';
import { moreBesideName, targetLift } from './moreBeside.ts';

/** The shared PhoneBar with sc-191337's proposal: under the bar, with no contact line, More actions sits at the end of the name's first line. The product's PhoneBar takes this change; the demo then imports it again. */
export function PhoneBar({
  title,
  onBack,
  backLabel,
  headRef,
  headFirst = false,
  startTitle = false,
  wrapTitle = false,
  besideTitle = false,
  testID,
  action,
  below,
  detail,
  detailActions,
  onBottom,
}: {
  title: string;
  onBack: () => void;
  backLabel: string;
  headRef: RefObject<TextHandle | null>;
  /** A screen reader reads the title before the way back, as an opened conversation's focus order has it (sc-125896). */
  headFirst?: boolean;
  startTitle?: boolean;
  wrapTitle?: boolean;
  /** The action is More actions alone, so it may sit beside a wrapped name rather than on its own row (sc-191337). */
  besideTitle?: boolean;
  testID: string;
  action?: ReactNode;
  below?: ReactNode;
  detail?: ReactNode;
  detailActions?: ReactNode;
  /** Where the bar ends, from the top of the page, so the phone's Cancelled banner sits under it and Back stays in reach (sc-186625). */
  onBottom?: (bottom: number | null) => void;
}) {
  const [sides, setSides] = useState({ nav: 0, left: 0, right: 0, title: 0 });
  const place = barTitlePlace(
    action == null ? { ...sides, right: 0 } : sides,
    action != null,
    tokens.spaceXl,
  );
  const under = wrapTitle && titleUnderBar(sides, tokens.spaceXl);
  const moveAction = place.moved || under;
  const beside = moreBesideName({
    under,
    besideTitle,
    action: action != null,
    detail: detail != null,
    detailActions: detailActions != null && detailActions !== false,
  });
  const { fontScale } = useWindowDimensions();
  const lift = targetLift(tokens.sizeHit, 17 * TITLE_LINE * fontScale);

  useEffect(() => () => onBottom?.(null), [onBottom]);
  const back = (
    <View
      onLayout={(event) => setSides((now) => ({ ...now, left: event.nativeEvent.layout.width }))}
    >
      <Back label={backLabel} onPress={onBack} testID={testID} />
    </View>
  );
  const head = under ? null : (
    <View
      style={[
        styles.title,
        (startTitle || !place.centred) && styles.titleStart,
        { left: place.left, right: startTitle && action == null ? tokens.spaceXl : place.right },
      ]}
      pointerEvents="none"
    >
      <Text ref={headRef} size={17} weight="bold" numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );

  const right =
    action == null ? null : (
      <View
        onLayout={(event) => setSides((now) => ({ ...now, right: event.nativeEvent.layout.width }))}
        style={place.moved && !under ? styles.movedRight : undefined}
      >
        {action}
      </View>
    );

  return (
    <>
      <View
        style={styles.bar}
        onLayout={(event) => {
          const { y, width, height } = event.nativeEvent.layout;
          setSides((now) => ({ ...now, nav: width }));
          onBottom?.(y + height);
        }}
      >
        <Text
          size={17}
          weight="bold"
          numberOfLines={1}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.measure}
          onLayout={(event) =>
            setSides((now) => ({ ...now, title: event.nativeEvent.layout.width }))
          }
        >
          {title}
        </Text>
        {headFirst && head}
        {back}
        {!headFirst && head}
        {right != null && <View style={styles.grow} />}
        {!moveAction && right}
      </View>
      {below}
      {(detail != null || detailActions || moveAction) && (
        <View style={[styles.detail, under && styles.detailUnder]}>
          {under && !beside && (
            <Text
              ref={headRef}
              size={17}
              weight="bold"
              wholeLines={TITLE_LINE}
              accessibilityRole="header"
            >
              {title}
            </Text>
          )}
          {beside && (
            <View style={styles.besideRow} testID="messages.conversation.nameBeside">
              <Text
                ref={headRef}
                size={17}
                weight="bold"
                wholeLines={TITLE_LINE}
                accessibilityRole="header"
                style={styles.grow}
              >
                {title}
              </Text>
              <View style={{ marginTop: -lift }}>{right}</View>
            </View>
          )}
          {detail}
          {(detailActions || (under && right && !beside)) && (
            <View style={styles.detailActions}>
              {detailActions}
              {under && right}
            </View>
          )}
          {!under && moveAction && right}
        </View>
      )}
    </>
  );
}

const TITLE_LINE = 1.3;

const styles = StyleSheet.create({
  bar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  title: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1 },
  movedRight: { alignSelf: 'flex-end' },
  detail: {
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  detailUnder: { gap: tokens.spaceXs },
  besideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  detailActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: tokens.spaceXs,
  },
  titleStart: { alignItems: 'flex-start' },
  measure: { position: 'absolute', top: 0, left: 0, opacity: 0 },
});

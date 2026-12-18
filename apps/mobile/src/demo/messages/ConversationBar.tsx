import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Back } from '../../components/SettingsParts.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { barTitlePlace } from '../../components/messages/barTitlePlace.ts';
import { tokens } from '../../theme/tokens.ts';
import { actionBesideBack, nameUnderBar } from './barAction.ts';

const BAR_INSET = 14;

/** The app's PhoneBar with one change for the developer to carry over: a guest's name never leaves its actions on a row of their own. Too wide to centre, it takes the room between Back and the actions; wider still, it wraps under the bar and, with no contact line under it, leaves its actions in the bar (sc-191337). */
export function ConversationBar({
  title,
  onBack,
  backLabel,
  headRef,
  headFirst = false,
  startTitle = false,
  wrapTitle = false,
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
  const under = wrapTitle && nameUnderBar(sides, tokens.spaceXl, action != null);
  const keepsBar =
    under && action != null && actionBesideBack(sides, tokens.spaceXl, BAR_INSET, detail != null);
  const besideAction = wrapTitle && !under && place.moved;
  const moveAction = under ? !keepsBar : place.moved && !besideAction;
  const titleRight =
    startTitle && action == null
      ? tokens.spaceXl
      : besideAction
        ? sides.right + tokens.spaceXl
        : place.right;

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
        { left: place.left, right: titleRight },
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
        style={moveAction && !under ? styles.movedRight : undefined}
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
      {(detail != null || detailActions || moveAction || under) && (
        <View style={[styles.detail, under && styles.detailUnder]}>
          {under && (
            <Text ref={headRef} size={17} weight="bold" wholeLines={1.3} accessibilityRole="header">
              {title}
            </Text>
          )}
          {detail}
          {(detailActions || (under && moveAction && right)) && (
            <View style={styles.detailActions}>
              {detailActions}
              {under && moveAction && right}
            </View>
          )}
          {!under && moveAction && right}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: BAR_INSET,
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

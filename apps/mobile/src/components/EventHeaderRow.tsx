import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { tokens } from '../theme/tokens.ts';
import { AssistantRows, assistantGoesUnder } from './AssistantRows.tsx';
import { BellButton } from './BellButton.tsx';
import { EventBackSlot, givesWay, shownBeside, type BesideBackNode } from './BesideBack.tsx';
import { Back, NameOrBack } from './SettingsParts.tsx';
import { TitleCap } from './Text.tsx';
import { AssistantButton } from './assistant/AssistantParts.tsx';
import { useEventAssistant } from './assistant/EventAssistant.tsx';
import { useLiveWidth } from './useLiveWidth.ts';
import { useWayBackToNone } from './wayBackToNone.ts';

interface FrameBackProps {
  label: string;
  onPress: () => void;
  off?: boolean;
  orBack?: { place: string | null; plain: string };
}

export function EventHeaderRow({
  back: action,
  cap,
  beside,
}: {
  back: FrameBackProps | undefined;
  cap: number | null;
  beside: BesideBackNode;
}) {
  const { t } = useTranslation();
  const plain = t('frame.back');
  const back =
    action == null
      ? undefined
      : {
          ...action,
          orBack: action.orBack ?? {
            place: action.label === plain ? null : action.label,
            plain,
          },
        };
  const assistant = useEventAssistant();
  const fromNone = useWayBackToNone();
  const row = useLiveWidth();
  const naturalBack = useLiveWidth();
  const naturalAssistant = useLiveWidth();
  const visible = assistant != null && !assistant.off && fromNone == null;
  const under =
    visible &&
    back != null &&
    assistantGoesUnder({
      room: row.width,
      sides: 0,
      back: naturalBack.width,
      assistant: naturalAssistant.width,
    });
  const shortBack = back == null ? undefined : { ...back, orBack: { ...back.orBack, place: null } };
  const bell = <BellButton withAssistant={false} />;
  const backInTopRow = under && !givesWay(beside);
  const besideShown = shownBeside(beside);
  const backPill = back != null && (
    <FrameBack
      key={under ? 'back-beside-bell' : 'back'}
      fullSize
      back={back}
      cap={cap}
      besideShown={besideShown}
    />
  );
  const top = (ends: ReactNode) => (
    <View
      ref={row.ref}
      style={[styles.titleRow, (!backInTopRow || besideShown) && styles.rowGap]}
      onLayout={row.onLayout}
    >
      {visible && shortBack != null && (
        <View
          style={styles.measureBack}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View ref={naturalBack.ref} style={styles.naturalBack} onLayout={naturalBack.onLayout}>
            <FrameBack
              back={shortBack}
              cap={cap}
              besideShown={false}
              focusable={false}
              testID="frame.back.measure"
              fullSize
            />
          </View>
        </View>
      )}
      {backInTopRow ? (
        <>
          {backPill}
          <View style={styles.backStatus}>{beside}</View>
        </>
      ) : (
        <EventBackSlot assistantVisible={visible && !under} beside={beside}>
          {backPill}
        </EventBackSlot>
      )}
      {ends}
    </View>
  );

  if (!visible) return top(bell);

  return (
    <View>
      <AssistantRows
        under={under}
        top={top}
        bell={bell}
        assistant={<AssistantButton fitWidth={under ? row.width : null} />}
        measureAssistant={<AssistantButton measure />}
        assistantBox={naturalAssistant.ref}
        onAssistantWidth={naturalAssistant.onLayout}
      />
    </View>
  );
}

/** The frame's Back pill over a page title draws no larger than the title, as on the signed-out screens (sc-67471). */
export function FrameBack({
  back,
  cap,
  besideShown,
  testID = 'frame.back',
  fullSize = false,
  focusable,
}: {
  back: FrameBackProps;
  cap: number | null;
  besideShown: boolean;
  testID?: string;
  fullSize?: boolean;
  focusable?: boolean;
}) {
  return (
    <TitleCap.Provider value={cap}>
      {back.orBack != null ? (
        <NameOrBack
          place={back.orBack.place}
          plain={back.orBack.plain}
          off={back.off}
          fullSize={fullSize}
          onPress={back.onPress}
          besideShown={besideShown}
          focusable={focusable}
          testID={testID}
        />
      ) : (
        <Back
          label={back.label}
          onPress={back.onPress}
          off={back.off}
          besideShown={besideShown}
          focusable={focusable}
          testID={testID}
        />
      )}
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  rowGap: { gap: tokens.spaceSm },
  backStatus: { flex: 1, alignItems: 'flex-end' },
  measureBack: { position: 'absolute', opacity: 0 },
  naturalBack: { alignSelf: 'flex-start' },
});

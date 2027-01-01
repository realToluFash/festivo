import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { useFormColumn } from '../addingGuests/AddingGuestsColumn.tsx';
import { BarVerb } from '../addingGuests/AddingGuestsFormParts.tsx';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { Behind } from '../Behind.tsx';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { useArrival, useRise } from '../layerHooks.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import {
  type BodyHandle,
  LayerBody,
  useKeysAtFoot,
  useWholeWindow,
} from '../writeToGuests/WriteLayer.tsx';
import { SheetBar, WideButton } from '../writeToGuests/WriteParts.tsx';

const SIDE = 20;
const DIALOG = 540;
const EDGE = 24;
const NOTHING = () => undefined;

export interface Verb {
  label: string;
  /** What it says while its save is on its way. */
  busyLabel: string | undefined;
  /** The same words before then, for the room they will need. */
  saving: string;
  off: boolean;
  onPress: () => void;
}

/** One part of an event over its page: the whole of a phone, and a dialog as tall as what it holds on an iPad either way up. */
export function ReplyByFrame({
  title,
  event,
  cancel,
  verb,
  onCancel,
  over,
  body,
  still = false,
  inMenu = true,
  children,
  testID,
}: {
  title: string;
  event: string;
  cancel: string;
  verb: Verb;
  onCancel: () => void;
  /** The screen reader comes back to the title from a question, and to the field from the picker. */
  over: 'question' | 'picker' | null;
  body: RefObject<BodyHandle | null>;
  /** Something in it is being dragged. */
  still?: boolean;
  /** On an iPad on its side the page behind has the event in its menu. */
  inMenu?: boolean;
  children: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const insets = useSafeAreaInsets();
  const { width, height } = useWholeWindow();
  const keys = useKeysAtFoot();
  const stacked = useStacked();
  const heading = useArrival(over === 'question');
  const unseen = useRef<TextHandle>(null);
  const rise = useRise(phone ? height : tokens.motionRise);
  const [more, setMore] = useState(false);
  const waits = verb.busyLabel != null;
  const page = phone ? width : Math.min(DIALOG, width - 2 * EDGE);
  const turns = { all: [verb.label, verb.saving], wide: page - 2 * SIDE };
  // Behind the layer the menu is out of a screen reader's reach, so the title says the event.
  const beside = layout === 'landscape' && inMenu;
  const said = beside ? `${title}, ${event}` : title;
  const named = !beside && (
    <Words size={13} line={1.35} ink={tokens.colorInkSecondary} figures accessible>
      {event}
    </Words>
  );
  const bar = (seen: boolean, whole: boolean) => (
    <SheetBar
      title={title}
      titleSaid={said}
      titleRef={seen ? heading : unseen}
      titled={whole}
      event={whole && named !== false && <View style={styles.event}>{named}</View>}
      back={cancel}
      onBack={seen ? onCancel : NOTHING}
      waits={waits}
      end={
        whole && (
          <BarVerb
            {...verb}
            turns={turns}
            busyLabel={seen ? verb.busyLabel : undefined}
            onPress={seen ? verb.onPress : NOTHING}
            testID={seen ? `${testID}.save` : `${testID}.measured.save`}
          />
        )
      }
      stacked={stacked}
      gutter={SIDE}
      testID={seen ? testID : `${testID}.measured`}
    />
  );
  const { column, measure } = useFormColumn(bar(false, true), false);
  useSendingWords(column ? verb.busyLabel : undefined);
  const foot = layout === 'portrait' ? 28 : 24;

  return (
    <Behind
      covered={over != null}
      style={[StyleSheet.absoluteFill, !phone && styles.scrim]}
      testID={testID}
    >
      {!phone && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessible={false}
          focusable={false}
          testID={`${testID}.outside`}
        />
      )}
      {/* What slides holds its size while the keys move, as WriteLayer's Riser has it. */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { transform: [{ translateY: rise }] }]}
        pointerEvents="box-none"
      >
        <View
          style={[styles.fill, !phone && [styles.centred, { paddingBottom: keys }]]}
          pointerEvents="box-none"
        >
          <View
            style={[
              styles.page,
              phone
                ? [styles.fill, { paddingTop: insets.top, paddingBottom: keys }]
                : [
                    styles.dialog,
                    {
                      width: page,
                      maxHeight: height - keys - insets.top - insets.bottom - 2 * EDGE,
                      paddingTop: beside ? 0 : 13,
                    },
                  ],
            ]}
            accessibilityViewIsModal={over == null}
            onAccessibilityEscape={onCancel}
          >
            {measure}
            {bar(true, !column)}
            <LayerBody
              handle={body}
              hugs={!phone}
              foot={phone && keys === 0 ? insets.bottom + 24 : foot}
              onMore={setMore}
              still={still}
              testID={`${testID}.body`}
            >
              <View style={styles.body}>
                {column && (
                  <View style={styles.heads}>
                    {named}
                    <Wording
                      ref={heading}
                      size={17}
                      line={1.35}
                      weight="bold"
                      accessible
                      heading
                      label={said}
                    >
                      {title}
                    </Wording>
                  </View>
                )}
                {children}
                {column && (
                  <WideButton
                    label={verb.busyLabel ?? verb.label}
                    turns={turns}
                    kind={verb.off || waits ? 'off' : 'main'}
                    onPress={verb.onPress}
                    testID={`${testID}.save`}
                  />
                )}
              </View>
            </LayerBody>
            <MoreFade on="page" shown={more && keys === 0} />
          </View>
        </View>
      </Animated.View>
    </Behind>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: tokens.scrimSheet },
  centred: { alignItems: 'center', justifyContent: 'center' },
  page: { overflow: 'hidden', backgroundColor: LOOK.page },
  dialog: { borderRadius: LOOK.radiusLayer, boxShadow: LOOK.layer },
  event: { alignItems: 'center', marginBottom: 3 },
  heads: { gap: 4 },
  body: { gap: 17, paddingTop: 9, paddingHorizontal: SIDE },
});

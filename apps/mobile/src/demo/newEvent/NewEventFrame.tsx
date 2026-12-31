import { type ReactNode, type Ref, type RefObject, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut, useSendingWords } from '../../components/ReadOut.tsx';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { useFormColumn } from '../addingGuests/AddingGuestsColumn.tsx';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { LOOK, type NoticeKind, StageLine } from '../coverEditor/CoverEditorKit.tsx';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import {
  type BodyHandle,
  LayerBody,
  useKeysAtFoot,
  useWholeWindow,
} from '../writeToGuests/WriteLayer.tsx';
import { SheetBar, WideButton } from '../writeToGuests/WriteParts.tsx';

const SIDE = { phone: 20, wide: 32 };
const BODY_END = 24;
const NOTHING = () => undefined;

/** As they are drawn, and with words still to be read on the first. */
const FAINT = { busy: 0.85, spent: 0.5 };

export interface Verb {
  label: string;
  busyLabel: string;
  /** Pressed: its event is on its way, or is there already. */
  at: keyof typeof FAINT | null;
  onPress: () => void;
}

/** New event as a page of its own: its bar, its cards in one column on a phone and two on an iPad, and Create event under them. */
export function NewEventFrame({
  title,
  titleRef,
  cancel,
  cancelRef,
  onCancel,
  waits,
  verb,
  verbRef,
  line,
  body,
  still,
  notice,
  left,
  right,
  testID,
}: {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  cancel: string;
  cancelRef: Ref<ViewInstance>;
  onCancel: () => void;
  waits: boolean;
  verb: Verb;
  verbRef: Ref<ViewInstance>;
  /** What the last press of the button came to, beside it. `heard` where the field it goes to says it. */
  line: { kind: NoticeKind; words: string; heard: boolean } | null;
  body: RefObject<BodyHandle | null>;
  /** Something in it is being dragged. */
  still: boolean;
  notice: ReactNode;
  left: ReactNode;
  right: ReactNode;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const insets = useSafeAreaInsets();
  const origin = useWindowOrigin();
  const { width, height } = useWholeWindow();
  const box = useRef<ViewInstance>(null);
  const unseen = useRef<TextHandle>(null);
  const [short, setShort] = useState(0);
  const keys = useKeysAtFoot(phone ? 0 : short);
  const stacked = useStacked();
  const [more, setMore] = useState(false);
  const [across, setAcross] = useState(0);
  const side = phone ? SIDE.phone : SIDE.wide;
  const beside = !phone && !stacked;
  const busy = verb.at === 'busy';
  const room = phone ? width - 2 * side : across;
  useSendingWords(busy ? verb.busyLabel : undefined);
  useReadOut(line == null || line.heard ? null : line.words, { interrupts: line?.kind === 'fail' });

  const bar = (seen: boolean, titled: boolean) => (
    <SheetBar
      title={title}
      titleRef={seen ? titleRef : unseen}
      titled={titled}
      back={cancel}
      {...(seen && { backRef: cancelRef })}
      onBack={seen ? onCancel : NOTHING}
      waits={waits}
      stacked={stacked}
      gutter={side}
      testID={seen ? testID : `${testID}.measured`}
    />
  );
  const ends = (seen: boolean) => (
    <View style={[styles.ends, beside && styles.endsBeside]}>
      {line != null && (
        <View style={beside && styles.lineBeside}>
          <StageLine kind={line.kind} words={line.words} wide={!beside} testID={`${testID}.line`} />
        </View>
      )}
      <View style={beside && styles.create}>
        <WideButton
          {...(seen && { ref: verbRef })}
          label={busy ? verb.busyLabel : verb.label}
          kind="main"
          dim={verb.at == null ? undefined : FAINT[verb.at]}
          turns={{ all: [verb.label, verb.busyLabel], wide: room }}
          onPress={seen ? verb.onPress : NOTHING}
          testID={seen ? `${testID}.create` : `${testID}.measured.create`}
        />
      </View>
    </View>
  );
  const under = layout === 'landscape' ? 0 : Math.max(insets.bottom, 12) - 12;
  const { column, measure } = useFormColumn(
    <View>
      {bar(false, true)}
      <View style={{ paddingHorizontal: side }}>{ends(false)}</View>
    </View>,
    false,
  );

  return (
    <View
      ref={box}
      onLayout={() =>
        box.current?.measureInWindow((_x, y, _wide, tall) =>
          setShort(Math.max(0, height - (y - origin) - tall)),
        )
      }
      style={[
        styles.page,
        { paddingTop: layout === 'landscape' ? 0 : insets.top, paddingBottom: keys },
      ]}
      onAccessibilityEscape={onCancel}
      testID={testID}
    >
      {measure}
      {bar(true, !column)}
      <View style={styles.grow}>
        <LayerBody
          handle={body}
          foot={column ? BODY_END + under : BODY_END}
          onMore={setMore}
          still={still}
          testID={`${testID}.body`}
        >
          <View
            style={[styles.body, { paddingHorizontal: side }]}
            onLayout={(event) => setAcross(event.nativeEvent.layout.width - 2 * side)}
          >
            {column && (
              <Wording ref={titleRef} size={17} line={1.35} weight="bold" accessible heading>
                {title}
              </Wording>
            )}
            {notice}
            {/* Not collapsable, so that a screen reader has the first column before the second. */}
            <View style={beside ? styles.columns : styles.stack}>
              <View collapsable={false} style={[styles.stack, beside && styles.column]}>
                {left}
              </View>
              <View collapsable={false} style={[styles.stack, beside && styles.column]}>
                {right}
              </View>
            </View>
            {column && ends(true)}
          </View>
        </LayerBody>
        <MoreFade on="page" shown={more && keys === 0} />
      </View>
      {!column && (
        <View
          style={[
            styles.foot,
            { paddingHorizontal: side, paddingBottom: 16 + (keys > 0 ? 0 : under) },
          ]}
        >
          {ends(true)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minHeight: 0 },
  page: { flex: 1, backgroundColor: LOOK.page },
  body: { gap: 16, paddingTop: 8 },
  stack: { gap: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  column: { flex: 1, minWidth: 0 },
  foot: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
    backgroundColor: LOOK.page,
  },
  ends: { gap: 10 },
  endsBeside: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  lineBeside: { flexShrink: 1, minWidth: 0 },
  create: { minWidth: 220, marginLeft: 'auto' },
});

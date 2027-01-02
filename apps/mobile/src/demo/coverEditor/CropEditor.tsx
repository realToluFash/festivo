import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { hiddenBehind, useArrival } from '../layerHooks.ts';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { Words, useTextScale } from '../overviewStages/StageMarks.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { PhotoArt } from './CoverArt.tsx';
import { FootFade, KitMark, LOOK, type Sizes, StageLine, useBarFlash } from './CoverEditorKit.tsx';
import { EditorBar } from './EditorBar.tsx';
import { CUE_ACROSS, EventCue, useWayToEvent } from './EventCue.tsx';
import {
  COLUMN_GAP,
  DONE_LEAST,
  type Device,
  type Editor,
  FRAME_RATIO,
  type Framing,
  LAYER_ACROSS,
  LAYER_BAR,
  LAYER_CONTROLS,
  LAYER_TALLEST,
  OPENING_SAID_MS,
  PHOTOS,
  type Photo,
  type PhotoAction,
  WAYS,
  type Way,
  acted,
  blurLine,
  drawn,
  editorRests,
  frameAcross,
  hasMoved,
  keyed,
  photoActions,
  pinched,
  railShare,
  room,
  shifted,
  stageLeast,
  zoomAtShare,
  zoomSpokenOf,
  zoomed,
  zoomsIn,
  zoomsOut,
} from './coverEditorRules.ts';
import { zoomValue } from './coverEditorWords.ts';
import { useCoverLanguage, useCoverWords } from './CoverSpeech.tsx';

const SIDE = 20;
const LAYER_CLEAR = 30;
const KNOB = 28;
const ROUND = 44;
const FOOT = 12;
const LAYER_FOOT = 20;

type Gesture =
  | { kind: 'drag'; start: Framing; x: number; y: number }
  | {
      kind: 'pinch';
      start: Framing;
      spread: number;
      x: number;
      y: number;
      middle: { x: number; y: number };
    };

function fingers(event: GestureResponderEvent) {
  const [one, two] = event.nativeEvent.touches;
  if (one == null) return null;
  if (two == null) return { count: 1, x: one.pageX, y: one.pageY, spread: 0 };

  return {
    count: 2,
    x: (one.pageX + two.pageX) / 2,
    y: (one.pageY + two.pageY) / 2,
    spread: Math.hypot(one.pageX - two.pageX, one.pageY - two.pageY),
  };
}

const WAY_GLYPH = { left: 'back', up: 'up', down: 'down', right: 'chevron' } as const;
const WAY_ACTION: Record<Way, PhotoAction> = {
  left: 'moveLeft',
  up: 'moveUp',
  down: 'moveDown',
  right: 'moveRight',
};

export interface CropEditorProps {
  device: Device;
  editor: Editor;
  /** The event it is for: last in the column on a phone at the accessibility sizes, and heard with the title. Null while it has no name. */
  event: SampleEvent | null;
  /** Thirds drawn before a finger is down, as a board shows them. */
  thirds: boolean;
  onFraming: (framing: Framing) => void;
  onDone: () => void;
  onCancel: () => void;
}

/** Crop photo: one fixed 16:9 frame, the photo moving under it. The whole screen on a phone, a layer of its own on an iPad. */
export function CropEditor(props: CropEditorProps) {
  const { device } = props;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  if (device === 'phone')
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]} testID="demo.coverEditor.editor">
        <Body {...props} across={width - 2 * SIDE} foot={insets.bottom + FOOT} />
      </View>
    );

  const tall = Math.min(
    LAYER_TALLEST[device],
    height - insets.top - insets.bottom - 2 * LAYER_CLEAR,
  );

  return (
    <View style={styles.centred} pointerEvents="box-none">
      <View style={[styles.layer, { height: tall }]} testID="demo.coverEditor.editor">
        <Body
          {...props}
          across={frameAcross(PHOTOS[props.editor.photo], tall - LAYER_BAR - LAYER_CONTROLS)}
          foot={LAYER_FOOT}
        />
      </View>
    </View>
  );
}

function Body({
  device,
  editor,
  event,
  thirds,
  onFraming,
  onDone,
  onCancel,
  across,
  foot,
}: CropEditorProps & { across: number; foot: number }) {
  const W = useCoverWords();
  const language = useCoverLanguage();
  const phone = device === 'phone';
  const large = atAccessibilitySizes(useTextScale());
  const named = phone && large ? event : null;
  const about = named == null ? null : eventNamed(named, language);
  const { cue, onLine, ...way } = useWayToEvent(about);
  const heading = useArrival(editor.asking);
  const photo = PHOTOS[editor.photo];
  const resting = editorRests(editor);
  const sending = editor.sending != null;
  const act = (action: PhotoAction) => onFraming(acted(photo, editor.framing, action));
  const [heldFrom, setHeldFrom] = useState<number | null>(null);
  const spoken = zoomSpokenOf(editor.framing.zoom, { heldFrom, inColumn: large });
  const blur = blurLine(photo, spoken);
  const line = sending
    ? ({ kind: 'busy', words: W.uploading } as const)
    : editor.line != null
      ? ({ kind: 'fail', words: W[editor.line] } as const)
      : blur != null && !editor.opening
        ? ({ kind: 'heed', words: W[blur] } as const)
        : null;

  useReadOut(line?.words ?? null);

  const can = room(photo, editor.framing);
  const arrows = (
    <View style={styles.arrows}>
      {WAYS.map((way) => (
        <RoundButton
          key={way}
          glyph={WAY_GLYPH[way]}
          label={W[WAY_ACTION[way]]}
          live={can[way] && !resting}
          onPress={() => act(WAY_ACTION[way])}
          testID={`demo.coverEditor.editor.${way}`}
        />
      ))}
    </View>
  );
  const rail = (
    <ZoomRow
      photo={photo}
      framing={editor.framing}
      resting={resting}
      onFraming={onFraming}
      onHold={setHeldFrom}
    />
  );
  const reset = (
    <Pressable
      onPress={() => act('reset')}
      disabled={resting || !hasMoved(editor.framing)}
      style={({ pressed }) => [
        styles.resetTarget,
        (pressed || (!resting && !hasMoved(editor.framing))) && styles.rests,
      ]}
      accessibilityRole="button"
      accessibilityLabel={W.reset}
      accessibilityState={{ disabled: resting || !hasMoved(editor.framing) }}
      testID="demo.coverEditor.editor.reset"
    >
      <View style={styles.reset}>
        <KitMark name="undo" size={16} ink={tokens.colorAccent} weight={2.3} />
        <Words size={14} line={1.2} weight="semibold" ink={tokens.colorAccent}>
          {W.reset}
        </Words>
      </View>
    </Pressable>
  );
  const help = (
    <Words size={15} line={1.35} ink={tokens.colorInkSecondary} accessible>
      {W.help}
    </Words>
  );

  return (
    <>
      <EditorBar
        title={W.editor}
        titleRef={heading}
        about={about ?? undefined}
        beside={cue && { across: CUE_ACROSS, drawn: <EventCue {...cue} /> }}
        verb={{
          label: W.done,
          least: DONE_LEAST,
          on: !editor.opening,
          busy: sending ? W.uploading : null,
          onPress: onDone,
          testID: 'demo.coverEditor.editor.done',
        }}
        least={LAYER_BAR}
        onCancel={onCancel}
        hidden={editor.asking}
        testID="demo.coverEditor.editor"
      />
      <Stage
        photo={photo}
        editor={editor}
        thirds={thirds}
        across={across}
        line={large ? null : line}
        lineMost={phone ? across : 420}
        onFraming={onFraming}
        onHold={setHeldFrom}
        hidden={editor.asking}
      />
      <UnderPhoto
        {...way}
        foot={foot}
        said={large ? (line?.words ?? null) : null}
        hidden={editor.asking}
      >
        {large && line != null && <StageLine kind={line.kind} words={line.words} wide />}
        <View style={[styles.controls, resting && styles.rests]}>
          {!large && help}
          {phone ? (
            <>
              {rail}
              <View style={[styles.low, styles.lowPhone]}>
                {arrows}
                {reset}
              </View>
            </>
          ) : (
            <View style={styles.low}>
              {arrows}
              <View style={styles.railLayer}>{rail}</View>
              {reset}
            </View>
          )}
          {large && help}
        </View>
        {named != null && (
          <View {...hiddenBehind(true)} onLayout={onLine} testID="demo.coverEditor.editor.named">
            <EventNamed event={named} language={language} testID="demo.coverEditor.editor.event" />
          </View>
        )}
      </UnderPhoto>
    </>
  );
}

/** What stands under the photo: as tall as it needs, and scrolling once the photo is down to its frame. A line that comes in at its top is brought into sight. */
function UnderPhoto({
  scroll,
  onRoom,
  onOffset,
  foot,
  said,
  hidden,
  children,
}: {
  scroll: RefObject<ScrollViewInstance | null>;
  onRoom: (room: number) => void;
  onOffset: (offset: number) => void;
  foot: number;
  said: string | null;
  hidden: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const [{ box, content }, setSizes] = useState({ box: 0, content: 0 });
  const [offset, setOffset] = useState(0);
  const sizes = useRef<Sizes>({ box: 0, content: 0 });
  const { measured } = useBarFlash(scroll, sizes);
  const measure = (part: Partial<Sizes>) => {
    measured(part);
    setSizes(sizes.current);
  };

  useEffect(() => {
    if (said != null) scroll.current?.scrollTo({ y: 0, animated: !reduced });
  }, [said, reduced, scroll]);

  return (
    <View
      style={styles.under}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    >
      <ScrollView
        ref={scroll}
        style={styles.underScroll}
        contentContainerStyle={[styles.underBody, { paddingBottom: foot }]}
        alwaysBounceVertical={false}
        scrollEventThrottle={32}
        onLayout={({ nativeEvent }) => {
          measure({ box: nativeEvent.layout.height });
          onRoom(nativeEvent.layout.height);
        }}
        onContentSizeChange={(_, height) => measure({ content: height })}
        onScroll={({ nativeEvent }) => {
          setOffset(nativeEvent.contentOffset.y);
          onOffset(nativeEvent.contentOffset.y);
        }}
        testID="demo.coverEditor.editor.under"
      >
        {children}
      </ScrollView>
      {content - box - offset > foot && <FootFade />}
    </View>
  );
}

/** Android asks for 48 across to press, and these are drawn 44. */
const ROUND_REACH = 2;

function RoundButton({
  glyph,
  label,
  live,
  onPress,
  testID,
}: {
  glyph: 'back' | 'up' | 'down' | 'chevron' | 'minus' | 'plus';
  label: string;
  live: boolean;
  onPress: () => void;
  testID: string;
}) {
  const zoom = glyph === 'minus' || glyph === 'plus';

  return (
    <Pressable
      onPress={onPress}
      disabled={!live}
      hitSlop={ROUND_REACH}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !live }}
      testID={testID}
    >
      <KitMark
        name={glyph}
        size={zoom ? 19 : 20}
        ink={live ? tokens.colorInk : tokens.colorInkTertiary}
        weight={zoom ? 2 : 2.4}
      />
    </Pressable>
  );
}

/** What a pinch does, for one finger. The Photo control carries the zoom's value, so the rail is not read again. */
function ZoomRow({
  photo,
  framing,
  resting,
  onFraming,
  onHold,
}: {
  photo: Photo;
  framing: Framing;
  resting: boolean;
  onFraming: (framing: Framing) => void;
  onHold: (from: number | null) => void;
}) {
  const W = useCoverWords();
  const [across, setAcross] = useState(0);
  const held = useRef<{ x: number; share: number } | null>(null);
  const latest = useRef(framing);
  useEffect(() => {
    latest.current = framing;
  });
  const run = Math.max(1, across - KNOB);
  const at = railShare(framing.zoom) * run;
  const letGo = () => {
    held.current = null;
    onHold(null);
  };

  return (
    <View style={styles.zoomRow}>
      <RoundButton
        glyph="minus"
        label={W.zoomOut}
        live={zoomsOut(framing) && !resting}
        onPress={() => onFraming(acted(photo, framing, 'zoomOut'))}
        testID="demo.coverEditor.editor.zoomOut"
      />
      <View
        style={styles.rail}
        onLayout={(event: LayoutChangeEvent) => setAcross(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !resting}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          held.current = { x: event.nativeEvent.pageX, share: railShare(latest.current.zoom) };
          onHold(latest.current.zoom);
        }}
        onResponderMove={(event) => {
          if (held.current == null) return;
          const share = held.current.share + (event.nativeEvent.pageX - held.current.x) / run;
          onFraming(zoomed(photo, latest.current, zoomAtShare(share)));
        }}
        onResponderRelease={letGo}
        onResponderTerminate={letGo}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="demo.coverEditor.editor.rail"
      >
        <View style={styles.track} />
        <View style={[styles.track, styles.trackOn, { width: at + KNOB / 2 }]} />
        <View style={[styles.knob, { left: at }]} />
      </View>
      <RoundButton
        glyph="plus"
        label={W.zoomIn}
        live={zoomsIn(framing) && !resting}
        onPress={() => onFraming(acted(photo, framing, 'zoomIn'))}
        testID="demo.coverEditor.editor.zoomIn"
      />
    </View>
  );
}

function Stage({
  photo,
  editor,
  thirds,
  across,
  line,
  lineMost,
  onFraming,
  onHold,
  hidden,
}: {
  photo: Photo;
  editor: Editor;
  thirds: boolean;
  across: number;
  line: { kind: 'busy' | 'fail' | 'heed'; words: string } | null;
  lineMost: number;
  onFraming: (framing: Framing) => void;
  /** The zoom a touch began at, and null once every finger has lifted. */
  onHold: (from: number | null) => void;
  hidden: boolean;
}) {
  const W = useCoverWords();
  const language = useCoverLanguage();
  const [box, setBox] = useState({ across: 0, down: 0 });
  const [down, setDown] = useState(false);
  const [touched, setTouched] = useState(false);
  const [said, setSaid] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const corner = useRef({ x: 0, y: 0 });
  const latest = useRef(editor.framing);
  useEffect(() => {
    latest.current = editor.framing;
  });
  const resting = editorRests(editor);
  const { opening } = editor;

  useEffect(() => {
    if (!opening) return undefined;
    const later = setTimeout(() => setSaid(true), OPENING_SAID_MS);

    return () => clearTimeout(later);
  }, [opening]);

  const tall = across * FRAME_RATIO;
  const left = (box.across - across) / 2;
  const top = (box.down - tall) / 2;
  const size = drawn(photo, editor.framing.zoom);
  const actions = photoActions(photo, editor.framing, resting);

  const begin = (event: GestureResponderEvent) => {
    const now = fingers(event);
    if (now == null) return;
    gesture.current =
      now.count === 2
        ? {
            kind: 'pinch',
            start: latest.current,
            spread: now.spread,
            x: now.x,
            y: now.y,
            middle: {
              x: (now.x - corner.current.x - box.across / 2) / across,
              y: (now.y - corner.current.y - box.down / 2) / across,
            },
          }
        : { kind: 'drag', start: latest.current, x: now.x, y: now.y };
  };
  const move = (event: GestureResponderEvent) => {
    const now = fingers(event);
    const held = gesture.current;
    if (now == null || held == null) return;
    if ((now.count === 2) !== (held.kind === 'pinch')) {
      begin(event);
      return;
    }
    const x = (now.x - held.x) / across;
    const y = (now.y - held.y) / across;
    onFraming(
      held.kind === 'pinch'
        ? pinched(
            photo,
            held.start,
            held.spread === 0 ? 1 : now.spread / held.spread,
            held.middle,
            { x, y },
          )
        : shifted(photo, held.start, x, y),
    );
  };
  const end = () => {
    gesture.current = null;
    setDown(false);
    onHold(null);
  };

  return (
    <View
      style={[styles.stage, styles.grow, { minHeight: stageLeast(across) }]}
      onLayout={(event: LayoutChangeEvent) => {
        const { width, height } = event.nativeEvent.layout;
        setBox({ across: width, down: height });
      }}
    >
      <View
        style={StyleSheet.absoluteFill}
        accessible
        focusable={!resting}
        accessibilityRole="adjustable"
        accessibilityLabel={W.photo}
        accessibilityValue={{ text: zoomValue(language, editor.framing.zoom) }}
        accessibilityState={{ disabled: resting }}
        accessibilityElementsHidden={hidden}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'yes'}
        accessibilityActions={actions.map((name) =>
          name === 'zoomIn'
            ? { name: 'increment' }
            : name === 'zoomOut'
              ? { name: 'decrement' }
              : { name, label: W[name] },
        )}
        onAccessibilityAction={(event) => {
          const { actionName } = event.nativeEvent;
          const name =
            actionName === 'increment'
              ? 'zoomIn'
              : actionName === 'decrement'
                ? 'zoomOut'
                : actions.find((one) => one === actionName);
          if (name != null && actions.includes(name)) onFraming(acted(photo, latest.current, name));
        }}
        onKeyDown={(event) => {
          if (resting) return;
          const next = keyed(photo, latest.current, event.nativeEvent.key);
          if (next != null) onFraming(next);
        }}
        onStartShouldSetResponder={() => !resting}
        onMoveShouldSetResponder={() => !resting}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          setDown(true);
          onHold(latest.current.zoom);
          setTouched(true);
          const { pageX, pageY, locationX, locationY } = event.nativeEvent;
          corner.current = { x: pageX - locationX, y: pageY - locationY };
          begin(event);
        }}
        onResponderMove={move}
        onResponderRelease={end}
        onResponderTerminate={end}
        testID="demo.coverEditor.editor.photo"
      >
        {!opening && box.across > 0 && (
          <View
            style={{
              position: 'absolute',
              left: left + (-(size.across - 1) / 2 + editor.framing.x) * across,
              top: top + (-(size.down - FRAME_RATIO) / 2 + editor.framing.y) * across,
            }}
            pointerEvents="none"
          >
            <PhotoArt
              photo={editor.photo}
              across={size.across * across}
              down={size.down * across}
            />
          </View>
        )}
      </View>
      {box.across > 0 && (
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          accessibilityElementsHidden={hidden}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
        >
          {!opening && (
            <>
              <View
                style={[styles.veil, { left: 0, right: 0, top: 0, height: Math.max(0, top) }]}
              />
              <View style={[styles.veil, { left: 0, right: 0, top: top + tall, bottom: 0 }]} />
              <View style={[styles.veil, { left: 0, width: left, top, height: tall }]} />
              <View style={[styles.veil, { right: 0, width: left, top, height: tall }]} />
            </>
          )}
          <View
            style={[
              styles.frame,
              opening && styles.frameWaits,
              { left: left - 2, top: top - 2, width: across + 4, height: tall + 4 },
            ]}
          >
            {(down || (thirds && !touched)) && !opening && (
              <>
                <View style={[styles.third, styles.thirdDown, { left: across / 3 }]} />
                <View style={[styles.third, styles.thirdDown, { left: (across * 2) / 3 }]} />
                <View style={[styles.third, styles.thirdAcross, { top: tall / 3 }]} />
                <View style={[styles.third, styles.thirdAcross, { top: (tall * 2) / 3 }]} />
              </>
            )}
            {opening && said && (
              <View style={styles.openingSaid}>
                <TurningMark side={18} />
                <Words
                  size={15}
                  line={1.3}
                  weight="semibold"
                  ink={tokens.colorInkOnDark}
                  accessible
                  style={styles.hug}
                >
                  {W.opening}
                </Words>
              </View>
            )}
          </View>
          {line != null && (
            <View style={styles.line}>
              <StageLine kind={line.kind} words={line.words} most={lineMost} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: LOOK.page,
  },
  centred: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layer: {
    width: LAYER_ACROSS,
    maxWidth: '100%',
    overflow: 'hidden',
    borderRadius: LOOK.radiusLayer,
    backgroundColor: LOOK.page,
    boxShadow: LOOK.layer,
  },
  grow: { flex: 1, minWidth: 0 },
  rests: { opacity: 0.5 },
  pressed: { opacity: 0.6 },
  stage: { overflow: 'hidden', backgroundColor: tokens.colorInk },
  veil: { position: 'absolute', backgroundColor: LOOK.veil },
  frame: { position: 'absolute', borderWidth: 2, borderColor: '#FFFFFF' },
  frameWaits: {
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  openingSaid: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
  },
  hug: { flexShrink: 1, minWidth: 0 },
  third: { position: 'absolute', backgroundColor: LOOK.thirds },
  thirdDown: { top: 0, bottom: 0, width: 1 },
  thirdAcross: { left: 0, right: 0, height: 1 },
  line: { position: 'absolute', left: SIDE, right: SIDE, top: 10, alignItems: 'center' },
  under: { flexShrink: 1, minHeight: 0 },
  underScroll: { flexGrow: 0, flexShrink: 1 },
  underBody: { gap: COLUMN_GAP, paddingTop: 12, paddingHorizontal: SIDE },
  controls: { gap: 8 },
  low: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  lowPhone: { flexWrap: 'wrap', gap: 8 },
  arrows: { flexDirection: 'row', gap: 8 },
  round: {
    width: ROUND,
    height: ROUND,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: ROUND / 2,
    backgroundColor: tokens.colorCard,
  },
  zoomRow: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8 },
  railLayer: { flexBasis: 320, flexShrink: 1, minWidth: 0 },
  rail: { flex: 1, minWidth: 0, height: ROUND, justifyContent: 'center' },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 6,
    borderRadius: 3,
    backgroundColor: tokens.colorControlBorder,
  },
  trackOn: { right: undefined, backgroundColor: tokens.colorAccent },
  knob: {
    position: 'absolute',
    width: KNOB,
    height: KNOB,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: KNOB / 2,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  resetTarget: { minHeight: tokens.sizeHit, flexShrink: 0, justifyContent: 'center' },
  reset: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: tokens.colorAccentTint,
  },
});

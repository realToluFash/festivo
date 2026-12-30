import { type ReactNode, type RefObject, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { CoverFrame } from './CoverArt.tsx';
import {
  Card,
  DescribeField,
  Hair,
  Helper,
  Notice,
  PillButton,
  SwitchRow,
  UnsavedMark,
} from './CoverEditorKit.tsx';
import {
  DESCRIBE_MOST,
  type Flow,
  footOfWords,
  hasPhoto,
  isDraft,
  lineHeard,
  saysWebsiteUnderChange,
  saysWhatGuestsLose,
  sharedWhole,
  showsStale,
  showsSwitch,
  shownCover,
} from './coverEditorRules.ts';
import { type CoverWords, describeCount } from './coverEditorWords.ts';
import { useCoverLanguage, useCoverWords } from './CoverSpeech.tsx';
import type { PartSight } from './PartScroll.tsx';

export interface PartActions {
  onUpload: () => void;
  /** Upload from the old-details notice's own button. */
  onReplace: () => void;
  onAdjust: () => void;
  onRemove: () => void;
  onDescribe: (typed: string) => void;
  onGuests: (on: boolean) => void;
}

/** Where a screen reader goes back to from the crop. */
export interface CropOpeners {
  /** Upload a photo, or Change photo once there is one. */
  chooseRef: RefObject<ViewInstance | null>;
  adjustRef: RefObject<ViewInstance | null>;
}

/** What a screen reader hears for the frame: the description typed, or what the frame holds. */
export function frameLabel(flow: Flow, W: CoverWords): string {
  const cover = shownCover(flow);
  const typed = flow.described.trim();
  if (typed !== '') return typed;
  if (cover.kind === 'default') return W.theCover;
  if (cover.kind === 'whole' && cover.photo === 'card') return W.theCard;

  return flow.shown === 'pending' && sharedWhole(flow) ? W.theNewCard : W.theCrop;
}

function Measured({ children }: { children: (across: number) => ReactNode }) {
  const [across, setAcross] = useState(0);

  return (
    <View onLayout={(event) => setAcross(event.nativeEvent.layout.width)}>
      {across > 0 && children(across)}
    </View>
  );
}

function PhotoControls({
  flow,
  top,
  actions,
  chooseRef,
  adjustRef,
}: CropOpeners & { flow: Flow; top: number; actions: PartActions }) {
  const W = useCoverWords();
  const language = useCoverLanguage();
  const adjust = flow.shown === 'pending' && flow.pending != null;
  const busy = flow.saving != null;
  const whole = showsSwitch(flow);

  return (
    <>
      <View style={[styles.changeRow, { paddingTop: top }]}>
        <PillButton
          ref={chooseRef}
          label={W.change}
          glyph="camera"
          tight={adjust}
          off={busy}
          onPress={actions.onUpload}
          testID="demo.coverEditor.part.change"
        />
        {adjust && (
          <PillButton
            ref={adjustRef}
            label={W.adjust}
            glyph="fit"
            tight
            off={busy}
            onPress={actions.onAdjust}
            testID="demo.coverEditor.part.adjust"
          />
        )}
      </View>
      <View style={styles.hint}>
        <Helper whole>{W.hint}</Helper>
        {saysWebsiteUnderChange(flow) && <Helper whole>{W.onWeb}</Helper>}
      </View>
      <DescribeField
        label={W.describe}
        value={flow.described}
        help={whole && flow.guestsCanOpen ? W.cardHelp : W.describeHelp}
        counter={describeCount(language, [...flow.described].length, DESCRIBE_MOST)}
        off={busy}
        onChange={actions.onDescribe}
        testID="demo.coverEditor.part.describe"
      />
      {whole && (
        <>
          <Hair />
          <SwitchRow
            label={W.whole}
            help={W.wholeLine}
            on={flow.guestsCanOpen}
            off={busy}
            onChange={actions.onGuests}
            testID="demo.coverEditor.part.whole"
          />
        </>
      )}
      <Hair />
      <View style={styles.removeRow}>
        <PillButton
          label={W.remove}
          glyph="bin"
          off={busy}
          onPress={actions.onRemove}
          testID="demo.coverEditor.part.remove"
        />
        <View style={styles.across}>
          <Helper whole>{W.removeLine}</Helper>
        </View>
      </View>
    </>
  );
}

function keep(place: RefObject<number | null>, foot: number | null) {
  place.current = foot;
}

/** Cover photo's column: what is said at its top, the frame, what is said about the pick, then one card of controls. */
export function CoverPartBody({
  flow,
  title,
  actions,
  sight,
  opensOn,
  answer,
  chooseRef,
  replaceRef,
  adjustRef,
}: CropOpeners & {
  flow: Flow;
  /** The part's title, while the bar leaves it to the column. */
  title: ReactNode;
  actions: PartActions;
  replaceRef: RefObject<ViewInstance | null>;
  sight: PartSight;
  /** Set while the window opened on the warning: it takes a screen reader's focus there, which reads it, so it is not read out too. */
  opensOn: RefObject<TextHandle | null> | undefined;
  /** The save the line at its top answers, once one was made here. */
  answer: number | undefined;
}) {
  const W = useCoverWords();
  const notSaved = flow.line === 'notSaved' || flow.line === 'notSavedFirst';
  const notOpened = flow.line === 'notOpened';
  const loses = saysWhatGuestsLose(flow);
  const stacked = useStacked();

  return (
    <>
      {title}
      {notSaved && flow.line != null && (
        <Notice
          kind="fail"
          words={W[flow.line]}
          whole
          answer={answer}
          quiet={lineHeard(flow)}
          testID="demo.coverEditor.part.line"
        />
      )}
      {showsStale(flow) && (
        <Notice
          kind="heed"
          title={W.staleTitle}
          words={`${W.stale} ${W.onWeb}`}
          whole
          actions={[
            {
              label: W.replace,
              onPress: actions.onReplace,
              ref: replaceRef,
              testID: 'demo.coverEditor.part.replace',
            },
            {
              label: W.stopShowing,
              onPress: () => actions.onGuests(false),
              testID: 'demo.coverEditor.part.stop',
            },
          ]}
          testID="demo.coverEditor.part.stale"
        />
      )}
      <Measured>
        {(across) => (
          <View>
            <CoverFrame
              cover={shownCover(flow)}
              across={across}
              label={frameLabel(flow, W)}
              testID="demo.coverEditor.part.frame"
            />
            {isDraft(flow) && (
              <UnsavedMark
                preview={W.preview}
                unsaved={W.unsaved}
                previewRef={sight.preview}
                markRef={sight.mark}
              />
            )}
          </View>
        )}
      </Measured>
      {notOpened && (
        <Notice kind="fail" words={W.notOpened} whole testID="demo.coverEditor.part.line" />
      )}
      {loses && (
        <Notice
          kind="heed"
          words={flow.shown === 'removed' ? W.noViewer : `${W.noViewer} ${W.onWeb}`}
          wordsRef={sight.sentence}
          leads={stacked}
          quiet={opensOn != null}
          readRef={opensOn}
          onLines={({ nativeEvent }) => keep(sight.needed, footOfWords(nativeEvent.lines, W.loses))}
          testID="demo.coverEditor.part.loses"
        />
      )}
      <Card testID="demo.coverEditor.part.card">
        {hasPhoto(flow) ? (
          <PhotoControls
            flow={flow}
            top={8}
            actions={actions}
            chooseRef={chooseRef}
            adjustRef={adjustRef}
          />
        ) : (
          <>
            {notOpened ? (
              <View style={styles.noSentence} />
            ) : (
              <Words
                size={15}
                line={1.45}
                weight="medium"
                ink={tokens.colorInkSecondary}
                accessible
                style={styles.sentence}
              >
                {W.meshLine}
              </Words>
            )}
            <View style={styles.uploadLow}>
              <PillButton
                ref={chooseRef}
                label={W.upload}
                kind="primary"
                glyph="camera"
                off={flow.saving != null}
                onPress={actions.onUpload}
                testID="demo.coverEditor.part.upload"
              />
              <View style={styles.across}>
                <Helper whole>{W.hint}</Helper>
              </View>
            </View>
          </>
        )}
      </Card>
    </>
  );
}

/** New event's Cover photo card: the default cover beside the app's sentence until a photo is in, then the crop with the part's own buttons and field. */
export function NewEventCover({
  flow,
  actions,
  chooseRef,
  adjustRef,
}: CropOpeners & { flow: Flow; actions: PartActions }) {
  const W = useCoverWords();
  const stacked = useStacked();

  if (!hasPhoto(flow))
    return (
      <>
        {flow.line === 'notOpened' && (
          <View style={styles.formLine}>
            <Notice kind="fail" words={W.notOpened} whole testID="demo.coverEditor.part.line" />
          </View>
        )}
        <View style={[styles.formTop, stacked && styles.formTopStacked]}>
          <View style={styles.formThumb} />
          <Words
            size={15}
            line={1.35}
            ink={tokens.colorInkSecondary}
            accessible
            style={!stacked && styles.shrink}
          >
            {W.meshLine}
          </Words>
        </View>
        <View style={styles.formLow}>
          <PillButton
            ref={chooseRef}
            label={W.upload}
            glyph="camera"
            off={flow.saving != null}
            onPress={actions.onUpload}
            testID="demo.coverEditor.part.upload"
          />
          <View style={styles.across}>
            <Helper whole>{W.hint}</Helper>
          </View>
        </View>
      </>
    );

  return (
    <>
      <Measured>
        {(across) => (
          <View style={styles.formFrame}>
            <CoverFrame
              cover={shownCover(flow)}
              across={across}
              radius={12}
              label={frameLabel(flow, W)}
              testID="demo.coverEditor.part.frame"
            />
          </View>
        )}
      </Measured>
      <PhotoControls
        flow={flow}
        top={12}
        actions={actions}
        chooseRef={chooseRef}
        adjustRef={adjustRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  shrink: { flex: 1, minWidth: 0 },
  across: { alignSelf: 'stretch' },
  changeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  hint: { gap: 2, paddingTop: 8, paddingBottom: 4 },
  removeRow: { alignItems: 'flex-start', gap: 6, paddingTop: 12, paddingBottom: 8 },
  sentence: { paddingTop: 8, paddingBottom: 12 },
  noSentence: { height: 8 },
  uploadLow: { alignItems: 'flex-start', gap: 8, paddingBottom: 10 },
  formLine: { paddingTop: 8 },
  formTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
    paddingBottom: 12,
  },
  formTopStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  formThumb: {
    width: 112,
    height: 63,
    flexShrink: 0,
    borderRadius: 10,
    backgroundColor: '#5A3DF0',
    backgroundImage: 'linear-gradient(135deg, #5A3DF0 0%, #6A3FE0 55%, #8A42C8 100%)',
  },
  formLow: { alignItems: 'flex-start', gap: 8, paddingBottom: 12 },
  formFrame: { paddingTop: 8 },
});

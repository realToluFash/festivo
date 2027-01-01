import { type ReactNode, type RefObject, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import type { SwatchName } from '../coverChoice/coverChoiceRules.ts';
import { withColour } from '../coverChoice/coverChoiceWords.ts';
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
  type Choice,
  DESCRIBE_MOST,
  type Flow,
  footOfWords,
  hasPhoto,
  isDraft,
  lineHeard,
  missing,
  saysWebsiteUnderChange,
  saysWhatGuestsLose,
  sharedWhole,
  showsStale,
  showsSwitch,
  shownCover,
  takesPhoto,
} from './coverEditorRules.ts';
import { type CoverWords, describeCount } from './coverEditorWords.ts';
import { useCoverLanguage, useCoverWords } from './CoverSpeech.tsx';
import { CoverChoices, InfoLine, NoColourYet, SwatchPicker } from './CoverColour.tsx';
import type { PartSight } from './PartScroll.tsx';

export interface PartActions {
  onChoice: (choice: Choice) => void;
  onSwatch: (swatch: SwatchName) => void;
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
  if (cover.kind === 'default') return W.theCover;
  if (cover.kind === 'colour') return `${W.theCover}. ${withColour(W, 'rowColour', cover.swatch)}`;
  const typed = flow.described.trim();
  if (typed !== '') return typed;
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

/** The frame, or the gap a colour will fill. */
function Framed({ flow, across, radius }: { flow: Flow; across: number; radius?: number }) {
  const W = useCoverWords();

  return missing(flow) === 'swatch' ? (
    <NoColourYet across={across} radius={radius} />
  ) : (
    <CoverFrame
      cover={shownCover(flow)}
      across={across}
      radius={radius}
      label={frameLabel(flow, W)}
      testID="demo.coverEditor.part.frame"
    />
  );
}

/** Default, Photo or Colour, then what the chosen one needs. `refused` is New event's: Create was pressed before the choice was finished. */
function ChoiceControls({
  flow,
  actions,
  chooseRef,
  adjustRef,
  quiet = false,
  refused = false,
}: CropOpeners & { flow: Flow; actions: PartActions; quiet?: boolean; refused?: boolean }) {
  const W = useCoverWords();
  const needs = missing(flow);
  const off = flow.saving != null;

  return (
    <>
      <CoverChoices on={flow.choice} off={off} onPick={actions.onChoice} />
      <Hair />
      {flow.choice === 'default' && !quiet && (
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
      {flow.choice === 'colour' && (
        <SwatchPicker on={flow.swatch} off={off} onPick={actions.onSwatch} />
      )}
      {flow.choice === 'photo' &&
        (hasPhoto(flow) ? (
          <PhotoControls
            flow={flow}
            top={12}
            actions={actions}
            chooseRef={chooseRef}
            adjustRef={adjustRef}
          />
        ) : (
          <View style={styles.uploadLow}>
            <PillButton
              ref={chooseRef}
              label={W.upload}
              kind="primary"
              glyph="camera"
              off={off}
              onPress={actions.onUpload}
              testID="demo.coverEditor.part.upload"
            />
            <View style={styles.across}>
              <Helper whole>{W.hint}</Helper>
            </View>
          </View>
        ))}
      {needs != null && (
        <InfoLine refused={refused} testID="demo.coverEditor.part.needs">
          {needs === 'swatch' ? W.needsSwatch : W.needsPhoto}
        </InfoLine>
      )}
      {takesPhoto(flow) != null && (
        <InfoLine testID="demo.coverEditor.part.takes">
          {takesPhoto(flow) === 'colour' ? W.colourTakesPhoto : W.defaultTakesPhoto}
        </InfoLine>
      )}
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
            <Framed flow={flow} across={across} />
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
          words={flow.choice !== 'photo' ? W.noViewer : `${W.noViewer} ${W.onWeb}`}
          wordsRef={sight.sentence}
          leads={stacked}
          quiet={opensOn != null}
          readRef={opensOn}
          onLines={({ nativeEvent }) => keep(sight.needed, footOfWords(nativeEvent.lines, W.loses))}
          testID="demo.coverEditor.part.loses"
        />
      )}
      <Card testID="demo.coverEditor.part.card">
        <ChoiceControls
          flow={flow}
          actions={actions}
          chooseRef={chooseRef}
          adjustRef={adjustRef}
          quiet={notOpened}
        />
      </Card>
    </>
  );
}

/** New event's Cover card: the frame, then the same choice and controls as a saved event's. It starts on Default. */
export function NewEventCover({
  flow,
  actions,
  chooseRef,
  adjustRef,
  refused = false,
}: CropOpeners & { flow: Flow; actions: PartActions; refused?: boolean }) {
  const W = useCoverWords();

  return (
    <>
      {flow.line === 'notOpened' && (
        <View style={styles.formLine}>
          <Notice kind="fail" words={W.notOpened} whole testID="demo.coverEditor.part.line" />
        </View>
      )}
      <Measured>
        {(across) => (
          <View style={styles.formFrame}>
            <Framed flow={flow} across={across} radius={12} />
          </View>
        )}
      </Measured>
      <ChoiceControls
        flow={flow}
        actions={actions}
        chooseRef={chooseRef}
        adjustRef={adjustRef}
        refused={refused}
      />
    </>
  );
}

const styles = StyleSheet.create({
  across: { alignSelf: 'stretch' },
  changeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  hint: { gap: 2, paddingTop: 8, paddingBottom: 4 },
  removeRow: { alignItems: 'flex-start', gap: 6, paddingTop: 12, paddingBottom: 8 },
  sentence: { paddingTop: 12, paddingBottom: 12 },
  uploadLow: { alignItems: 'flex-start', gap: 8, paddingTop: 12, paddingBottom: 10 },
  formLine: { paddingTop: 8 },
  formFrame: { paddingTop: 8, paddingBottom: 4 },
});

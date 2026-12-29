import { SECTION_COLOURS, type SeatingPlan } from '@soirely/api-client';
import { type ReactNode, type RefObject, useRef } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { sectionLine } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { type KitGlyph, KitMark, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { ErrorLine } from '../writeToGuests/WriteParts.tsx';
import {
  type Pad,
  type SectionForm,
  type Settings,
  type Step,
  busy,
  canChange,
} from './seatingPad.ts';
import { PickRow, Swatch } from './SeatingPadPopover.tsx';
import { problemWords, roomProblem } from './seatingPadProblem.ts';
import { BesideFirstLine, PadFacts, PadWords, usePadGrown } from './SeatingPadWords.tsx';
import { Ask } from './SeatingRoomAsk.tsx';
import type { Side } from './seatingRoomFlow.ts';
import {
  INK2,
  OfflineLine,
  RoomHeading,
  Rule,
  SwitchLine,
  VerbPill,
  shared,
} from './SeatingRoomParts.tsx';
import { placeAt, readRoom, withPreset } from './seatingRoomRules.ts';
import { Sheet } from './SeatingRoomSheet.tsx';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { Labelled, RoomForm, SizeField, useProblem } from './SeatingRoomStart.tsx';
import { type Sizes, placeCalled, story, tied } from './seatingRoomWords.ts';

const SWATCH = 18;

interface SheetProps {
  pad: Pad;
  plan: SeatingPlan;
  settings: Settings;
  sizes: Sizes;
  /** For a link that opens on them. */
  presetsOpen: boolean;
  act: (step: Step) => void;
}

/** The room's own form, and one of its sections on a page over it. */
export function SettingsSheet(props: SheetProps) {
  const { t, language } = useSpeech();
  const { pad, settings, sizes, presetsOpen, act } = props;
  const { floor, ask } = pad;
  const { draft, snap, checked, refused, section, failed } = settings;
  const read = readRoom(draft, floor.system, language);
  const problemOf = useProblem(sizes);
  const speech = useSpeech();
  const fields: Record<Side, RefObject<TextInputInstance | null>> = {
    width: useRef<TextInputInstance>(null),
    length: useRef<TextInputInstance>(null),
  };
  const held = busy(pad);
  const save = () => {
    act(section == null ? { pad: 'saveRoom', locale: language } : { pad: 'saveSection' });
    const wrong = (['width', 'length'] as const).find((side) => read[side].kind !== 'cm');
    if (section == null && wrong != null) fields[wrong].current?.focus();
    else putKeysAway();
  };
  const title =
    section == null
      ? t('seating.roomSettings')
      : section.id == null
        ? t('seating.addSection')
        : t('seating.editNamed', { name: sectionNamed(props.plan, section.id) });

  return (
    <Sheet
      title={title}
      back={t(section == null ? 'seating.cancel' : 'seating.back')}
      covered={ask != null}
      page={section == null ? 'room' : 'section'}
      onClose={() =>
        act(section == null ? { pad: 'settings', draft: null } : { pad: 'section', form: null })
      }
      end={
        <VerbPill
          label={t('guestList.save')}
          said={`${t('guestList.save')}, ${title}`}
          off={!floor.online}
          busy={held}
          onPress={save}
          testID="demo.seatingPad.settings.save"
        />
      }
      testID="demo.seatingPad.settings"
    >
      {!floor.online && <OfflineLine />}
      {failed != null && !held && (
        <Notice
          kind="fail"
          words={t('seating.notSaved')}
          answer={failed}
          testID="demo.seatingPad.settings.failed"
        />
      )}
      {section == null ? (
        <>
          <RoomForm
            draft={draft}
            problems={{
              width: checked ? problemOf('width', read.width) : null,
              length: checked ? problemOf('length', read.length) : null,
            }}
            refused={refused == null ? null : roomProblem(speech, sizes, refused)}
            fields={fields}
            held={held}
            sizes={sizes}
            presetsOpen={presetsOpen}
            onDraft={(typed) => act({ pad: 'draft', draft: typed })}
            onPreset={(preset) =>
              act({ pad: 'draft', draft: withPreset(draft, preset, sizes.written) })
            }
          />
          <View style={[shared.card, styles.snap]}>
            <SwitchLine
              label={t('seating.snap')}
              size={17}
              on={snap}
              off={held}
              onChange={(on) => act({ pad: 'draftSnap', snap: on })}
              testID="demo.seatingPad.settings.snap"
            />
          </View>
          <Sections plan={props.plan} off={held} act={act} />
          <InkAction
            glyph="x"
            label={t('seating.deletePlan')}
            off={!canChange(pad)}
            onPress={() => act({ pad: 'ask', ask: { kind: 'deletePlan' } })}
            testID="demo.seatingPad.settings.deletePlan"
          />
        </>
      ) : (
        <SectionPage {...props} form={section} />
      )}
    </Sheet>
  );
}

function sectionNamed(plan: SeatingPlan, id: string): string {
  return plan.sections.find((one) => one.id === id)?.name ?? '';
}

function Sections({
  plan,
  off,
  act,
}: {
  plan: SeatingPlan;
  off: boolean;
  act: (step: Step) => void;
}) {
  const { t } = useSpeech();
  const grown = usePadGrown();
  const mark = useMarkSize(18);
  const plus = useMarkSize(20);
  const { sections } = plan;

  return (
    <View style={[shared.card, styles.card]}>
      <RoomHeading
        words={tied(t('seating.sectionsCount', { count: sections.length }))}
        icon="cards"
      />
      {sections.length === 0 && (
        <Words size={15} line={1.45} ink={INK2} accessible>
          {t('seating.noSections')}
        </Words>
      )}
      <View>
        {sections.map((section) => {
          const line = sectionLine(t, section);
          const { id, name, colour } = section;

          return (
            <View key={id}>
              <Pressable
                onPress={() => act({ pad: 'section', form: { id, name, colour } })}
                disabled={off}
                style={({ pressed }) => [
                  styles.section,
                  grown && styles.sectionGrown,
                  pressed && shared.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${t('seating.editNamed', { name })}, ${line}`}
                testID={`demo.seatingPad.settings.section.${id}`}
              >
                <AtFirstLine on={grown} words={17} mark={SWATCH}>
                  <Swatch colour={colour} side={SWATCH} />
                </AtFirstLine>
                <View style={styles.sectionWords}>
                  <PadWords size={17} line={1.3}>
                    {name}
                  </PadWords>
                  <PadFacts size={13} line={1.3} ink={INK2} figures>
                    {line}
                  </PadFacts>
                </View>
                <AtFirstLine on={grown} words={17} mark={mark}>
                  <KitMark name="chevron" size={mark} ink={tokens.colorInkTertiary} weight={2.2} />
                </AtFirstLine>
              </Pressable>
              <Rule />
            </View>
          );
        })}
        <Pressable
          onPress={() =>
            act({ pad: 'section', form: { id: null, name: '', colour: nextColour(plan) } })
          }
          disabled={off}
          style={({ pressed }) => [styles.add, pressed && shared.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('seating.addASection')}
          testID="demo.seatingPad.settings.addSection"
        >
          <MarkedLine
            mark={<KitMark name="plus" size={plus} ink={tokens.colorAccent} weight={2.4} />}
            gap={10}
            size={17}
            line={1.3}
            ink={tokens.colorAccent}
          >
            {t('seating.addASection')}
          </MarkedLine>
        </Pressable>
      </View>
    </View>
  );
}

/** The first one no other section has, so two are told apart without choosing. */
function nextColour({ sections }: SeatingPlan): SectionForm['colour'] {
  return (
    SECTION_COLOURS.find((colour) => sections.every((one) => one.colour !== colour)) ??
    SECTION_COLOURS[0]
  );
}

/** The app edits a section's name and its colour in the same place; the boards do not draw it. */
function SectionPage({ pad, plan, form, act }: SheetProps & { form: SectionForm }) {
  const speech = useSpeech();
  const { t } = speech;
  const { id, name, colour, problem } = form;
  const held = busy(pad);

  return (
    <>
      <View style={[shared.card, styles.card]}>
        <Labelled label={t('seating.name')} required>
          <SizeField
            label={t('seating.name')}
            value={name}
            wrong={problem != null}
            held={held}
            onChange={(typed) => act({ pad: 'draftSection', form: { name: typed } })}
            testID="demo.seatingPad.section.name"
          />
        </Labelled>
        {problem != null && (
          <ErrorLine
            words={tied(
              problemWords(speech, plan, problem, { kind: 'section', placeId: null, name }),
            )}
            testID="demo.seatingPad.section.error"
          />
        )}
      </View>
      <View style={[shared.card, styles.colours]}>
        <Words
          size={15}
          weight="semibold"
          accessible
          accessibilityRole="header"
          style={styles.coloursHead}
        >
          {t('seating.colour')}
        </Words>
        <View accessibilityRole="radiogroup">
          {SECTION_COLOURS.map((one) => (
            <PickRow
              key={one}
              label={t(`seating.colours.${one}`)}
              on={one === colour}
              lead={<Swatch colour={one} side={SWATCH} />}
              off={held}
              onPress={() => act({ pad: 'draftSection', form: { colour: one } })}
              testID={`demo.seatingPad.section.colour.${one}`}
            />
          ))}
        </View>
      </View>
      {id != null && (
        <InkAction
          glyph="x"
          label={t('seating.deleteSectionDots')}
          off={!canChange(pad)}
          onPress={() => act({ pad: 'ask', ask: { kind: 'deleteSection', id } })}
          testID="demo.seatingPad.section.delete"
        />
      )}
    </>
  );
}

function InkAction({
  glyph,
  label,
  off,
  onPress,
  testID,
}: {
  glyph: KitGlyph;
  label: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.ink, (pressed || off) && shared.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <MarkedLine
        mark={<KitMark name={glyph} size={mark} ink={tokens.colorInk} weight={2.4} />}
        gap={8}
        size={15}
        line={1.25}
        ink={tokens.colorInk}
      >
        {label}
      </MarkedLine>
    </Pressable>
  );
}

function MarkedLine({
  mark,
  gap,
  size,
  line,
  ink,
  children,
}: {
  mark: ReactNode;
  gap: number;
  size: number;
  line: number;
  ink: string;
  children: string;
}) {
  const grown = usePadGrown();

  return (
    <View style={[styles.marked, { gap }, grown && styles.sectionGrown]}>
      {grown ? (
        <BesideFirstLine size={size} line={line}>
          {mark}
        </BesideFirstLine>
      ) : (
        mark
      )}
      <Words size={size} line={line} weight="semibold" ink={ink} style={shared.shrink}>
        {children}
      </Words>
    </View>
  );
}

/** Before anything goes: what it is called, and what becomes of whoever sits there. */
export function DeleteAsk({
  pad,
  plan,
  act,
}: {
  pad: Pad;
  plan: SeatingPlan;
  act: (step: Step) => void;
}): ReactNode {
  const { t } = useSpeech();
  const { ask, floor } = pad;
  if (ask == null) return null;
  const asked = {
    busy: busy(pad) || !floor.online,
    saving: busy(pad),
    onGo: () => act({ pad: 'delete' }),
    onKeep: () => act({ pad: 'ask', ask: null }),
    testID: 'demo.seatingPad.ask',
  };
  if (ask.kind === 'deletePlan') {
    const seated = plan.guests.filter(({ seat }) => seat != null).length;

    return (
      <Ask
        title={t('seating.deletePlanAsk')}
        line={
          seated === 0
            ? t('seating.deletePlanNobody')
            : t('seating.deletePlanSeated', { count: seated })
        }
        go={t('seating.deletePlan')}
        {...asked}
      />
    );
  }
  if (ask.kind === 'deleteSection') {
    const name = sectionNamed(plan, ask.id);

    return (
      <Ask
        title={t('seating.deleteNamed', { name })}
        line={t('seating.sectionStays')}
        go={t('seating.deleteNamedGo', { name })}
        {...asked}
      />
    );
  }
  const item = placeAt(plan, ask.id);
  if (item == null) return null;
  const name = placeCalled(t, plan, ask.id);
  const here = plan.guests.filter(({ seat }) => seat?.id === ask.id).length;

  return (
    <Ask
      title={t('seating.deleteNamed', { name: tied(name) })}
      line={here === 0 ? t('seating.nobodySeated') : t('seating.seatedHereGoBack', { count: here })}
      warning={item.kind === 'table' && here > 0 ? story(t, 'noUndo') : undefined}
      go={t('seating.deleteNamedGo', { name })}
      {...asked}
    />
  );
}

const styles = StyleSheet.create({
  snap: { paddingVertical: 4 },
  card: { gap: 10, paddingVertical: 14, paddingHorizontal: 16 },
  section: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  sectionGrown: { alignItems: 'flex-start' },
  sectionWords: { flex: 1, minWidth: 0, gap: 1 },
  add: { minHeight: 52, flexDirection: 'row', alignItems: 'center' },
  marked: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  colours: { overflow: 'hidden', paddingVertical: 10 },
  coloursHead: { paddingVertical: 4, paddingHorizontal: 16 },
  ink: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
});

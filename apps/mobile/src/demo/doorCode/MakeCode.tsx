import { type RefObject, useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';

import { Field, focusChecked, TextField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import {
  moveScreenReaderFocus,
  type ScreenReaderTarget,
} from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { MomentBox, pick, type Picking, PickerLayer } from '../datePicker/MomentPick.tsx';
import { AlertLine } from '../events/EventEdits.tsx';
import { HELD_MS, LEVEL_LINES } from '../people/PeopleSample.ts';
import { AdultGuidance } from '../staffAge/AdultConfirm.tsx';
import { DoneAction, RoleLayer } from '../../components/PeopleParts.tsx';
import { RoleChoices } from '../../components/RoleChoices.tsx';
import {
  FocusedScreen,
  type Layer,
  Row,
  RowList,
  SectionHead,
  TextAction,
} from '../../components/Summary.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import {
  clockWords,
  CODE_ROLES,
  type CodeForm,
  type CodeRole,
  dayWords,
  earlierEnds,
  type Ends,
  endMoment,
  endsRowLine,
  EVENT,
  firstProblem,
  formProblems,
  JOB_MOST,
  type MakeStart,
  placesFree,
  type Shift,
  shiftOf,
  shiftWords,
} from './DoorCodeModel.ts';
import { jobCount, setBy, W } from './DoorCodeWords.ts';
import { SEND_MS } from './HoldItUp.tsx';

/** Make a door code: Cancel · Door code · Make, a whole screen on a phone and the 540 sheet on an iPad; checked before it is sent. */
export function MakeCode({
  open,
  start,
  shifts,
  locale,
  opener,
  onClose,
  onMade,
}: {
  open: boolean;
  start: MakeStart;
  /** The shifts a code may name, by scheduled start. */
  shifts: readonly Shift[];
  locale: string;
  opener: RefObject<ScreenReaderTarget | null>;
  onClose: () => void;
  onMade: (form: CodeForm) => void;
}) {
  const [form, setForm] = useState(start.form);
  const [problems, setProblems] = useState(start.problems);
  const [failed, setFailed] = useState(start.failed);
  const [refused, setRefused] = useState(start.refused === true);
  const [sending, setSending] = useState(start.sending !== 'idle');
  const [draft, setDraft] = useState<Ends | null>(start.endsDraft);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [shiftDraft, setShiftDraft] = useState<{ id: string | null } | null>(
    start.shiftsOpen === true ? { id: start.form.shift } : null,
  );
  const held = useRef(start.sending === 'held');
  const capField = useRef<TextInputInstance>(null);
  const endsRow = useRef<ViewInstance>(null);
  const made = useRef(onMade);

  useEffect(() => {
    made.current = onMade;
  }, [onMade]);

  useEffect(() => {
    if (!sending) return;
    const answer = setTimeout(() => made.current(form), held.current ? HELD_MS : SEND_MS);
    held.current = false;

    return () => clearTimeout(answer);
  }, [sending, form]);

  function make(): void {
    if (sending) return;
    const found = formProblems(form);
    setProblems(found);
    const first = firstProblem(found);
    if (first === 'cap') {
      focusChecked(capField);
      return;
    }
    if (first === 'ends') {
      moveScreenReaderFocus(endsRow.current);
      return;
    }
    setFailed(false);
    setRefused(false);
    setSending(true);
  }

  function closeEnds(): void {
    if (draft == null) return;
    setForm((now) => ({ ...now, ends: draft }));
    setProblems((now) => ({ ...now, ends: null }));
    setDraft(null);
  }

  function closeShift(): void {
    if (shiftDraft == null) return;
    setForm((now) => ({ ...now, shift: shiftDraft.id }));
    setShiftDraft(null);
  }

  const picked = shiftOf(form.shift, shifts);
  const take = (next: { date: string; time: string }) =>
    setDraft(earlierEnds(next.date, next.time));
  const earlier = draft != null && draft.kind === 'earlier' ? draft : null;
  const choose = (mode: 'date' | 'time') => {
    const at = earlier ?? endMoment({ kind: 'event' });
    pick(
      {
        title: mode === 'date' ? W.day : W.time,
        mode,
        field: at,
        written: (day) => dayWords(day, locale),
        take,
      },
      setPicking,
    );
  };
  const shiftLayer: Layer | null =
    shiftDraft == null
      ? null
      : {
          layer: (
            <RoleLayer closeLabel="Close" onClose={closeShift}>
              <View style={styles.layerHead}>
                <Text size={18} weight="bold" accessibilityRole="header" style={styles.grow}>
                  {W.shift}
                </Text>
                <DoneAction label="Done" onPress={closeShift} testID="door.make.shift.done" />
              </View>
              <View accessibilityRole="radiogroup">
                <RowList
                  items={[
                    { id: null, title: W.noShift, line: undefined },
                    ...shifts.map((one) => ({
                      id: one.id,
                      title: shiftWords(one, locale),
                      line: placesFree(one),
                    })),
                  ].map(({ id, title, line }) => ({
                    key: id ?? 'none',
                    row: (
                      <Row
                        title={title}
                        line={line}
                        accent={shiftDraft.id === id}
                        trail={<RadioMark on={shiftDraft.id === id} />}
                        onPress={() => setShiftDraft({ id })}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: shiftDraft.id === id }}
                        testID={`door.make.shift.${id ?? 'none'}`}
                      />
                    ),
                  }))}
                />
              </View>
            </RoleLayer>
          ),
          onClose: closeShift,
        };
  const over: Layer | null =
    shiftLayer ??
    (draft == null
      ? null
      : {
          layer: (
            <>
              <RoleLayer closeLabel="Close" onClose={closeEnds}>
                <View style={styles.layerHead}>
                  <Text size={18} weight="bold" accessibilityRole="header" style={styles.grow}>
                    {W.ends}
                  </Text>
                  <DoneAction label="Done" onPress={closeEnds} testID="door.make.ends.done" />
                </View>
                <View accessibilityRole="radiogroup">
                  <RowList
                    items={[
                      {
                        key: 'event',
                        row: (
                          <Row
                            title={W.whenEventEnds}
                            line={`${dayWords(EVENT.day, locale)}, ${clockWords(EVENT.ends, locale)}`}
                            accent={draft.kind === 'event'}
                            trail={<RadioMark on={draft.kind === 'event'} />}
                            onPress={() => setDraft({ kind: 'event' })}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: draft.kind === 'event' }}
                            testID="door.make.ends.event"
                          />
                        ),
                      },
                      {
                        key: 'earlier',
                        row: (
                          <Row
                            title={W.earlier}
                            line={W.earlierLine}
                            accent={draft.kind === 'earlier'}
                            trail={<RadioMark on={draft.kind === 'earlier'} />}
                            onPress={() =>
                              setDraft(
                                earlier ?? { kind: 'earlier', date: EVENT.day, time: '18:00' },
                              )
                            }
                            accessibilityRole="radio"
                            accessibilityState={{ checked: draft.kind === 'earlier' }}
                            testID="door.make.ends.earlier"
                          />
                        ),
                      },
                    ]}
                  />
                </View>
                {earlier != null && (
                  <View style={styles.moment}>
                    <View style={styles.labelled}>
                      <Text size={15} weight="medium" accessible={false}>
                        {W.day}
                      </Text>
                      <MomentBox
                        label={W.day}
                        mode="date"
                        value={earlier.date}
                        locale={locale}
                        year={false}
                        onPress={() => choose('date')}
                        testID="door.make.ends.day"
                      />
                    </View>
                    <View style={styles.labelled}>
                      <Text size={15} weight="medium" accessible={false}>
                        {W.time}
                      </Text>
                      <MomentBox
                        label={W.time}
                        mode="time"
                        value={earlier.time}
                        locale={locale}
                        onPress={() => choose('time')}
                        testID="door.make.ends.time"
                      />
                    </View>
                  </View>
                )}
              </RoleLayer>
              {picking != null && (
                <PickerLayer picking={picking} locale={locale} onClose={() => setPicking(null)} />
              )}
            </>
          ),
          onClose: picking != null ? () => setPicking(null) : closeEnds,
        });

  return (
    <FocusedScreen
      open={open}
      title={W.doorCode}
      verb={{
        label: sending ? W.making : W.make,
        on: !sending,
        busy: sending,
        onPress: make,
        testID: 'door.make.make',
      }}
      waits={sending}
      onCancel={onClose}
      cancelTestID="door.make.cancel"
      opener={opener}
      over={over}
      testID="door.make"
    >
      {refused && !sending && <Said words={W.runRefused} interrupts />}
      {failed && (
        <View style={styles.failed}>
          <Said words={W.makeFailed} interrupts />
          <TextAction label={W.tryAgain} onPress={make} testID="door.make.tryAgain" />
        </View>
      )}
      <AdultGuidance testID="door.make.adults" />
      <View>
        <SectionHead title={W.shift} />
        {shifts.length === 0 ? (
          <Row
            title={W.noShift}
            line={W.noShiftRoom}
            off
            onPress={() => undefined}
            accessibilityLabel={`${W.shift}. ${W.noShift}. ${W.noShiftRoom}`}
            testID="door.make.shift"
          />
        ) : (
          <Row
            title={
              picked == null ? W.noShift : `${shiftWords(picked, locale)} · ${placesFree(picked)}`
            }
            line={picked == null ? W.noShiftLine : W.shiftLine}
            trail={<Glyph name="down" size={18} ink={tokens.colorAccentText} weight={2.3} />}
            onPress={() => setShiftDraft({ id: form.shift })}
            testID="door.make.shift"
          />
        )}
      </View>
      <View>
        <SectionHead title={W.theirRole} />
        {picked == null ? (
          <View accessibilityRole="radiogroup">
            <RoleChoices
              roles={CODE_ROLES}
              picked={form.role}
              lines={LEVEL_LINES}
              off={{ roles: ['Can edit'], line: W.noEdit }}
              onPick={(role) => {
                if (role !== 'Can edit') setForm((now) => ({ ...now, role: role as CodeRole }));
              }}
              testID="door.make.role"
            />
          </View>
        ) : (
          <Row
            title={picked.level}
            line={setBy(picked.job)}
            lead={<Glyph name="lock" size={16} ink={tokens.colorInkSecondary} weight={2.3} />}
            accessibilityLabel={`${W.theirRoleSaid}: ${picked.level}. ${setBy(picked.job)}`}
            testID="door.make.role.set"
          />
        )}
      </View>
      <Field label={W.jobLabel} help={jobCount(form.job)}>
        <TextField
          value={form.job}
          onChangeText={(job) => setForm((now) => ({ ...now, job }))}
          maxLength={JOB_MOST}
          autoCapitalize="sentences"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => capField.current?.focus()}
          submitting={sending}
          accessibilityLabel={W.jobLabel}
          testID="door.make.job"
        />
      </Field>
      <Field
        label={W.howMany}
        error={problems.cap}
        help={problems.cap == null ? W.howManyHelp : undefined}
      >
        <TextField
          ref={capField}
          value={form.cap}
          onChangeText={(cap) => {
            setForm((now) => ({ ...now, cap }));
            if (problems.cap != null) setProblems((now) => ({ ...now, cap: null }));
          }}
          wrong={problems.cap != null}
          keyboardType="number-pad"
          autoFocus={problems.cap != null}
          submitting={sending}
          accessibilityLabel={W.howMany}
          testID="door.make.cap"
        />
      </Field>
      <View>
        <Row
          ref={endsRow}
          title={W.ends}
          line={endsRowLine(form.ends, locale)}
          trail={<Glyph name="down" size={18} ink={tokens.colorAccentText} weight={2.3} />}
          invalid={problems.ends != null}
          onPress={() => setDraft(form.ends)}
          testID="door.make.ends"
        />
        {problems.ends != null && <Said words={problems.ends} />}
      </View>
    </FocusedScreen>
  );
}

/** A refusal under its row, or the failure at the form's top, read out as it comes. */
function Said({ words, interrupts = false }: { words: string; interrupts?: boolean }) {
  useReadOut(words, { interrupts });

  return <AlertLine text={words} />;
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  layerHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  moment: { flexDirection: 'row', gap: tokens.spaceLg },
  labelled: { flex: 1, minWidth: 0, gap: tokens.spaceXs },
  failed: { alignItems: 'flex-start' },
});

import { Field, TextField } from '../../components/Field.tsx';
import { nameProblem } from '../guests/GuestsModel.ts';
import { NW, type Needs, type NeedsField } from '../guests/GuestNeeds.ts';
import { BringRefused, MissingSummary } from '../requiredFields/RequiredParts.tsx';
import { type ShownErrors, shownCheck } from '../requiredFields/formErrorRules.ts';
import { summaryOf } from '../requiredFields/requiredFieldsRules.ts';
import { Card, type FieldKit, NeedsChoices, PrivateNote, Shown } from './AddGuestParts.tsx';
import { OverSheet } from './AddGuestShell.tsx';
import {
  AW,
  FIELD_LABELS,
  FORM_ORDER,
  type FormField,
  fixSummary,
  needsErrors,
  needsNoted,
} from './addGuestRules.ts';
import { type Refusals, useRefusals } from './useRefusals.ts';

export interface CompanionEdit {
  /** The row it opened from, or null for one being added. */
  key: number | null;
  name: string;
  needs: Needs;
}

/** What Done refuses on a companion: never a blank name, only one too long, and their own needs. */
function companionProblems(edit: CompanionEdit): ShownErrors {
  const name = edit.name.trim() === '' ? null : nameProblem(edit.name);

  return {
    ...needsErrors(edit.needs),
    ...(name == null ? {} : { name: { kind: 'format' as const, line: name } }),
  };
}

export function kitOf(refusals: Refusals, problems: () => ShownErrors): FieldKit {
  return {
    errors: refusals.errors,
    attempt: refusals.attempt,
    shown: (field) => refusals.shown(field),
    onLeave: (field) => refusals.left(field, problems()),
    refs: refusals.refs,
    inputOf: (field) => refusals.inputOf(field),
  };
}

/** Clears what a change to the needs settles: the box typed in, or an Other just unticked. */
export function needsChanged(refusals: Refusals, next: Needs, field?: NeedsField) {
  if (field != null) {
    refusals.changed(field, next[field]);
    return;
  }
  refusals.dropped([
    ...(next.allergies.includes('other') ? [] : ['otherAllergy' as const]),
    ...(next.diet.includes('other') ? [] : ['otherDiet' as const]),
    ...(next.access.includes('other') ? [] : ['otherAccess' as const]),
  ]);
}

export function RefusedSummary({ refusals }: { refusals: Refusals }) {
  const check = shownCheck(FORM_ORDER, refusals.errors, (key) => FIELD_LABELS[key as FormField]);
  const summary = summaryOf(check) ?? fixSummary(check);

  return (
    <>
      <BringRefused refusal={refusals.refusal} />
      {summary != null && (
        <MissingSummary summary={summary} attempt={refusals.attempt} shown={refusals.summary} />
      )}
    </>
  );
}

/** A companion's own sheet (AddGuestRefined-9). What is typed lives in the form, so turning the iPad keeps it. */
export function CompanionSheet({
  edit,
  onEdit,
  onDone,
  onCancel,
  covered,
}: {
  edit: CompanionEdit;
  onEdit: (next: CompanionEdit) => void;
  onDone: () => void;
  onCancel: () => void;
  covered: boolean;
}) {
  const refusals = useRefusals({});
  const { attempt, changed, inputOf, left, lineOf, shown } = refusals;
  const problems = () => companionProblems(edit);
  const kit = kitOf(refusals, problems);
  const setNeeds = (needs: Needs, field?: NeedsField) => {
    onEdit({ ...edit, needs });
    needsChanged(refusals, needs, field);
  };
  const done = () => {
    if (!refusals.refuse(problems())) onDone();
  };

  return (
    <OverSheet
      title={AW.companion}
      verb={{ label: AW.done, on: true, onPress: done, testID: 'addGuest.companion.done' }}
      onCancel={onCancel}
      covered={covered}
      startsIn={edit.key == null ? inputOf('name') : undefined}
    >
      <RefusedSummary refusals={refusals} />
      <Card icon="user" heading={AW.who}>
        <Shown refTo={shown('name')}>
          <Field
            label={AW.companionName}
            help={AW.companionNameHelp}
            error={lineOf('name')}
            errorAttempt={attempt}
          >
            <TextField
              ref={inputOf('name')}
              value={edit.name}
              wrong={lineOf('name') != null}
              autoCapitalize="words"
              autoCorrect={false}
              autoFocus={edit.key == null}
              onChangeText={(name) => {
                onEdit({ ...edit, name });
                changed('name', name);
              }}
              onBlur={() => left('name', problems())}
              accessibilityLabel={AW.companionName}
              testID="addGuest.companion.name"
            />
          </Field>
        </Shown>
      </Card>
      <Card icon="clipboard" heading={NW.theirNeeds} aside={needsNoted(edit.needs)}>
        <NeedsChoices
          needs={edit.needs}
          onChange={setNeeds}
          kit={kit}
          testID="addGuest.companion.needs"
        />
      </Card>
      <PrivateNote
        note={edit.needs.note}
        onChange={(note) => setNeeds({ ...edit.needs, note }, 'note')}
        kit={kit}
        testID="addGuest.companion.note"
      />
    </OverSheet>
  );
}

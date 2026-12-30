import { Group, PartCard, TypedField } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { nameCount } from './partLines.ts';

const ID = 'demo.editPart.name';

export function NameForm({ draft, onDraft, errorAt, hold, sent, speech }: FormProps) {
  return (
    <PartCard testID={ID}>
      <Group>
        <TypedField
          field="name"
          first
          sent={sent}
          label={speech.t('eventForm.name')}
          required
          value={draft.name}
          onChange={(typed) => onDraft({ name: typed.replace(/[\r\n]+/gu, ' ') })}
          error={errorAt('name')}
          count={nameCount(speech, draft.name)}
          hold={hold}
          grows
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          speech={speech}
          testID={`${ID}.field`}
        />
      </Group>
    </PartCard>
  );
}

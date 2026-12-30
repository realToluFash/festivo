import type { ReactNode } from 'react';

import { Group, PartCard, TypedField } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { nameCount, onOneLine } from './partLines.ts';

const ID = 'demo.editPart.name';

export function NameForm({
  draft,
  onDraft,
  errorAt,
  hold,
  sent,
  speech,
  heading,
  children,
}: FormProps & { heading?: ReactNode; children?: ReactNode }) {
  return (
    <PartCard heading={heading} testID={ID}>
      <Group>
        <TypedField
          field="name"
          first
          sent={sent}
          label={speech.t('eventForm.name')}
          required
          value={draft.name}
          onChange={(typed) => onDraft({ name: onOneLine(typed) })}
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
      {children}
    </PartCard>
  );
}

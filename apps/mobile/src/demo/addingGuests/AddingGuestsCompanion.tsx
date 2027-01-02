import { GUEST_NAME_MAXIMUM } from '@soirely/domain';
import { type ReactNode, useEffect, useId } from 'react';

import { focusNewField } from '../../components/Field.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { UnseenName } from '../../components/UnseenName.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  type CompanionEdit,
  companionErrors,
  companionKept,
  companionWords,
  counterWords,
} from '../addGuest/guestFormRules.ts';
import { companionNameLabel, formSays } from '../addGuest/guestFormWords.ts';
import type { FormFields } from '../addGuest/useGuestForm.ts';
import { useShownErrors } from '../addGuest/useShownErrors.ts';
import { useArrival } from '../layerHooks.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { PrivateNote } from './AddingGuestsFormCards.tsx';
import { FormPage } from './AddingGuestsFormPage.tsx';
import { FormCard } from './AddingGuestsFormParts.tsx';
import { DockedSheet, useFormFoot } from './AddingGuestsLayer.tsx';
import { NeedsCard } from './AddingGuestsNeeds.tsx';
import { Box, Labelled } from './AddingGuestsParts.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const SHEET = 'demo.addingGuests.companion';

/** One companion's own sheet over the form, which holds nothing of it until Done. */
export function CompanionSheet({
  form,
  edit,
  ask,
}: {
  form: FormFields;
  edit: CompanionEdit;
  ask: ReactNode;
}) {
  const { t } = useSpeech();
  const isNew = edit.key == null;
  const title = useArrival(ask != null || isNew);
  const marked = useShownErrors({});
  const name = marked.refs.fullName;
  const { fullName, companions } = form.draft;
  const { items } = companionKept(companions, { ...edit, name: '' });
  const at = isNew ? items.length - 1 : items.findIndex((one) => one.key === edit.key);
  const label = companionNameLabel(t);
  const placedID = useId();
  const placed = t('guestList.companionName', { nth: at + 1, total: items.length });
  const listedAs = companionWords(t, fullName, items, at).shown;
  const stacked = useStacked();
  const nameError = marked.lineOf('fullName');
  const typed = (next: Partial<CompanionEdit>) => {
    form.onCompanion(next);
    marked.typed(companionErrors(t, { ...edit, ...next }));
  };
  const left = (field: Parameters<typeof marked.left>[0]) =>
    marked.left(field, companionErrors(t, edit));

  useEffect(() => {
    if (!isNew) return undefined;
    let settled = () => {};
    const arrived = setTimeout(() => {
      settled = focusNewField(name.current);
    }, SETTLED_MS);

    return () => {
      clearTimeout(arrived);
      settled();
    };
  }, [isNew, name]);

  return (
    <DockedSheet onEscape={form.cancelCompanion} ask={ask} testID={SHEET}>
      <FormPage
        title={formSays(t, 'companion')}
        titleRef={title}
        onCancel={form.cancelCompanion}
        verb={{
          label: t('countryPicker.close'),
          onPress: () => {
            if (!marked.refuse(companionErrors(t, edit))) form.keepCompanion();
          },
          testID: `${SHEET}.done`,
        }}
        marked={marked}
        foot={useFormFoot()}
        docked
        testID={SHEET}
      >
        <FormCard cardRef={marked.cards.who} glyph="person" title={formSays(t, 'who')}>
          <Labelled
            label={label}
            error={nameError}
            typed={edit.name}
            blockRef={marked.blocks.fullName}
            help={formSays(t, 'companionMayBeBlank')}
            counter={counterWords(t, edit.name, GUEST_NAME_MAXIMUM)}
          >
            <Box
              label={placed}
              accessibilityLabelledBy={placedID}
              isName
              value={edit.name}
              placeholder={stacked || nameError != null ? '' : listedAs}
              error={nameError}
              fieldRef={name}
              onChangeText={(words) => typed({ name: words })}
              onBlur={() => left('fullName')}
              autoCapitalize="words"
              testID={`${SHEET}.name`}
            />
            <UnseenName nativeID={placedID}>{placed}</UnseenName>
            {stacked && edit.name === '' && (
              <Wording size={17} ink={tokens.colorInkSecondary} accessible>
                {listedAs}
              </Wording>
            )}
          </Labelled>
        </FormCard>
        <NeedsCard
          title={t('guestNeeds.theirNeeds')}
          needs={edit.needs}
          marked={marked}
          onPressed={(needs) => {
            form.onCompanion({ needs });
            marked.pressed(companionErrors(t, { ...edit, needs }));
          }}
          onTyped={(needs) => typed({ needs })}
          onLeft={left}
          testID={SHEET}
        />
        <PrivateNote
          note={edit.needs.note}
          error={marked.lineOf('note')}
          fieldRef={marked.refs.note}
          blockRef={marked.blocks.note}
          cardRef={marked.cards.note}
          onNote={(note) => typed({ needs: { ...edit.needs, note } })}
          onLeft={() => left('note')}
          testID={SHEET}
        />
      </FormPage>
    </DockedSheet>
  );
}

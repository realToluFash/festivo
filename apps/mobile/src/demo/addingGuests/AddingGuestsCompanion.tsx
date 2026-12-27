import { useEffect } from 'react';

import { focusNewField } from '../../components/Field.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import {
  type CompanionEdit,
  companionErrors,
  companionKept,
  companionWords,
} from '../addGuest/guestFormRules.ts';
import { companionNameLabel, formSays } from '../addGuest/guestFormWords.ts';
import type { GuestForm } from '../addGuest/useGuestForm.ts';
import { useShownErrors } from '../addGuest/useShownErrors.ts';
import { useArrival } from '../layerHooks.ts';
import { PrivateNote } from './AddingGuestsFormCards.tsx';
import { BarVerb, FormCard } from './AddingGuestsFormParts.tsx';
import { Bar, DockedSheet, LayerBody } from './AddingGuestsLayer.tsx';
import { NeedsCard } from './AddingGuestsNeeds.tsx';
import { Box, Labelled } from './AddingGuestsParts.tsx';
import { Cards, RefusedNotice } from './AddingGuestsNotices.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const SHEET = 'demo.addingGuests.companion';

/** One companion's own sheet over the form, which holds nothing of it until Done. */
export function CompanionSheet({ form, edit }: { form: GuestForm; edit: CompanionEdit }) {
  const { t } = useSpeech();
  const tablet = useShellLayout() !== 'phone';
  const covered = form.over != null;
  const isNew = edit.key == null;
  const title = useArrival(covered || isNew);
  const marked = useShownErrors({});
  const name = marked.refs.fullName;
  const { fullName, companions } = form.draft;
  const { items } = companionKept(companions, { ...edit, name: '' });
  const at = isNew ? items.length - 1 : items.findIndex((one) => one.key === edit.key);
  const label = companionNameLabel(t);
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
    <DockedSheet covered={covered} onEscape={form.cancelCompanion} testID={SHEET}>
      <Bar
        title={formSays(t, 'companion')}
        titleRef={title}
        onCancel={form.cancelCompanion}
        ruled={tablet}
        end={
          <BarVerb
            label={t('countryPicker.close')}
            onPress={() => {
              if (!marked.refuse(companionErrors(t, edit))) form.keepCompanion();
            }}
            testID={`${SHEET}.done`}
          />
        }
        testID={SHEET}
      />
      <RefusedNotice marked={marked} pinned testID={SHEET} />
      <LayerBody foot={tokens.space5xl} testID={`${SHEET}.body`}>
        <Cards>
          <RefusedNotice marked={marked} testID={SHEET} />
          <FormCard glyph="person" title={formSays(t, 'who')}>
            <Labelled
              label={label}
              error={marked.lineOf('fullName')}
              typed={edit.name}
              help={formSays(t, 'companionMayBeBlank')}
            >
              <Box
                label={label}
                value={edit.name}
                placeholder={companionWords(t, fullName, items, at).shown}
                error={marked.lineOf('fullName')}
                fieldRef={name}
                onChangeText={(words) => typed({ name: words })}
                onBlur={() => left('fullName')}
                autoCapitalize="words"
                testID={`${SHEET}.name`}
              />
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
            onNote={(note) => typed({ needs: { ...edit.needs, note } })}
            onLeft={() => left('note')}
            testID={SHEET}
          />
        </Cards>
      </LayerBody>
    </DockedSheet>
  );
}

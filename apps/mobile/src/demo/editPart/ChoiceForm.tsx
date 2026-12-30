import type { EventType } from '@soirely/domain';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { type Choice, ChoiceList, NothingFound } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { currenciesFound, typeWords, typesFound } from './partLines.ts';
import { PartSearch } from './PartSearch.tsx';

function Searched({
  title,
  label,
  typed,
  onTyped,
  rows,
  none,
  value,
  least,
  off,
  onPick,
  speech,
  testID,
}: {
  title: string;
  label: string;
  typed: string;
  onTyped: (typed: string) => void;
  rows: readonly Choice[];
  /** What to say where the search finds nothing. */
  none: string | null;
  value: string;
  least: number;
  off: boolean;
  onPick: (key: string) => void;
  speech: Speech;
  testID: string;
}) {
  useReadOut(none, { afterTyping: typed });

  return (
    <View style={styles.searched}>
      <PartSearch
        label={label}
        typed={typed}
        onTyped={onTyped}
        off={off}
        speech={speech}
        testID={`${testID}.search`}
      />
      {none != null ? (
        <NothingFound
          words={none}
          clear={speech.t('eventsSearch.clearSearch')}
          onClear={() => onTyped('')}
          testID={`${testID}.none`}
        />
      ) : (
        <ChoiceList
          label={title}
          rows={rows}
          value={value}
          least={least}
          off={off}
          onPick={onPick}
          testID={testID}
        />
      )}
    </View>
  );
}

export function TypeForm({ draft, onDraft, hold, speech }: FormProps) {
  const { t } = speech;
  const [typed, setTyped] = useState('');
  const rows = typesFound(speech, typed).map((type) => ({
    key: type,
    title: typeWords(speech, type),
  }));

  return (
    <Searched
      title={t('eventForm.type')}
      label={t('eventForm.searchType')}
      typed={typed}
      onTyped={setTyped}
      rows={rows}
      none={rows.length > 0 ? null : t('search.nothing', { term: typed.trim() })}
      value={draft.type}
      least={44}
      off={hold !== 'none'}
      onPick={(type) => onDraft({ type: type as EventType })}
      speech={speech}
      testID="demo.editPart.type"
    />
  );
}

export function CurrencyForm({
  event,
  draft,
  onDraft,
  hold,
  speech,
  search = '',
}: FormProps & { search?: string | undefined }) {
  const { t } = speech;
  const [typed, setTyped] = useState(search);
  // A refusal puts the tick back on the saved currency, which the search may have left out.
  const back = hold === 'locked' && draft.currency === event.currency;
  const sought = back ? '' : typed;
  const { shown, unmatched } = currenciesFound(speech, event.currency, sought);

  return (
    <Searched
      title={t('eventForm.currency')}
      label={t('orgGeneral.searchCurrency')}
      typed={sought}
      onTyped={setTyped}
      rows={shown.map(({ code, name }) => ({ key: code, title: name }))}
      none={unmatched == null ? null : t('eventEdit.noCurrency', { typed: unmatched })}
      value={draft.currency}
      least={48}
      off={hold !== 'none'}
      onPick={(currency) => onDraft({ currency })}
      speech={speech}
      testID="demo.editPart.currency"
    />
  );
}

const styles = StyleSheet.create({ searched: { gap: 12 } });

import { HOSTS_MAXIMUM, hostNameOf, keepsLastHost } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';

import { focusNewField } from '../../components/Field.tsx';
import { RepeatingList } from '../repeatingList/RepeatingList.tsx';
import { type Host, added, hostRemovedLine, nextKey } from '../repeatingList/repeatingListRules.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import { FIELD_GAP, TypedField } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { onOneLine } from './partLines.ts';
import { listWords } from './partWords.ts';

const ID = 'demo.editPart.hosts';
/** A name's label at ordinary text, until it has been measured. */
const LABEL = 22;

/** The app has its field's words in one language, so the others name the row by its place. */
function fieldLabel({ t, language }: Speech, at: number, count: number) {
  if (language !== 'en') {
    const label = t('eventHosts.label', { position: at + 1 });

    return { label, says: label };
  }

  return { label: 'Host’s name', says: `Host’s name, ${at + 1} of ${count}` };
}

export function HostsForm({
  event,
  draft,
  onDraft,
  errorAt,
  hold,
  sent,
  speech,
  onDragging,
  heading,
  movesFrom,
}: FormProps & {
  onDragging: (dragging: boolean) => void;
  /** On a new event, which has other cards: one host alone is not required, and an empty row says what goes in it. */
  heading?: ReactNode;
  movesFrom?: number | undefined;
}) {
  const { t } = speech;
  const { hosts } = draft;
  const count = hosts.items.length;
  const stays = keepsLastHost(event, count);
  const bare = stays || (heading != null && count === 1);
  const [fresh, setFresh] = useState<number | null>(null);
  const [label, setLabel] = useState(LABEL);
  const field = useRef<TextInputInstance>(null);
  useEffect(() => (fresh == null ? undefined : focusNewField(field.current)), [fresh]);
  const nameOf = (one: Host, at: number) =>
    hostNameOf(one.name) || fieldLabel(speech, at, count).says;

  return (
    <RepeatingList
      heading={heading}
      help={t('eventHosts.explainer')}
      draft={hosts}
      onDraft={(next) => onDraft({ hosts: next })}
      nameOf={nameOf}
      removedWords={(one) => hostRemovedLine(speech.language, one.name)}
      renderItem={(one, at) => (
        <View style={styles.row}>
          <TypedField
            field={`host${one.key}`}
            first={at === 0}
            sent={sent}
            {...fieldLabel(speech, at, count)}
            required={count > 1}
            bare={bare}
            {...(heading != null && { placeholder: fieldLabel(speech, at, count).label })}
            onLabel={setLabel}
            value={one.name}
            onChange={(typed) =>
              onDraft({
                hosts: {
                  ...hosts,
                  items: hosts.items.map((other) =>
                    other.key === one.key ? { ...other, name: onOneLine(typed) } : other,
                  ),
                },
              })
            }
            error={errorAt(`host${one.key}`)}
            hold={hold}
            grows
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            {...(one.key === fresh && { fieldRef: field })}
            speech={speech}
            testID={`${ID}.name.${at + 1}`}
          />
        </View>
      )}
      none={t('eventHosts.none')}
      {...(stays && { lastStays: t('eventHosts.lastHost') })}
      addLabel={t('eventHosts.add')}
      onAdd={() => {
        const key = nextKey(hosts);
        onDraft({ hosts: added(hosts, { key, name: '' }, HOSTS_MAXIMUM) });
        setFresh(key);
      }}
      most={HOSTS_MAXIMUM}
      mostWords={t('eventHosts.most', { most: HOSTS_MAXIMUM })}
      onDragging={onDragging}
      words={listWords(speech)}
      off={hold !== 'none'}
      fieldAt={bare ? 0 : label + FIELD_GAP}
      movesFrom={movesFrom}
      testID={ID}
    />
  );
}

const styles = StyleSheet.create({ row: { gap: FIELD_GAP } });

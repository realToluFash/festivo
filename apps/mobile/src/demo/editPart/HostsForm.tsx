import { HOSTS_MAXIMUM, hostNameOf, keepsLastHost } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View } from 'react-native';

import { focusNewField } from '../../components/Field.tsx';
import { hostSaid } from '../repeatingList/hostWords.ts';
import { RepeatingList } from '../repeatingList/RepeatingList.tsx';
import { type Host, added, hostRemovedLine, nextKey } from '../repeatingList/repeatingListRules.ts';
import { FIELD_GAP, TypedField } from './PartFields.tsx';
import type { FormProps } from './partForm.ts';
import { onOneLine } from './partLines.ts';
import { listWords } from './partWords.ts';

const ID = 'demo.editPart.hosts';
/** A name's label at ordinary text, until it has been measured. */
const LABEL = 22;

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
  const { t, language } = speech;
  const { hosts } = draft;
  const count = hosts.items.length;
  const stays = keepsLastHost(event, count);
  const bare = stays || (heading != null && count === 1);
  const [fresh, setFresh] = useState<number | null>(null);
  const [label, setLabel] = useState(LABEL);
  const field = useRef<TextInputInstance>(null);
  useEffect(() => (fresh == null ? undefined : focusNewField(field.current)), [fresh]);
  const nameOf = (one: Host, at: number) =>
    hostNameOf(one.name) || t('eventHosts.label', { position: at + 1 });

  return (
    <RepeatingList
      heading={heading}
      help={t('eventHosts.explainer')}
      draft={hosts}
      onDraft={(next) => onDraft({ hosts: next })}
      nameOf={nameOf}
      removedWords={(one) => hostRemovedLine(language, one.name)}
      renderItem={(one, at) => (
        <View style={styles.row}>
          <TypedField
            field={`host${one.key}`}
            first={at === 0}
            sent={sent}
            label={hostSaid(language, 'label')}
            says={hostSaid(language, 'field', { position: at + 1, count })}
            required={count > 1}
            bare={bare}
            {...(heading != null && { placeholder: hostSaid(language, 'label') })}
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

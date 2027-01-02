import { HOST_NAME_MAXIMUM, hostNameOf, hostProblems } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, type TextInputInstance, View, type ViewInstance } from 'react-native';

import { AlertLine } from '../../components/AlertLine.tsx';
import { focusNewField } from '../../components/Field.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { tokens } from '../../theme/tokens.ts';
import { listWords } from '../editPart/partWords.ts';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { hostSaid } from './hostWords.ts';
import { ListPage } from './ListPage.tsx';
import { RepeatingList } from './RepeatingList.tsx';
import {
  HOSTS_MOST,
  type Host,
  type ListState,
  SAMPLE,
  added,
  draftOf,
  hostRemovedLine,
  hostsOf,
  nextKey,
  settled,
} from './repeatingListRules.ts';
import { useListScroll } from './useListScroll.ts';

export function HostsPage({ state, language }: { state: ListState; language: Language }) {
  const speech = speechIn(language);
  const { t } = speech;
  const scroll = useListScroll();
  const inputs = useRef(new Map<number, TextInputInstance>());
  const pending = useRef<number | null>(null);
  const last = useRef<ViewInstance>(null);
  const undo = useRef<ViewInstance>(null);
  const [dragging, setDragging] = useState(false);
  const [hosts, setHosts] = useState(() => draftOf(hostsOf(state)));
  const [checked, setChecked] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const showNew = useRef(scroll.showNew);

  useEffect(() => {
    const input = pending.current == null ? null : inputs.current.get(pending.current);
    pending.current = null;
    if (input == null) return undefined;
    const cancel = focusNewField(input);
    showNew.current(input, [last, undo]);

    return cancel;
  }, [hosts.items.length]);

  const problems = hostProblems(hosts.items.map((one) => one.name));
  const errorOf = (at: number): string | null => {
    const problem = checked ? problems[at] : null;
    if (problem == null) return null;
    if (problem.problem === 'hostBlank') return t('eventHosts.blank');

    return problem.problem === 'hostTooLong'
      ? t('eventHosts.tooLong', { most: HOST_NAME_MAXIMUM, length: problem.length })
      : t('eventHosts.duplicate', { name: problem.name });
  };
  const nameOf = (host: Host, at: number) =>
    hostNameOf(host.name) || t('eventHosts.label', { position: at + 1 });

  const save = () => {
    setChecked(true);
    const first = hosts.items[problems.findIndex((one) => one != null)];
    if (first != null) {
      inputs.current.get(first.key)?.focus();
      setSaid('Not saved: a host needs fixing. Undo is still there.');
      return;
    }
    setHosts(settled);
    setSaid(
      `Saved, as the form would send it: ${hosts.items.map((one) => one.name.trim()).join(' · ') || 'no hosts'}. Undo has ended.`,
    );
  };

  return (
    <ListPage
      form="New event"
      field={{ label: t('eventForm.name'), value: SAMPLE.eventName }}
      scroll={scroll}
      still={dragging}
      draft={said ?? `In the draft: ${hosts.items.map(nameOf).join(' · ') || 'nothing'}`}
      onSave={save}
    >
      <RepeatingList
        heading={t('eventHosts.heading')}
        help={t('eventHosts.explainer')}
        draft={hosts}
        onDraft={setHosts}
        nameOf={nameOf}
        removedWords={(host) => hostRemovedLine(language, host.name)}
        addLabel={t('eventHosts.add')}
        onAdd={() => {
          const key = nextKey(hosts);
          setHosts(added(hosts, { key, name: '' }, HOSTS_MOST));
          pending.current = key;
        }}
        most={HOSTS_MOST}
        mostWords={t('eventHosts.most', { most: HOSTS_MOST })}
        words={listWords(speech)}
        onDragging={setDragging}
        lastRef={last}
        undoRef={undo}
        renderItem={(host, at) => {
          const error = errorOf(at);

          return (
            <View style={styles.item}>
              <BoxField
                ref={(input) => {
                  if (input == null) inputs.current.delete(host.key);
                  else inputs.current.set(host.key, input);
                }}
                value={host.name}
                wrong={error != null}
                onChangeText={(name) =>
                  setHosts((was) => ({
                    ...was,
                    items: was.items.map((one) => (one.key === host.key ? { ...one, name } : one)),
                  }))
                }
                grows
                scrollEnabled={false}
                submitBehavior="blurAndSubmit"
                autoCapitalize="words"
                autoCorrect={false}
                placeholder={hostSaid(language, 'label')}
                accessibilityLabel={hostSaid(language, 'field', {
                  position: at + 1,
                  count: hosts.items.length,
                })}
                testID={`demo.repeatingList.host.${at}`}
              />
              {error != null && <AlertLine text={error} />}
            </View>
          );
        }}
        testID="demo.repeatingList.hosts"
      />
    </ListPage>
  );
}

const styles = StyleSheet.create({ item: { gap: tokens.spaceXs } });

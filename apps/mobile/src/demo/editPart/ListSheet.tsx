import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { useFormColumn } from '../addingGuests/AddingGuestsColumn.tsx';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { useArrival } from '../layerHooks.ts';
import { useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { type BodyHandle, LayerBody, Over, useKeysAtFoot } from '../writeToGuests/WriteLayer.tsx';
import { SheetBar } from '../writeToGuests/WriteParts.tsx';
import { type Choice, ChoiceList, NothingFound } from './PartFields.tsx';
import { PartSearch } from './PartSearch.tsx';

const SIDE = 20;
const FOOT = 24;
const WIDE = 440;
/** How much of a phone it takes, at ordinary text. */
const LOW = 420;
/** The drawn sheet's body: it holds its size while a search leaves it one row. */
const TALL = 282;
/** Of it, the search and the room round it. */
const SEARCH = 64;

export interface Found {
  rows: readonly Choice[];
  /** What to say where the search finds nothing. */
  none: string | null;
}

/** One choice out of a list, over the form it belongs to: open at the one it has, and closed by another. */
export function ListSheet({
  title,
  search,
  found,
  value,
  least,
  typed: startTyped = '',
  speech,
  onPick,
  onClose,
  testID,
}: {
  title: string;
  /** What its search is called. Left out, the list is short enough to have none. */
  search?: string;
  found: (typed: string) => Found;
  value: string;
  least: number;
  typed?: string | undefined;
  speech: Speech;
  onPick: (key: string) => void;
  onClose: () => void;
  testID: string;
}) {
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const { bottom } = useSafeAreaInsets();
  const keys = useKeysAtFoot();
  const stacked = useStacked();
  const scale = useTextScale();
  const heading = useArrival(false);
  const body = useRef<BodyHandle>(null);
  const chosen = useRef<ViewInstance>(null);
  const [typed, setTyped] = useState(startTyped);
  const [more, setMore] = useState(false);
  const { rows, none } = found(typed);
  useSystemBack(true, onClose);
  useReadOut(none, { afterTyping: typed });
  const { column, measure } = useFormColumn(
    <SheetBar
      title={title}
      back={t('eventEdit.cancel')}
      onBack={() => undefined}
      stacked={stacked}
      gutter={SIDE}
      testID={`${testID}.measured`}
    />,
    true,
  );
  useEffect(() => {
    if (typed !== '') return undefined;
    const laidOut = setTimeout(() => body.current?.show(chosen.current, false), 0);

    return () => clearTimeout(laidOut);
  }, [typed]);
  const searched = search != null && (
    <PartSearch
      label={search}
      typed={typed}
      onTyped={(next) => {
        setMore(false);
        setTyped(next);
      }}
      speech={speech}
      testID={`${testID}.search`}
    />
  );
  const drawnUnder = searched !== false && !column;

  return (
    <Over
      form="middle"
      dialog={WIDE}
      tall={searched !== false}
      most={LOW * Math.max(1, scale)}
      onClose={onClose}
      head={
        <>
          {measure}
          <SheetBar
            title={title}
            titled={!column}
            titleRef={heading}
            back={t('eventEdit.cancel')}
            onBack={onClose}
            stacked={stacked}
            gutter={SIDE}
            testID={testID}
          />
          {drawnUnder && <View style={styles.search}>{searched}</View>}
        </>
      }
      testID={testID}
    >
      {/* What is found starts from the top of the list again. */}
      <LayerBody
        key={column ? '' : typed}
        handle={body}
        hugs={!phone || searched === false}
        foot={phone && keys === 0 ? bottom + FOOT : FOOT}
        onMore={setMore}
        testID={`${testID}.body`}
      >
        <View style={[styles.body, drawnUnder ? !phone && styles.holds : styles.bodyWhole]}>
          {column && (
            <Wording ref={heading} size={17} line={1.35} weight="bold" accessible heading>
              {title}
            </Wording>
          )}
          {column && searched}
          {none != null ? (
            <NothingFound
              words={none}
              clear={t('eventsSearch.clearSearch')}
              onClear={() => {
                setMore(false);
                setTyped('');
              }}
              testID={`${testID}.none`}
            />
          ) : (
            <ChoiceList
              rows={rows}
              value={value}
              least={least}
              chosenRef={chosen}
              onPick={onPick}
              testID={`${testID}.of`}
            />
          )}
        </View>
      </LayerBody>
      <MoreFade on="page" shown={more && keys === 0} />
    </Over>
  );
}

const styles = StyleSheet.create({
  search: { paddingTop: 8, paddingBottom: 12, paddingHorizontal: SIDE },
  body: { gap: 12, paddingHorizontal: SIDE },
  bodyWhole: { paddingTop: 8 },
  holds: { minHeight: TALL - FOOT - SEARCH },
});

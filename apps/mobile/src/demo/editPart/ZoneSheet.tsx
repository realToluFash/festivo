import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { useFormColumn } from '../addingGuests/AddingGuestsColumn.tsx';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { type Wall, zonesAtStart } from '../events/startOffsets.ts';
import { useArrival } from '../layerHooks.ts';
import { useStacked, useTextScale } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../replyBy/replyByWords.ts';
import { Wording } from '../WholeLine.tsx';
import { type BodyHandle, LayerBody, Over, useKeysAtFoot } from '../writeToGuests/WriteLayer.tsx';
import { SheetBar } from '../writeToGuests/WriteParts.tsx';
import { pickerRows } from '../zoneRow/zoneRows.ts';
import { ChoiceList, NothingFound } from './PartFields.tsx';
import { PartSearch } from './PartSearch.tsx';
import { zonesIn } from './partLines.ts';

const SIDE = 20;
const FOOT = 24;
const WIDE = 440;
/** How much of a phone it takes, at ordinary text. */
const LOW = 420;
/** The drawn sheet's body: it holds its size while a search leaves it one row. */
const TALL = 282;
/** Of it, the search and the room round it. */
const SEARCH = 64;
const ID = 'demo.editPart.zone';

/** The event's Time zone, over the part it belongs to: open at the zone it has, and closed by another. */
export function ZoneSheet({
  value,
  start,
  typed: startTyped = '',
  speech,
  onPick,
  onClose,
}: {
  value: string;
  /** Every zone says how far from UTC it is as the event starts. */
  start: Wall;
  typed?: string | undefined;
  speech: Speech;
  onPick: (zone: string) => void;
  onClose: () => void;
}) {
  const { t, language } = speech;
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
  const zones = zonesAtStart(zonesIn(language), start);
  const rows = pickerRows(zones, value, typed, language === 'es' ? 'en' : language);
  const none = rows.length === 0 ? t('timeZone.noneMatch', { typed: typed.trim() }) : null;
  const title = t('eventForm.timeZone');
  useSystemBack(true, onClose);
  useReadOut(none, { afterTyping: typed });
  const { column, measure } = useFormColumn(
    <SheetBar
      title={title}
      back={t('eventEdit.cancel')}
      onBack={() => undefined}
      stacked={stacked}
      gutter={SIDE}
      testID={`${ID}.measured`}
    />,
    true,
  );
  useEffect(() => {
    if (typed !== '') return undefined;
    const laidOut = setTimeout(() => body.current?.show(chosen.current, false), 0);

    return () => clearTimeout(laidOut);
  }, [typed]);
  const search = (
    <PartSearch
      label={t('orgGeneral.searchTimezone')}
      typed={typed}
      onTyped={(next) => {
        setMore(false);
        setTyped(next);
      }}
      speech={speech}
      testID={`${ID}.search`}
    />
  );

  return (
    <Over
      form="middle"
      dialog={WIDE}
      tall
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
            testID={ID}
          />
          {!column && <View style={styles.search}>{search}</View>}
        </>
      }
      testID={ID}
    >
      {/* What is found starts from the top of the list again. */}
      <LayerBody
        key={column ? '' : typed}
        handle={body}
        hugs={!phone}
        foot={phone && keys === 0 ? bottom + FOOT : FOOT}
        onMore={setMore}
        testID={`${ID}.body`}
      >
        <View style={[styles.body, column ? styles.bodyWhole : !phone && styles.holds]}>
          {column && (
            <Wording ref={heading} size={17} line={1.35} weight="bold" accessible heading>
              {title}
            </Wording>
          )}
          {column && search}
          {none != null ? (
            <NothingFound
              words={none}
              clear={t('eventsSearch.clearSearch')}
              onClear={() => {
                setMore(false);
                setTyped('');
              }}
              testID={`${ID}.none`}
            />
          ) : (
            <ChoiceList
              label={title}
              rows={rows.map((row) => ({ key: row.id, title: row.title, line: row.line }))}
              value={value}
              least={64}
              chosenRef={chosen}
              onPick={onPick}
              testID={`${ID}.of`}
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

import { HOST_NAME_MAXIMUM, hostNameOf, hostProblems } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertLine } from '../../components/AlertLine.tsx';
import { TextField, focusNewField } from '../../components/Field.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { BoxField } from '../../components/MomentPick.tsx';
import { Text } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import { listWords } from '../editPart/partWords.ts';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { hostSaid } from './hostWords.ts';
import { RepeatingList } from './RepeatingList.tsx';
import {
  COMPANIONS_MOST,
  type Companion,
  DIETS,
  HOSTS_MOST,
  type Host,
  type ListDraft,
  type ListKind,
  type ListState,
  SAMPLE,
  added,
  blankNth,
  companionShown,
  companionsOf,
  draftOf,
  hostRemovedLine,
  hostsOf,
  needsLine,
  nextKey,
  placeWords,
  removedLine,
  settled,
} from './repeatingListRules.ts';

const READING_COLUMN = 600;
const TABLET = 700;
const ADD_ROOM = 72;

export function RepeatingListScreen({
  kind,
  state,
  language,
}: {
  kind: ListKind;
  state: ListState;
  /** Hosted by is said in it. Companions stays in English. */
  language: Language;
}) {
  const speech = speechIn(language);
  const { t } = speech;
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const tablet = window.width >= TABLET;
  const scroll = useRef<ScrollViewInstance>(null);
  const content = useRef<ViewInstance>(null);
  const scrollY = useRef(0);
  const viewport = useRef(0);
  const inputs = useRef(new Map<number, TextInputInstance>());
  const pending = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hosts, setHosts] = useState<ListDraft<Host>>(() => draftOf(hostsOf(state)));
  const [companions, setCompanions] = useState<ListDraft<Companion>>(() =>
    draftOf(companionsOf(state)),
  );
  const [checked, setChecked] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [openNeeds, setOpenNeeds] = useState<ReadonlySet<number>>(new Set());

  const reveal = (input: TextInputInstance) => {
    const inner = content.current;
    if (inner == null) return;
    input.measureLayout(inner, (_x, y, _w, height) => {
      const keys = Keyboard.metrics()?.height ?? 0;
      const room = viewport.current - keys - ADD_ROOM;
      if (y + height > scrollY.current + room) {
        scroll.current?.scrollTo({ y: y + height - room, animated: true });
      } else if (y < scrollY.current) {
        scroll.current?.scrollTo({ y: Math.max(0, y - tokens.spaceXl), animated: true });
      }
    });
  };

  useEffect(() => {
    const key = pending.current;
    if (key == null) return;
    pending.current = null;
    const input = inputs.current.get(key) ?? null;
    if (input == null) return;
    const cancel = focusNewField(input);
    reveal(input);
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      reveal(input);
      shown.remove();
    });

    return () => {
      cancel();
      shown.remove();
    };
  }, [hosts.items.length, companions.items.length]);

  const remember = (key: number) => (input: TextInputInstance | null) => {
    if (input == null) inputs.current.delete(key);
    else inputs.current.set(key, input);
  };

  const hostErrors = checked
    ? hostProblems(hosts.items.map((one) => one.name)).map((problem) =>
        problem == null
          ? null
          : problem.problem === 'hostBlank'
            ? t('eventHosts.blank')
            : problem.problem === 'hostTooLong'
              ? t('eventHosts.tooLong', { most: HOST_NAME_MAXIMUM, length: problem.length })
              : t('eventHosts.duplicate', { name: problem.name }),
      )
    : [];

  const hostName = (host: Host, at: number) =>
    hostNameOf(host.name) || t('eventHosts.label', { position: at + 1 });

  const companionName = (companion: Companion, at: number) =>
    companionShown(companion, SAMPLE.guest, blankNth(companions.items, at));

  const setCompanion = (key: number, change: Partial<Companion>) =>
    setCompanions((was) => ({
      ...was,
      items: was.items.map((one) => (one.key === key ? { ...one, ...change } : one)),
    }));

  const save = () => {
    if (kind === 'hosts') {
      const problems = hostProblems(hosts.items.map((one) => one.name));
      setChecked(true);
      const first = problems.findIndex((one) => one != null);
      if (first >= 0) {
        const key = hosts.items[first]?.key;
        if (key != null) inputs.current.get(key)?.focus();
        setSaid('Not saved: a host needs fixing. Undo is still there.');
        return;
      }
      setHosts(settled);
      setSaid(
        `Saved, as the form would send it: ${hosts.items.map((one) => one.name.trim()).join(' · ') || 'no hosts'}. Undo has ended.`,
      );
      return;
    }
    setCompanions(settled);
    setSaid(
      `Saved, as the form would send it: ${companions.items.map((one, at) => `${companionName(one, at)} (${needsLine(one)})`).join(' · ') || 'no companions'}. Undo has ended.`,
    );
  };

  return (
    <ScrollView
      ref={scroll}
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top,
        paddingBottom: insets.bottom + tokens.space3xl,
      }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      scrollEnabled={!dragging}
      scrollEventThrottle={32}
      onScroll={(event) => {
        scrollY.current = event.nativeEvent.contentOffset.y;
      }}
      onLayout={(event) => {
        viewport.current = event.nativeEvent.layout.height;
      }}
      testID="demo.repeatingList.scroll"
    >
      <View ref={content}>
        <NavBar />
        <View style={[styles.form, tablet && styles.formTablet]}>
          <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
            {`${kind === 'hosts' ? 'New event' : 'Add guest'} · ${tablet ? 'iPad' : 'phone'}, ${Math.round(window.width)} wide`}
          </Text>

          {kind === 'hosts' ? (
            <>
              <ContextField label={t('eventForm.name')} value={SAMPLE.eventName} />
              <RepeatingList
                heading={t('eventHosts.heading')}
                help={t('eventHosts.explainer')}
                draft={hosts}
                onDraft={setHosts}
                nameOf={hostName}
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
                renderItem={(host, at) => (
                  <View style={styles.item}>
                    <BoxField
                      ref={remember(host.key)}
                      value={host.name}
                      wrong={hostErrors[at] != null}
                      onChangeText={(name) =>
                        setHosts((was) => ({
                          ...was,
                          items: was.items.map((one) =>
                            one.key === host.key ? { ...one, name } : one,
                          ),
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
                    {hostErrors[at] != null && <AlertLine text={hostErrors[at]} />}
                  </View>
                )}
                testID="demo.repeatingList.hosts"
              />
            </>
          ) : (
            <>
              <ContextField label="Guest’s full name" value={SAMPLE.guest} />
              <RepeatingList
                heading="Companions"
                aside={
                  companions.items.length === 0
                    ? `None yet · 0 of ${COMPANIONS_MOST}`
                    : `${companions.items.length} of ${COMPANIONS_MOST}`
                }
                draft={companions}
                onDraft={setCompanions}
                nameOf={companionName}
                removedWords={(companion) => removedLine('companions', companion.name)}
                addLabel="Add a companion"
                onAdd={() => {
                  const key = nextKey(companions);
                  setCompanions(
                    added(companions, { key, name: '', diet: [], note: '' }, COMPANIONS_MOST),
                  );
                  pending.current = key;
                }}
                most={COMPANIONS_MOST}
                mostWords={`${COMPANIONS_MOST} companions is the most one guest can bring.`}
                renderItem={(companion, at) => {
                  const shown = companionName(companion, at);
                  const open = openNeeds.has(companion.key);

                  return (
                    <View style={styles.item}>
                      <TextField
                        ref={remember(companion.key)}
                        value={companion.name}
                        placeholder={`${SAMPLE.guest}’s guest`}
                        onChangeText={(name) => setCompanion(companion.key, { name })}
                        autoCapitalize="words"
                        autoCorrect={false}
                        accessibilityLabel={`Companion’s full name, ${placeWords(at, companions.items.length)}`}
                        testID={`demo.repeatingList.companion.${at}`}
                      />
                      <Pressable
                        onPress={() =>
                          setOpenNeeds((was) => {
                            const next = new Set(was);
                            if (open) next.delete(companion.key);
                            else next.add(companion.key);
                            return next;
                          })
                        }
                        style={({ pressed }) => [styles.needsRow, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open }}
                        accessibilityLabel={`${shown}’s needs, ${needsLine(companion)}`}
                        testID={`demo.repeatingList.companion.${at}.needs`}
                      >
                        <Text size={tokens.typeSmall.size} weight="semibold">
                          Their needs
                        </Text>
                        <Text size={tokens.typeSmall.size} style={[styles.secondary, styles.grow]}>
                          {needsLine(companion)}
                        </Text>
                        <Glyph
                          name={open ? 'up' : 'down'}
                          size={16}
                          ink={tokens.colorInkSecondary}
                        />
                      </Pressable>
                      {open && (
                        <View style={styles.needs}>
                          <View style={styles.chips}>
                            {DIETS.map((diet) => {
                              const on = companion.diet.includes(diet);

                              return (
                                <Pressable
                                  key={diet}
                                  onPress={() =>
                                    setCompanion(companion.key, {
                                      diet: on
                                        ? companion.diet.filter((one) => one !== diet)
                                        : [...companion.diet, diet],
                                    })
                                  }
                                  style={({ pressed }) => [
                                    styles.chip,
                                    on && styles.chipOn,
                                    pressed && styles.pressed,
                                  ]}
                                  accessibilityRole="checkbox"
                                  accessibilityState={{ checked: on }}
                                  accessibilityLabel={diet}
                                >
                                  {on && (
                                    <Glyph name="tick" size={14} ink={tokens.colorAccentText} />
                                  )}
                                  <Text size={tokens.typeSmall.size} weight="semibold">
                                    {diet}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                          <TextField
                            value={companion.note}
                            onChangeText={(note) => setCompanion(companion.key, { note })}
                            placeholder="Private note"
                            accessibilityLabel={`Private note for ${shown}`}
                            testID={`demo.repeatingList.companion.${at}.note`}
                          />
                        </View>
                      )}
                    </View>
                  );
                }}
                testID="demo.repeatingList.companions"
              />
            </>
          )}

          <DemoOnly title="Stands in for the form’s own save and leave. Sample data only; nothing is saved or sent.">
            <Step label="Save the form" onPress={save} testID="demo.repeatingList.save" />
            <Text
              size={tokens.typeSmall.size}
              style={styles.secondary}
              testID="demo.repeatingList.draft"
            >
              {said ??
                `In the draft: ${
                  kind === 'hosts'
                    ? hosts.items.map((one, at) => hostName(one, at)).join(' · ') || 'nothing'
                    : companions.items
                        .map((one, at) => `${companionName(one, at)} (${needsLine(one)})`)
                        .join(' · ') || 'nothing'
                }`}
            </Text>
          </DemoOnly>
        </View>
      </View>
    </ScrollView>
  );
}

function ContextField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.context}>
      <Text size={15} weight="semibold">
        {label}
      </Text>
      <BoxField value={value} editable={false} accessibilityLabel={label} />
    </View>
  );
}

function Step({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
      accessibilityRole="button"
      testID={testID}
    >
      <Text size={tokens.typeSmall.size} weight="semibold">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorInset },
  form: {
    width: '100%',
    gap: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingVertical: tokens.spaceLg,
  },
  formTablet: {
    maxWidth: READING_COLUMN + 2 * tokens.space5xl,
    alignSelf: 'center',
    paddingHorizontal: tokens.space5xl,
  },
  context: { gap: tokens.spaceSm },
  item: { gap: tokens.spaceXs },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  needsRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  needs: { gap: tokens.spaceSm, paddingBottom: tokens.spaceXs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  chip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorRowSelected },
  step: {
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
    backgroundColor: tokens.colorCard,
  },
  pressed: { opacity: tokens.opacityPressed },
});

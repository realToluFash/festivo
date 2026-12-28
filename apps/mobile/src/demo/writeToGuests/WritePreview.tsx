import type { RefObject } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { useArrival } from '../layerHooks.ts';
import { LayerBody, Over, type Spot } from './WriteLayer.tsx';
import { Between, Card, HelpLine, MessageMark, SheetBar } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { type Act, type Flow, writtenTo } from './writeFlow.ts';
import { laterDate, laterTime, noticeWords, reasonWord } from './writeLines.ts';
import { greetingOf, paragraphsFor } from './writePreviewed.ts';
import { type Person, type Previewed, isBlank, previewOf } from './writeRules.ts';
import { ORGANISATION } from './writeSample.ts';
import { type Say, speechIn, story } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;
const HEAD = 'linear-gradient(115deg, #5A3DF0 0%, #8F6DF3 100%)';

/** Whoever was picked, while they are still in the audience; otherwise the first of it. */
export function previewed(flow: Flow): Person | null {
  const audience = writtenTo(flow);

  return audience.find((one) => one.id === flow.previewAs) ?? audience[0] ?? null;
}

function optionWords(t: Say, person: Person): string {
  return t('eventMessages.previewOption', {
    name: person.name,
    language: t(`languageNames.${person.language}`),
  });
}

/** The message on one guest's page, and the notice Soirely sends that guest. */
export function MessagePreview({
  flow,
  act,
  asRef,
}: {
  flow: Flow;
  act: (one: Act) => void;
  asRef: RefObject<ViewInstance | null>;
}) {
  const { t } = useSpeech();
  const layout = useShellLayout();
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const chevron = useMarkSize(18);
  const person = previewed(flow);
  const across = layout === 'landscape' && !stacked;
  const side = layout === 'phone' ? 20 : 24;
  if (person == null)
    return (
      <View style={[styles.page, { padding: side }]}>
        <HelpLine glyph="info" size={15} words={t('eventMessages.nobodyMatches')} />
      </View>
    );
  const chosen = optionWords(t, person);
  const what = previewOf(person, flow.written.channels);
  const label = t('eventMessages.previewAs');

  return (
    <View style={styles.page}>
      <LayerBody foot={bottom + 24} testID="demo.write.previewed">
        <View style={[styles.inside, across && styles.insidePad, { paddingHorizontal: side }]}>
          <Pressable
            ref={asRef}
            onPress={() => act({ do: 'sheet', sheet: 'as' })}
            style={({ pressed }) => [
              styles.as,
              stacked && styles.asStacked,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${chosen.replaceAll(' · ', ', ')}`}
            accessibilityState={{ expanded: flow.sheet === 'as' }}
            testID="demo.write.previewAs"
          >
            <Words size={15} line={1.3} ink={INK2}>
              {label}
            </Words>
            <View style={[styles.asName, stacked ? styles.wide : styles.grow]}>
              <Words size={17} line={1.3} style={styles.grow}>
                {chosen}
              </Words>
              <KitMark name="down" size={chevron} ink={INK2} weight={2.2} />
            </View>
          </Pressable>
          <View style={[styles.halves, across && styles.across]}>
            <View style={across && styles.pageHalf}>
              <Heading>{t('eventMessages.previewHeading', { name: person.name })}</Heading>
              <GuestPage flow={flow} person={person} across={across} />
            </View>
            <View style={across && styles.grow}>
              {what.kind !== 'none' && (
                <>
                  <Heading>{t('eventMessages.whatSoirelySends')}</Heading>
                  <WhatGoes person={person} what={what} />
                </>
              )}
              {what.kind === 'email' && (
                <View style={styles.ours}>
                  <Words size={13} line={1.4} ink={INK2} accessible>
                    {t('eventMessages.onlyOurs')}
                  </Words>
                </View>
              )}
            </View>
          </View>
        </View>
      </LayerBody>
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <Words
      size={13}
      line={1.35}
      weight="semibold"
      ink={INK2}
      accessible
      accessibilityRole="header"
      style={styles.heading}
    >
      {children}
    </Words>
  );
}

function GuestPage({ flow, person, across }: { flow: Flow; person: Person; across: boolean }) {
  const { event } = useSpeech();
  const theirs = speechIn(person.language, event);
  const { title, wire } = flow.written;
  const when = [
    laterDate(theirs, event.startsAt),
    laterTime(theirs, event.startsAt),
    ...(event.venue == null ? [] : [event.venue]),
  ];

  return (
    <Card style={styles.clipped} testID="demo.write.previewed.page">
      <View style={[styles.pageHead, across && styles.pageHeadPad]}>
        <Words
          size={across ? 19 : 20}
          line={1.25}
          weight="bold"
          tracking={-0.02}
          ink={tokens.colorInkOnDark}
          accessible
        >
          {event.name}
        </Words>
        <Words
          size={13}
          line={1.4}
          ink={tokens.colorInkOnDark}
          figures
          accessible
          accessibilityLabel={when.join(', ')}
        >
          {when.join(' · ')}
        </Words>
      </View>
      <View style={styles.pageBody}>
        {!isBlank(title) && (
          <Words size={17} line={1.3} weight="bold" accessible>
            {title}
          </Words>
        )}
        {paragraphsFor(person, wire, event).map((paragraph, at) => (
          <Words key={at} size={16} line={1.45} accessible>
            {paragraph.map((run, index) =>
              run.hosts ? (
                <Words key={index} size={16} line={1.45} weight="bold">
                  {run.text}
                </Words>
              ) : (
                run.text
              ),
            )}
          </Words>
        ))}
      </View>
    </Card>
  );
}

function WhatGoes({
  person,
  what,
}: {
  person: Person;
  what: Exclude<Previewed, { kind: 'none' }>;
}) {
  const { t, event } = useSpeech();
  const mark = useMarkSize(17);
  if (what.kind === 'email') {
    const notice = noticeWords(speechIn(person.language, event), greetingOf(person), ORGANISATION);

    return (
      <Card style={styles.email} testID="demo.write.previewed.email">
        <View style={styles.from}>
          <MessageMark name="email" size={mark} />
          <Words size={13} line={1.4} ink={INK2} accessible style={styles.shrink}>
            {t('eventMessages.emailFrom', { organisation: ORGANISATION })}
          </Words>
        </View>
        <Words size={16} line={1.3} weight="bold" accessible>
          {notice.subject}
        </Words>
        <Words size={15} line={1.45} accessible>
          {notice.dear}
        </Words>
        <Words size={15} line={1.45} accessible>
          {notice.body}
        </Words>
        <View style={styles.read}>
          <Words size={15} line={1.3} weight="semibold" ink={tokens.colorInkOnDark} accessible>
            {notice.button}
          </Words>
        </View>
      </Card>
    );
  }
  const alone = what.kind === 'pageOnly' || what.pageOnly;
  const why =
    what.kind === 'pageOnly'
      ? null
      : what.reason === 'noEmail'
        ? story(t, 'noAddress', { name: person.name })
        : reasonWord(t, what.reason);

  return (
    <Card style={styles.pageOnly} testID="demo.write.previewed.pageOnly">
      <MessageMark name={alone ? 'page' : 'email'} size={mark + 4} />
      <View style={styles.grow}>
        {alone && (
          <Words size={17} line={1.3} weight="semibold" accessible>
            {story(t, 'pageOnlyAlone')}
          </Words>
        )}
        {why != null && (
          <Words size={14} line={1.4} ink={INK2} accessible>
            {why}
          </Words>
        )}
      </View>
    </Card>
  );
}

/** Preview as: everybody the message is to, one tick, a press away from their page. */
export function PreviewAs({
  flow,
  act,
  at,
}: {
  flow: Flow;
  act: (one: Act) => void;
  at: Spot | null;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { bottom } = useSafeAreaInsets();
  const title = useArrival(false);
  const mark = useMarkSize(18);
  const chosen = previewed(flow);
  const close = () => act({ do: 'sheet', sheet: null });

  return (
    <Over
      form="popover"
      at={at}
      most={560}
      onClose={close}
      head={
        phone && (
          <SheetBar
            title={t('eventMessages.previewAs')}
            titleRef={title}
            back={t('eventMessages.cancel')}
            onBack={close}
            stacked={stacked}
            gutter={20}
            testID="demo.write.as"
          />
        )
      }
      testID="demo.write.as"
    >
      <LayerBody hugs foot={phone ? bottom + 12 : 12}>
        <View style={phone ? styles.optionsPhone : styles.options}>
          <Card style={styles.clipped}>
            {writtenTo(flow).map((person, index) => {
              const on = person === chosen;

              return (
                <Pressable
                  key={person.id}
                  onPress={() => {
                    act({ do: 'previewAs', id: person.id });
                    close();
                  }}
                  style={({ pressed }) => pressed && styles.pressed}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={optionWords(t, person).replaceAll(' · ', ', ')}
                  testID={`demo.write.as.${person.id}`}
                >
                  {index > 0 && <Between inset={44} />}
                  <View style={styles.option}>
                    <View style={styles.optionTick}>
                      {on && (
                        <KitMark name="tick" size={mark} ink={tokens.colorAccent} weight={2.6} />
                      )}
                    </View>
                    <Words
                      size={16}
                      line={1.35}
                      weight={on ? 'semibold' : 'regular'}
                      style={styles.grow}
                    >
                      {optionWords(t, person)}
                    </Words>
                  </View>
                </Pressable>
              );
            })}
          </Card>
        </View>
      </LayerBody>
    </Over>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  clipped: { overflow: 'hidden' },
  page: { flex: 1, backgroundColor: LOOK.page },
  inside: { paddingTop: 11 },
  insidePad: { paddingTop: 14 },
  as: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
  },
  asStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  asName: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wide: { alignSelf: 'stretch' },
  halves: { gap: 0 },
  across: { flexDirection: 'row', gap: 18 },
  pageHalf: { flex: 1.09, minWidth: 0 },
  heading: { marginTop: 9, marginBottom: 11, paddingHorizontal: 4 },
  pageHead: {
    gap: 2,
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: tokens.colorAccent,
    backgroundImage: HEAD,
  },
  pageHeadPad: { paddingHorizontal: 14 },
  pageBody: { gap: 7, paddingVertical: 14, paddingHorizontal: 16 },
  email: { gap: 9, paddingVertical: 14, paddingHorizontal: 16 },
  from: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  read: {
    alignSelf: 'flex-start',
    minHeight: 40,
    justifyContent: 'center',
    marginTop: 2,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: tokens.colorAccent,
  },
  pageOnly: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16 },
  ours: { marginTop: 11, paddingHorizontal: 4 },
  options: { padding: 12 },
  optionsPhone: { paddingHorizontal: 20 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  optionTick: { width: 24, alignItems: 'center' },
});

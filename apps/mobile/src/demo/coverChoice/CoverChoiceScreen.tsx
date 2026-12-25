import { useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { EditShell } from '../../components/EventEdits.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  PageGroup,
  PageHeader,
  Row,
  SectionCard,
  StatusPill,
  TapRow,
} from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';
import { CoverChoiceBody, CoverFrame, type PhotoDraft, Surface } from './CoverChoiceParts.tsx';
import {
  type CoverStart,
  type Draft,
  REFUSED_LINE,
  SAMPLE,
  type Saved,
  canSave,
  coverWords,
  draftFor,
  savedOf,
} from './coverChoiceRules.ts';

const KEY_LINE = `${SAMPLE.date} · ${SAMPLE.venue}`;

function photoFor(saved: Saved): PhotoDraft {
  return { position: 'middle', described: saved.kind === 'photo' ? saved.description : '' };
}

export function CoverChoiceScreen({ start }: { start: CoverStart }) {
  if (start.state === 'new') return <NewEventCover start={start} />;
  if (start.state === 'shows') return <WhereItShows saved={start.saved} />;

  return <Overview start={start} />;
}

/** New event › Cover: the same choice inline in the form, starting on Default. */
function NewEventCover({ start }: { start: CoverStart }) {
  const wide = useLayout().kind !== 'phone';
  const [draft, setDraft] = useState<Draft>(start.draft);
  const [photo, setPhoto] = useState<PhotoDraft>(photoFor(start.saved));
  const [created, setCreated] = useState<string | null>(null);
  const waiting = draft.choice !== 'default' && !canSave(start.saved, draft);

  return (
    <PatternPage back="Events">
      {(_, tablet) => (
        <View style={[styles.stack, tablet && styles.reading]}>
          <PageHeader title="New event" tablet={tablet} />
          <SectionCard heading="Cover">
            <View style={styles.inCard}>
              <CoverChoiceBody
                saved={start.saved}
                draft={draft}
                photo={photo}
                wide={wide}
                onDraft={(next) => {
                  setDraft(next);
                  setCreated(null);
                }}
                onPhoto={setPhoto}
              />
            </View>
          </SectionCard>
          <PrimaryButton
            label="Create event"
            onPress={() =>
              setCreated(
                waiting
                  ? draft.choice === 'colour'
                    ? 'Choose a colour, or pick Default, before the event is created.'
                    : 'Upload a photo, or pick Default, before the event is created.'
                  : `Created with the cover ${coverWords(savedOf(draft, photo.described))}.`,
              )
            }
            testID="demo.cover.create"
          />
          {created != null && (
            <DemoOnly title="In the demo nothing is created or sent.">
              <Text size={15}>{created}</Text>
            </DemoOnly>
          )}
        </View>
      )}
    </PatternPage>
  );
}

/** The event's overview on the shared page pattern, its cover on top, and Cover under Name and cover opening the edit. */
function Overview({ start }: { start: CoverStart }) {
  const wide = useLayout().kind !== 'phone';
  const opener = useRef<ViewInstance>(null);
  const [saved, setSaved] = useState<Saved>(start.saved);
  const [open, setOpen] = useState(start.editing && start.canManage);
  const [draft, setDraft] = useState<Draft>(start.draft);
  const [photo, setPhoto] = useState<PhotoDraft>(photoFor(start.saved));
  const [failed, setFailed] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);

  const openEdit = () => {
    setDraft(draftFor(saved));
    setPhoto(photoFor(saved));
    setFailed(null);
    setOpen(true);
  };

  return (
    <>
      <PatternPage back="Events">
        {(_, tablet) => (
          <View style={[styles.stack, tablet && styles.reading]}>
            <CoverFrame shown={saved} id="cover-overview" />
            <PageHeader title={SAMPLE.name} status="Live" keyLine={KEY_LINE} tablet={tablet} />
            {told != null && <EventNotice tone="quiet" words={told} />}
            <PageGroup name="About the event">
              <SectionCard heading="Name and cover">
                <Row label="Name" value={SAMPLE.name} />
                <View ref={opener} collapsable={false}>
                  {start.canManage ? (
                    <TapRow
                      glyph="photo"
                      label="Cover"
                      value={coverWords(saved)}
                      onPress={openEdit}
                      testID="demo.cover.row"
                    />
                  ) : (
                    <Row label="Cover" value={coverWords(saved)} />
                  )}
                </View>
              </SectionCard>
            </PageGroup>
            {!start.canManage && (
              <View style={styles.viewOnly}>
                <Glyph name="eye" size={tokens.sizeMark} ink={tokens.colorInkSecondary} />
                <Text size={15} muted style={styles.grow}>
                  You can view this event. Someone who can manage it can change the cover.
                </Text>
              </View>
            )}
          </View>
        )}
      </PatternPage>
      <EditShell
        open={open}
        title="Cover"
        testID="demo.cover.edit"
        opener={opener}
        changed={canSave(saved, draft)}
        onSave={() => {
          if (start.refuses) {
            setFailed(REFUSED_LINE);
            return;
          }
          const next = savedOf(draft, photo.described);
          setSaved(next);
          setTold(`Cover saved · ${coverWords(next)}`);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
        asking={start.asking}
        failed={failed}
      >
        <CoverChoiceBody
          saved={saved}
          draft={draft}
          photo={photo}
          wide={wide}
          onDraft={setDraft}
          onPhoto={setPhoto}
        />
      </EditShell>
    </>
  );
}

/** A saved swatch wherever the product shows the event's cover; a colour has no photo, so nothing describes it. */
function WhereItShows({ saved }: { saved: Saved }) {
  const { kind } = useLayout();
  const tablet = kind !== 'phone';

  return (
    <PatternPage back="Demo">
      {() => (
        <View style={styles.stack}>
          <PageHeader title="Where a saved colour shows" tablet={tablet} />
          <Text size={15} muted>
            Berry, saved on another device. The same solid colour everywhere, whatever this viewer’s
            Personalisation scheme.
          </Text>
          <View style={[styles.surfaces, tablet && styles.surfacesWide]}>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Event overview" source="The cover at the top of the event">
                <CoverFrame shown={saved} id="shows-overview" title={SAMPLE.name} line={KEY_LINE} />
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Events card" source="Events, the event’s card">
                <View style={styles.card}>
                  <CoverFrame shown={saved} id="shows-card" radius={0} aspect={2.4} />
                  <View style={styles.cardWords}>
                    <Text size={17} weight="semibold">
                      {SAMPLE.name}
                    </Text>
                    <Text size={15} muted>
                      {`${SAMPLE.dateShort} · ${SAMPLE.starts}`}
                    </Text>
                    <StatusPill word="Live" />
                  </View>
                </View>
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Today cover" source="Today, on the day of the event">
                <CoverFrame
                  shown={saved}
                  id="shows-today"
                  title={SAMPLE.name}
                  line={`Today · ${SAMPLE.starts} · ${SAMPLE.venue}`}
                  aspect={4 / 3}
                />
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface name="Guest invitation page" source="What a guest opens from the link">
                <View style={styles.card}>
                  <CoverFrame shown={saved} id="shows-guest" radius={0} />
                  <View style={styles.cardWords}>
                    <Text size={tokens.typeTitlePage.size} weight="bold">
                      {SAMPLE.name}
                    </Text>
                    <Text size={15} muted>
                      {KEY_LINE}
                    </Text>
                  </View>
                </View>
              </Surface>
            </View>
            <View style={[styles.surfaceCell, tablet && styles.half]}>
              <Surface
                name="Link preview"
                source="A fresh invitation link in a message, for a Live event"
              >
                <View style={styles.bubble}>
                  <CoverFrame shown={saved} id="shows-link" radius={0} aspect={1.91} />
                  <View style={styles.cardWords}>
                    <Text size={15} weight="semibold">
                      {SAMPLE.name}
                    </Text>
                    <Text size={tokens.typeSmall.size} muted>
                      {SAMPLE.link}
                    </Text>
                  </View>
                </View>
              </Surface>
            </View>
          </View>
        </View>
      )}
    </PatternPage>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.space3xl },
  reading: { width: '100%', maxWidth: PROPOSED.sizeReadingColumn },
  inCard: { paddingTop: tokens.spaceSm, paddingBottom: tokens.spaceLg },
  viewOnly: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  grow: { flex: 1 },
  surfaces: { gap: tokens.space3xl },
  surfacesWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space3xl },
  surfaceCell: { width: '100%' },
  half: { width: '47%' },
  card: {
    overflow: 'hidden',
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardWords: { padding: tokens.spaceXl, gap: tokens.spaceXs, alignItems: 'flex-start' },
  bubble: {
    width: '82%',
    overflow: 'hidden',
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
});

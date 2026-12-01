import { ApiError, type GuestMessagePreview, type OrganisationEvent } from '@soirely/api-client';
import {
  INSERTABLE_TOKENS,
  type MessageToken,
  fillMessage,
  messageSegments,
  tokenValues,
} from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import {
  type PreviewAnswer,
  type PreviewPerson,
  type Previewing,
  previewLines,
} from '../../kit/messagePreview.ts';
import { meshFor } from '../../kit/today.ts';
import { useSignedIn } from '../../signedIn.ts';
import { tokens } from '../../theme/tokens.ts';
import { EventField } from '../EventField.tsx';
import { EventMesh } from '../EventMesh.tsx';
import { SheetBody } from '../FormLayers.tsx';
import { Glyph } from '../Glyph.tsx';
import { keyboardTopNow } from '../keyboardWatch.ts';
import { Notice } from '../Notice.tsx';
import { useReadOut } from '../ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Sheet } from '../Sheet.tsx';
import { type Anchor, AnchoredMenu, Row, TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';

type Opener = RefObject<ScreenReaderTarget | null>;

const GAP = tokens.spaceXxs;
const INSERT_WIDTH = 360;
const SELECT_WIDTH = 360;

function InsertRows({
  role,
  inSheet,
  onInsert,
}: {
  role: 'menuitem' | 'button';
  inSheet: boolean;
  onInsert: (token: MessageToken) => void;
}) {
  const { t } = useTranslation();

  return INSERTABLE_TOKENS.map((token) => {
    const word = t(`eventMessages.token.${token}`);
    const line = t(`eventMessages.tokenLine.${token}`);

    return (
      <Pressable
        key={token}
        onPress={() => onInsert(token)}
        style={({ pressed }) => [
          styles.insertRow,
          inSheet ? styles.sheetRow : styles.menuRow,
          pressed && styles.rowPressed,
        ]}
        accessibilityRole={role}
        accessibilityLabel={`${word}, ${line}`}
        testID={`messages.insert.${token}`}
      >
        <View style={styles.token}>
          <Text size={14} weight="semibold" accessible={false} style={styles.accent}>
            {word}
          </Text>
        </View>
        <Text size={14} weight="medium" accessible={false} style={[styles.secondary, styles.line]}>
          {line}
        </Text>
      </Pressable>
    );
  });
}

/** Insert (sc-3960): each token's word with its line; a menu at the Insert button on the iPad, a sheet with Cancel on the phone. */
export function InsertMenu({
  open,
  phone,
  at,
  opener,
  onInsert,
  onClose,
}: {
  open: boolean;
  phone: boolean;
  at: Anchor | null;
  opener: Opener;
  onInsert: (token: MessageToken) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={onClose}
        scrimLabel={t('eventMessages.cancel')}
        opener={opener}
        testID="messages.insertSheet"
      >
        <SheetBody
          title={t('eventMessages.insert')}
          close={t('eventMessages.cancel')}
          onClose={onClose}
          closeTestID="messages.insert.cancel"
        >
          <View>
            <InsertRows role="button" inSheet onInsert={onInsert} />
          </View>
        </SheetBody>
      </Sheet>
    );

  const keys = keyboardTopNow(0);

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={onClose}
      opener={opener}
      width={INSERT_WIDTH}
      align="start"
      below={GAP}
      floor={keys == null ? null : keys - GAP}
      testID="messages.insertMenu"
    >
      <InsertRows role="menuitem" inSheet={false} onInsert={onInsert} />
    </AnchoredMenu>
  );
}

function useOption(): (person: PreviewPerson) => string {
  const { t } = useTranslation();

  return (person) =>
    t('eventMessages.previewOption', {
      name: person.name,
      language: t(`languageNames.${person.language}`, { defaultValue: person.language }),
    });
}

/** Preview as: on the iPad a labelled box that opens a menu, as a select does; on the phone a row that opens a sheet. */
function PreviewAsControl({
  person,
  phone,
  open,
  ref,
  onOpen,
}: {
  person: PreviewPerson;
  phone: boolean;
  open: boolean;
  ref: Ref<ViewInstance>;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const shown = useOption()(person);
  const label = t('eventMessages.previewAs');

  if (phone)
    return (
      <Row
        ref={ref}
        title={label}
        value={shown}
        opens
        onPress={onOpen}
        accessibilityLabel={`${label}, ${shown}`}
        accessibilityState={{ expanded: open }}
        testID="messages.previewAs"
      />
    );

  return (
    <View style={styles.select}>
      <EventField label={label}>
        <Pressable
          ref={ref}
          onPress={onOpen}
          style={({ pressed }) => [styles.box, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityValue={{ text: shown }}
          accessibilityState={{ expanded: open }}
          testID="messages.previewAs"
        >
          <Text size={16} weight="medium" accessible={false} style={styles.grow}>
            {shown}
          </Text>
          <Glyph name="down" size={15} ink={tokens.colorInkSecondary} weight={2.4} />
        </Pressable>
      </EventField>
    </View>
  );
}

function AsChoices({
  shown,
  people,
  inSheet,
  shownRef,
  onPick,
}: {
  shown: string;
  people: readonly PreviewPerson[];
  inSheet: boolean;
  shownRef: Ref<ViewInstance>;
  onPick: (who: string) => void;
}) {
  const option = useOption();

  return people.map((person) => {
    const on = person.id === shown;
    const words = option(person);

    return (
      <Pressable
        key={person.id}
        ref={on ? shownRef : undefined}
        onPress={() => onPick(person.id)}
        style={({ pressed }) => [
          styles.option,
          inSheet ? styles.sheetRow : styles.menuRow,
          on && styles.lit,
          pressed && styles.pressed,
        ]}
        accessibilityRole={inSheet ? 'button' : 'menuitem'}
        accessibilityState={{ selected: on }}
        accessibilityLabel={words}
        testID={`messages.previewAs.${person.id}`}
      >
        <Text size={16} weight="semibold" accessible={false} style={styles.grow}>
          {words}
        </Text>
        {on && <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} />}
      </Pressable>
    );
  });
}

/** Preview as's options: a menu under the box on the iPad, a sheet with Cancel on the phone; focus starts on the one shown. */
function PreviewAsChooser({
  open,
  phone,
  at,
  shown,
  people,
  opener,
  onPick,
  onClose,
}: {
  open: boolean;
  phone: boolean;
  at: Anchor | null;
  shown: string;
  people: readonly PreviewPerson[];
  opener: Opener;
  onPick: (who: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const shownRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (!open) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(shownRef.current), 600);

    return () => clearTimeout(later);
  }, [open]);

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={onClose}
        scrimLabel={t('eventMessages.cancel')}
        opener={opener}
        testID="messages.previewAsSheet"
      >
        <SheetBody
          title={t('eventMessages.previewAs')}
          close={t('eventMessages.cancel')}
          onClose={onClose}
          closeTestID="messages.previewAs.cancel"
        >
          <View>
            <AsChoices shown={shown} people={people} inSheet shownRef={shownRef} onPick={onPick} />
          </View>
        </SheetBody>
      </Sheet>
    );

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={onClose}
      opener={opener}
      width={at?.width ?? SELECT_WIDTH}
      align="start"
      testID="messages.previewAsMenu"
    >
      <AsChoices
        shown={shown}
        people={people}
        inSheet={false}
        shownRef={shownRef}
        onPick={onPick}
      />
    </AnchoredMenu>
  );
}

function startTime(event: OrganisationEvent, language: string): string {
  return new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: event.timeZone,
  }).format(new Date(event.startsAt));
}

/** The message as the guest's own page shows it: the cover, then the hosts' words in a figure, signed. */
function PagePreview({
  event,
  preview,
  subject,
  wire,
  now,
}: {
  event: OrganisationEvent;
  preview: GuestMessagePreview;
  subject: string;
  wire: string;
  now: Date;
}) {
  const { t } = useTranslation();
  const { guest } = preview;
  const values = tokenValues(
    { fullName: guest.name, greetAs: guest.greetAs },
    event,
    guest.language,
    now,
  );
  const heading = subject.trim();
  const words = fillMessage(messageSegments(wire), values);
  const cover = [values.date, startTime(event, guest.language), event.venue?.name]
    .filter((part) => part != null && part !== '')
    .join(' · ');
  const photo = event.cover == null ? null : { cover: event.cover, type: event.type };

  return (
    <View
      style={styles.page}
      accessible
      accessibilityLabel={[
        t('eventMessages.previewHeading', { name: guest.name }),
        event.name,
        cover,
        heading,
        words,
        values.hosts,
      ]
        .filter((part) => part !== '')
        .join('. ')}
    >
      <View style={styles.cover}>
        <EventMesh event={{ mesh: meshFor(event.id), photo }} shade="band" />
        <View style={styles.coverWords}>
          <Text size={20} weight="bold" accessible={false} style={[styles.white, styles.title]}>
            {event.name}
          </Text>
          <Text size={13.5} weight="medium" accessible={false} style={styles.white}>
            {cover}
          </Text>
        </View>
      </View>
      <View style={styles.figureAt}>
        <View style={styles.figure}>
          {heading !== '' && (
            <Text size={17} weight="bold" accessible={false} style={styles.heading}>
              {heading}
            </Text>
          )}
          <Text size={16} weight="medium" accessible={false} style={styles.words}>
            {words}
          </Text>
          <Text
            size={15}
            weight="semibold"
            accessible={false}
            style={[styles.secondary, styles.signed]}
          >
            {values.hosts}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** What Soirely sends: the app tells guests by email only (sc-32077), so the email notice is the one. */
function Notices({ preview }: { preview: GuestMessagePreview }) {
  const { t } = useTranslation();
  const organisation = useSignedIn().organisation?.name ?? '';

  if (preview.notices.length === 0) return null;

  return (
    <View style={styles.notices}>
      <Text size={14} weight="semibold" accessibilityRole="header">
        {t('eventMessages.whatSoirelySends')}
      </Text>
      {preview.notices.map((notice) => (
        <View key={notice.channel} style={styles.email}>
          <View style={styles.from}>
            <Glyph name="mail" size={14} ink={tokens.colorInkSecondary} />
            <Text size={13} weight="semibold" style={[styles.secondary, styles.grow]}>
              {t('eventMessages.emailFrom', { organisation })}
            </Text>
          </View>
          <Text size={15} weight="bold" style={styles.noticeSubject}>
            {notice.subject}
          </Text>
          <Text size={14} weight="medium" style={styles.body}>
            {notice.text}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** While a guest's preview is filled in: the words said once, over the page drawn as Sunk shapes. */
function Filling({ name, columns }: { name: string; columns: boolean }) {
  const { t } = useTranslation();
  const words = t('eventMessages.filling', { name });
  useReadOut(words);

  return (
    <View style={styles.filling} testID="messages.preview.filling">
      <Text size={14.5} weight="medium" style={styles.secondary}>
        {words}
      </Text>
      <View
        style={columns ? styles.columns : styles.stacked}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={[styles.sunkPage, columns && styles.pageColumn]}>
          <View style={styles.sunkCover} />
          <View style={styles.sunkFigure}>
            {[88, 96, 70, 42].map((width) => (
              <View key={width} style={[styles.sunkBar, { width: `${width}%` }]} />
            ))}
          </View>
        </View>
        <View style={[styles.sunkNotice, columns && styles.grow]} />
      </View>
    </View>
  );
}

/** Under the heading: the one the preview found is no longer a guest, and who it is filled in for instead, said without moving focus. */
function NoLongerGuest({ words }: { words: string }) {
  useReadOut(words);

  return (
    <View style={styles.gone} testID="messages.preview.gone">
      <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
      <Text size={14} weight="medium" style={[styles.secondary, styles.grow, styles.goneWords]}>
        {words}
      </Text>
    </View>
  );
}

/** As one guest will see it: Preview as, the page they open, and what Soirely sends them, never the hosts' words. */
export function MessagePreview({
  event,
  people,
  previewing,
  subject,
  wire,
  now,
  columns,
  phone,
  onChoose,
  onRetry,
  onAnswer,
}: {
  event: OrganisationEvent;
  people: readonly PreviewPerson[];
  previewing: Previewing;
  subject: string;
  wire: string;
  now: Date;
  columns: boolean;
  phone: boolean;
  onChoose: (who: string) => void;
  onRetry: () => void;
  onAnswer: (who: string, answer: PreviewAnswer) => void;
}) {
  const { t } = useTranslation();
  const control = useRef<ViewInstance>(null);
  const [choosing, setChoosing] = useState(false);
  const [at, setAt] = useState<Anchor | null>(null);
  const { who, load } = previewing;
  const person = people.find((one) => one.id === who);
  const filling = load.kind === 'filling';

  useEffect(() => {
    if (!filling) return undefined;
    let current = true;

    api.guestMessagePreview(event.id, who).then(
      (preview) => current && onAnswer(who, { kind: 'filled', preview }),
      (error: unknown) => {
        if (!current) return;
        onAnswer(
          who,
          error instanceof ApiError && error.status === 404 ? { kind: 'gone' } : { kind: 'failed' },
        );
      },
    );

    return () => {
      current = false;
    };
  }, [event.id, who, filling, onAnswer]);

  useEffect(() => {
    if (!choosing || phone) return undefined;
    // The box is measured once the menu's opening press has settled.
    const later = setTimeout(() => {
      control.current?.measureInWindow((x, y, width, height) =>
        setAt({ x, y: y + height, width, top: y }),
      );
    }, 300);

    return () => clearTimeout(later);
  }, [choosing, phone]);

  if (person == null) return null;

  let shown: ReactNode;
  if (load.kind === 'filling') shown = <Filling name={person.name} columns={columns} />;
  else if (load.kind === 'failed')
    shown = (
      <Notice
        tone="broken"
        mark={tokens.marks.broken.glyph}
        title={t('eventMessages.previewFailed', { name: person.name })}
        body={t('eventMessages.previewFailedLine')}
        action={{
          label: t('eventMessages.tryAgain'),
          onPress: onRetry,
          testID: 'messages.preview.tryAgain',
        }}
        announce
      />
    );
  else {
    const page = (
      <PagePreview event={event} preview={load.preview} subject={subject} wire={wire} now={now} />
    );

    shown = columns ? (
      <View style={styles.columns}>
        <View style={styles.pageColumn}>{page}</View>
        <View style={styles.grow}>
          <Notices preview={load.preview} />
        </View>
      </View>
    ) : (
      <>
        {page}
        <Notices preview={load.preview} />
      </>
    );
  }

  const close = () => {
    setAt(null);
    setChoosing(false);
  };

  return (
    <View style={styles.preview} testID="messages.preview">
      <Text size={14} weight="semibold" accessibilityRole="header">
        {t('eventMessages.previewHeading', { name: person.name })}
      </Text>
      <PreviewAsControl
        ref={control}
        person={person}
        phone={phone}
        open={choosing}
        onOpen={() => setChoosing(true)}
      />
      {previewing.goneSaid != null && (
        <NoLongerGuest words={t('eventMessages.noLongerGuest', previewing.goneSaid)} />
      )}
      {shown}
      {load.kind === 'filled' && (
        <View style={styles.lines}>
          {previewLines(wire, load.preview).map(({ key, ...values }) => {
            const line = t(`eventMessages.${key}`, {
              ...values,
              language: t(`languageNamesInSentence.${load.preview.guest.language}`, {
                defaultValue: load.preview.guest.language,
              }),
            });

            return (
              <Text key={key} size={13.5} weight="medium" style={[styles.secondary, styles.small]}>
                {line}
              </Text>
            );
          })}
        </View>
      )}
      <PreviewAsChooser
        open={choosing && (phone || at != null)}
        phone={phone}
        at={choosing ? at : null}
        shown={who}
        people={people}
        opener={control}
        onPick={(next) => {
          close();
          onChoose(next);
        }}
        onClose={close}
      />
    </View>
  );
}

/** The preview's one-line bar: back to the words, Preview on, and Send. */
export function PreviewBar({ send, onEdit }: { send: ReactNode; onEdit: () => void }) {
  const { t } = useTranslation();

  return (
    <View style={styles.bar}>
      <TextAction
        label={t('eventMessages.edit')}
        glyph="edit"
        onPress={onEdit}
        testID="messages.edit"
      />
      <TextAction
        label={t('eventMessages.previewOn')}
        glyph="eye"
        onPress={onEdit}
        accessibilityLabel={`${t('eventMessages.previewOn')}, ${t('eventMessages.preview')}`}
        testID="messages.previewOn"
      />
      <View style={styles.grow} />
      {send}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  white: { color: tokens.colorInkOnDark },
  pressed: { opacity: tokens.opacityPressed },
  line: { lineHeight: 14 * 1.4 },
  insertRow: {
    minHeight: 64,
    justifyContent: 'center',
    gap: tokens.spaceXxs,
    paddingVertical: tokens.spaceMd,
  },
  menuRow: { paddingHorizontal: tokens.spaceXl },
  sheetRow: {
    marginHorizontal: -tokens.spaceMd,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
  },
  rowPressed: { backgroundColor: tokens.colorInset },
  token: {
    alignSelf: 'flex-start',
    minHeight: 24,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceSm,
    borderRadius: 7,
    backgroundColor: tokens.colorAccentTint,
  },
  select: { maxWidth: SELECT_WIDTH },
  box: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingLeft: 14.5,
    paddingRight: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  lit: { backgroundColor: tokens.colorAccentTint },
  preview: { gap: 14 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXxl },
  pageColumn: { width: '52%' },
  page: {
    overflow: 'hidden',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cover: { minHeight: 112, justifyContent: 'flex-end', overflow: 'hidden' },
  coverWords: {
    gap: tokens.spaceXxs,
    paddingTop: tokens.space3xl,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: 14,
  },
  title: { letterSpacing: -0.4, lineHeight: 20 * 1.2 },
  figureAt: { paddingTop: 14, paddingHorizontal: 14, paddingBottom: tokens.spaceXl },
  figure: {
    gap: tokens.spaceXxs,
    paddingVertical: 18,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  heading: { lineHeight: 17 * 1.35 },
  words: { lineHeight: 16 * 1.45 },
  signed: { marginTop: tokens.spaceXxs, lineHeight: 15 * 1.4 },
  notices: { gap: tokens.spaceMd },
  email: {
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.spaceXl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  from: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  noticeSubject: { lineHeight: 15 * 1.3 },
  body: { lineHeight: 14 * 1.45 },
  lines: { gap: tokens.spaceXxs },
  small: { lineHeight: 13.5 * 1.45 },
  gone: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  goneWords: { lineHeight: 14 * 1.4 },
  filling: { gap: tokens.spaceMd },
  stacked: { gap: 14 },
  sunkPage: {
    overflow: 'hidden',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  sunkCover: { height: 112, backgroundColor: tokens.colorNeutralFill },
  sunkFigure: { gap: tokens.spaceSm, padding: tokens.spaceXl },
  sunkBar: { height: 14, borderRadius: 7, backgroundColor: tokens.colorNeutralFill },
  sunkNotice: {
    height: 150,
    borderRadius: tokens.spaceXl,
    backgroundColor: tokens.colorNeutralFill,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXl,
    paddingVertical: tokens.spaceXs,
    paddingLeft: 14,
    paddingRight: tokens.spaceXs,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    ...tokens.elevationNative.popover.ios,
    elevation: tokens.elevationNative.popover.android.elevation,
  },
});

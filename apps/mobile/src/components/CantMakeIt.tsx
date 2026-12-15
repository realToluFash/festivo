import { ApiError, type OwnShift } from '@soirely/api-client';
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { type Refusal, ownShiftLine, refusalOf } from '../kit/cantMakeIt.ts';
import { useLayout } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { Glyph } from './Glyph.tsx';
import { readOut } from './ReadOut.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { Sheet, SheetActions } from './Sheet.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';

export interface CantMakeIt {
  /** The shift as the person's last press left it, ahead of the next read. */
  shown: (shift: OwnShift) => OwnShift;
  /** A shift's one button, or the told line with I can make it after all once it is marked. */
  acts: (shift: OwnShift) => ReactNode;
  /** A refused press, at the top of the page. */
  notice: ReactNode;
  sheet: ReactNode;
}

/** Can't make it in the app (sc-112423), on Your night before it opens and once it is open: sc-112434's question, mark and unmark, as the demo /demo/my-night?state=closed_ask draws them. */
export function useCantMakeIt({
  eventId,
  organisation,
  longEvent,
  shifts,
  asking,
  onReload,
}: {
  eventId: string;
  organisation: string;
  longEvent: boolean;
  /** Every shift the page shows, as last read: a new read is a new list. */
  shifts: readonly OwnShift[];
  /** The shift whose question opens on arrival, from the reminder's action, until the person answers it. */
  asking: string | null;
  onReload: () => void;
}): CantMakeIt {
  const { t } = useTranslation();
  const locale = dateLocale();
  const phone = useLayout().kind === 'phone';
  const [chosen, setOpen] = useState<string | null | undefined>(undefined);
  const open = chosen === undefined ? asking : chosen;
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pressed, setPressed] = useState<{
    on: readonly OwnShift[];
    marks: Readonly<Record<string, boolean>>;
  }>({ on: shifts, marks: {} });
  const refs = useRef(new Map<string, ViewInstance>());
  const opener = useRef<ScreenReaderTarget | null>(null);

  // A press stands until the next read.
  const marks = pressed.on === shifts ? pressed.marks : {};
  const shown = (shift: OwnShift): OwnShift => {
    const cant = marks[shift.id];

    return cant == null ? shift : { ...shift, cantMakeIt: cant };
  };
  const line = (shift: OwnShift) => ownShiftLine(t, shift, longEvent, locale);
  const keep = (key: string) => (view: ViewInstance | null) => {
    if (view == null) refs.current.delete(key);
    else refs.current.set(key, view);
  };
  const focus = (key: string) =>
    setTimeout(() => moveScreenReaderFocus(refs.current.get(key) ?? null), SETTLED_MS);

  async function send(shift: OwnShift, cant: boolean): Promise<boolean> {
    setBusy(true);
    try {
      await api.markMyShift(eventId, shift.id, cant);
      setRefusal(null);
      setPressed({ on: shifts, marks: { ...marks, [shift.id]: cant } });
      onReload();
      return true;
    } catch (error) {
      const why = refusalOf(error);
      if (why != null) {
        setOpen(null);
        setRefusal(why);
        readOut(t(`myNight.cantMakeIt.${why}`));
        onReload();
      } else if (error instanceof ApiError && error.status === 404) {
        setOpen(null);
        onReload();
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  function press(shift: OwnShift): void {
    opener.current = refs.current.get(`press-${shift.id}`) ?? null;
    setOpen(shift.id);
  }

  async function confirm(shift: OwnShift): Promise<void> {
    if (busy || !(await send(shift, true))) return;
    setOpen(null);
    readOut(t('myNight.cantMakeIt.told', { organisation }));
    focus(`after-${shift.id}`);
  }

  async function unmark(shift: OwnShift): Promise<void> {
    if (busy || !(await send(shift, false))) return;
    focus(`press-${shift.id}`);
  }

  function acts(raw: OwnShift): ReactNode {
    const shift = shown(raw);
    if (!shift.changeable) return null;

    return shift.cantMakeIt ? (
      <View style={styles.told}>
        <View style={styles.toldLine}>
          <Glyph name="slash" size={18} ink={tokens.colorAttentionText} weight={2.2} />
          <Text size={17} weight="semibold" style={[styles.attention, styles.shrink]}>
            {t('myNight.cantMakeIt.told', { organisation })}
          </Text>
        </View>
        <SecondaryButton
          ref={keep(`after-${shift.id}`)}
          label={t('myNight.cantMakeIt.afterAll')}
          accessibilityLabel={t('myNight.cantMakeIt.afterAllFor', {
            job: shift.job,
            line: line(shift),
          })}
          onPress={() => void unmark(shift)}
          testID={`cant.after.${shift.id}`}
        />
      </View>
    ) : (
      <SecondaryButton
        ref={keep(`press-${shift.id}`)}
        label={t('myNight.cantMakeIt.press')}
        accessibilityLabel={t('myNight.cantMakeIt.pressFor', { job: shift.job, line: line(shift) })}
        onPress={() => press(shift)}
        testID={`cant.press.${shift.id}`}
      />
    );
  }

  const asked = shifts
    .map(shown)
    .find((one) => one.id === open && one.changeable && !one.cantMakeIt);
  const keepButton = (
    <SecondaryButton
      label={t('myNight.cantMakeIt.keep')}
      onPress={() => setOpen(null)}
      testID="cant.keep"
    />
  );
  const goButton =
    asked == null ? null : (
      <PrimaryButton
        label={t('myNight.cantMakeIt.press')}
        onPress={() => void confirm(asked)}
        busy={busy}
        testID="cant.go"
      />
    );

  const sheet = (
    <Sheet
      open={asked != null}
      onClose={() => setOpen(null)}
      scrimLabel={t('myNight.cantMakeIt.keep')}
      held={busy}
      opener={opener}
      docked
      testID="cant.sheet"
    >
      <View style={styles.confirm}>
        <Text size={tokens.typeTitleSection.size} weight="bold" accessibilityRole="header">
          {asked == null
            ? ''
            : t('myNight.cantMakeIt.question', { organisation, job: asked.job, line: line(asked) })}
        </Text>
        <SheetActions>
          {phone ? (
            <>
              {goButton}
              {keepButton}
            </>
          ) : (
            <>
              {keepButton}
              {goButton}
            </>
          )}
        </SheetActions>
      </View>
    </Sheet>
  );

  const notice =
    refusal == null ? null : (
      <View style={styles.refused} testID="cant.refused">
        <Glyph name="alert" size={18} ink={tokens.colorBrokenText} />
        <Text size={17} weight="semibold" style={[styles.broken, styles.shrink]}>
          {t(`myNight.cantMakeIt.${refusal}`)}
        </Text>
      </View>
    );

  return { shown, acts, notice, sheet };
}

const styles = StyleSheet.create({
  told: { gap: tokens.spaceSm },
  toldLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  refused: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  confirm: { gap: tokens.spaceXl },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  shrink: { flexShrink: 1 },
});

import type { FinalNumbers } from '@soirely/api-client';
import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Platform } from 'react-native';

import { api } from '../api.ts';
import { type KitchenPress, forgetPress, keepPress, keptPress } from '../kit/kitchenPress.ts';
import {
  KITCHEN_START,
  type Kitchen,
  canGive,
  isUnresolved,
  pressOutcome,
  reduceKitchen,
} from '../kit/kitchenSheet.ts';
import { type WrittenFile, writeToShare } from '../kit/sharedFile.ts';
import { onceSendingSaid } from './ReadOut.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { sheetsGone } from './Sheet.tsx';
import { onceVoiceOverSaid } from './voiceOverSaying.ts';

const PDF = { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' };
/** The API gives up on a PDF within 25 seconds; past these a request is taken as lost, as Android would wait for ever. */
const MAKING_AT_MOST_MS = 60_000;
const CHECK_AT_MOST_MS = 20_000;

type Pdf = { name: string | null; bytes: Uint8Array<ArrayBuffer> };

async function timed<T>(ms: number, ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const waits = new AbortController();
  const timer = setTimeout(() => waits.abort(), ms);
  try {
    return await ask(waits.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** The share sheet takes a screen reader's focus, so what the page says goes first. */
async function onceSaid(words: string): Promise<void> {
  if (!(await AccessibilityInfo.isScreenReaderEnabled())) return;
  if (Platform.OS !== 'ios') return onceSendingSaid(words);
  await new Promise((done) => setTimeout(done, SETTLED_MS));
  await new Promise<void>((done) => onceVoiceOverSaid(done));
}

export interface KitchenSheet {
  s: Kitchen;
  manages: boolean;
  onReload: () => void;
  onDownload: (sendingSaid: () => Promise<void>) => void;
  onDownloadCopy: (id: string, sendingSaid: () => Promise<void>) => void;
  onAsk: () => void;
  onKeep: () => void;
  onPress: (sendingSaid: () => Promise<void>) => void;
  onCheck: () => void;
}

/** The event's Kitchen sheet (sc-209019), held by the event's screen: a press whose answer was lost is still being checked while another area is open. */
export function useKitchenSheet({
  eventId,
  accountId,
  open,
  manages,
  refresh,
}: {
  eventId: string;
  accountId: string;
  open: boolean;
  manages: boolean;
  /** A new number each time the event is read again. */
  refresh: number;
}): KitchenSheet {
  const { t } = useTranslation();
  const [s, go] = useReducer(reduceKitchen, KITCHEN_START);
  const press = useRef<KitchenPress | null>(null);
  const pressing = useRef(false);
  const here = useRef(false);
  /** Drops a read overtaken by a later one, or by copies an answer brought since it was asked. */
  const asked = useRef(0);
  /** Drops a download left behind with the page. */
  const visit = useRef(0);
  const handing = useRef<Promise<void>>(Promise.resolve());
  const refreshed = useRef(refresh);

  const read = useCallback(
    async (quiet: boolean) => {
      const mine = ++asked.current;
      try {
        const [sheet, kept] = await Promise.all([
          api.kitchenSheet(eventId),
          manages && !pressing.current ? keptPress(accountId, eventId) : null,
        ]);
        if (mine !== asked.current) return;
        if (!pressing.current) press.current ??= kept;
        go({ type: 'loaded', final: sheet.finalNumbers, unresolved: kept != null });
      } catch {
        if (mine === asked.current && !quiet) go({ type: 'loadFailed' });
      }
    },
    [eventId, accountId, manages],
  );

  useEffect(() => {
    if (!open) return undefined;
    here.current = true;
    go({ type: 'enter' });
    void read(false);

    return () => {
      here.current = false;
      asked.current += 1;
      visit.current += 1;
    };
  }, [open, read]);

  useEffect(() => {
    if (refreshed.current === refresh) return;
    refreshed.current = refresh;
    if (open && s.load === 'ready') void read(true);
  }, [refresh, open, s.load, read]);

  const settled = useCallback(
    async (key: string) => {
      if (press.current?.key === key) press.current = null;
      await forgetPress(accountId, eventId, key);
    },
    [accountId, eventId],
  );

  const checking = manages && s.attempt === 'checking';
  useEffect(() => {
    if (!checking) return undefined;
    const lost = press.current;
    if (lost == null) {
      go({ type: 'checkFailed' });
      return undefined;
    }
    let live = true;
    const land = (final: FinalNumbers, saved: boolean) => {
      asked.current += 1;
      go(saved ? { type: 'found', final } : { type: 'notSaved', final, after: lost.after });
    };
    timed(CHECK_AT_MOST_MS, (signal) => api.kitchenCopyAttempt(eventId, lost.key, signal)).then(
      async (found) => {
        if (!live) return;
        await settled(lost.key);
        land(found.finalNumbers, found.state === 'saved');
      },
      () => {
        if (live) go({ type: 'checkFailed' });
      },
    );

    return () => {
      live = false;
    };
  }, [checking, eventId, settled]);

  const hand = (file: WrittenFile) => {
    // One share sheet at a time; what the host does with it, Soirely is not told.
    handing.current = handing.current.then(file.hand).catch(() => undefined);
  };

  const share = async (
    make: () => Promise<Pdf>,
    sendingSaid: () => Promise<void>,
    show: (stage: Kitchen['download']) => void,
  ) => {
    const mine = visit.current;
    show('busy');
    try {
      const { name, bytes } = await make();
      if (mine !== visit.current) return;
      const file = await writeToShare(bytes, name ?? `${t('menuPicks.kitchenSheet')}.pdf`, PDF);
      await sendingSaid();
      if (mine !== visit.current) {
        file.discard();
        return;
      }
      show('idle');
      hand(file);
    } catch {
      if (mine === visit.current) show('failed');
    }
  };

  const give = async (sendingSaid: () => Promise<void>) => {
    if (pressing.current || !s.asking || !canGive(s)) return;
    pressing.current = true;
    const mine: KitchenPress = { key: randomUUID(), after: s.final?.copies[0]?.id ?? null };
    press.current = mine;
    go({ type: 'press' });
    let file: WrittenFile | null;
    try {
      await keepPress(accountId, eventId, mine);
      let pdf: Pdf;
      try {
        pdf = await timed(MAKING_AT_MOST_MS, (signal) =>
          api.giveFinalNumbers(eventId, mine.key, signal),
        );
      } catch (error) {
        const outcome = pressOutcome(error);
        if (outcome === 'lost') {
          go({ type: 'lost' });
          return;
        }
        await settled(mine.key);
        go(
          outcome === 'closed'
            ? { type: 'notSaved', final: null, after: mine.after }
            : { type: 'notMade' },
        );
        return;
      }
      await settled(mine.key);
      file = await writeToShare(
        pdf.bytes,
        pdf.name ?? `${t('menuPicks.kitchenSheet')}.pdf`,
        PDF,
      ).catch(() => null);
      await sendingSaid();
      go({ type: 'recorded' });
    } finally {
      pressing.current = false;
    }
    if (!here.current) {
      file?.discard();
      return;
    }
    void read(false);
    if (file == null) return;
    await sheetsGone();
    await onceSaid(t('kitchenSheet.givenKitchen'));
    // The question may have been opened again meanwhile.
    await sheetsGone();
    if (here.current) hand(file);
    else file.discard();
  };

  return {
    // A member who no longer manages the menu can neither check a press nor give again.
    s: manages || !isUnresolved(s) ? s : { ...s, attempt: 'none', asking: false },
    manages,
    onReload: () => {
      go({ type: 'reload' });
      void read(false);
    },
    onDownload: (sendingSaid) => {
      if (s.download === 'busy') return;
      void share(
        () => api.kitchenSheetPdf(eventId),
        sendingSaid,
        (stage) => go({ type: 'download', stage }),
      );
    },
    onDownloadCopy: (id, sendingSaid) => {
      if (s.copyDownload?.stage === 'busy') return;
      void share(
        () => api.kitchenCopyPdf(eventId, id),
        sendingSaid,
        (stage) => go({ type: 'downloadCopy', copy: stage === 'idle' ? null : { id, stage } }),
      );
    },
    onAsk: () => go({ type: 'ask' }),
    onKeep: () => go({ type: 'keep' }),
    onPress: (sendingSaid) => void give(sendingSaid),
    onCheck: () => go({ type: 'check' }),
  };
}

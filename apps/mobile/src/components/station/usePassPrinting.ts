import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Freshness, serverClock } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ticketPrint } from '../../../modules/ticket-print/index.ts';
import type { StationView } from '../../kit/kitchenStation.ts';
import {
  type ChosenPrinter,
  NO_RECORD,
  NO_SETTINGS,
  type NetworkAccess,
  type PrintRecord,
  type PrintSettings,
  type Roll,
  type Which,
  afterDialogue,
  choices,
  dueToPrint,
  failed,
  oneAtATime,
  printable,
  readRecord,
  readSettings,
  rollWidth,
  saveRecord,
  saveSettings,
  sent,
  switchedOn,
  ticketOf,
  ticketsHtml,
  tried,
} from '../../kit/passPrinting.ts';
import { readOut } from '../ReadOut.tsx';

const AFTER_SHEET_MS = 400;

type Here = StationView['here'][number];

/** Printing at the Pass (sc-4018): this device's settings and record, the dialogue by hand, and Print new trays on iOS. */
export function usePassPrinting({
  eventId,
  event,
  view,
  freshness,
  t,
  time,
}: {
  eventId: string;
  event: string;
  view: StationView | null;
  freshness: Freshness | null;
  t: TFunction;
  time: (at: Date | number | string) => string;
}) {
  const ios = Platform.OS === 'ios';
  const [settings, setSettingsState] = useState<PrintSettings>(NO_SETTINGS);
  const [record, setRecordState] = useState<PrintRecord>(NO_RECORD);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loaded = loadedFor === eventId;
  const [panel, setPanel] = useState<'tickets' | 'printing' | null>(null);
  const [which, setWhich] = useState<Which>('unprinted');
  const [pickerClosed, setPickerClosed] = useState(false);
  const [networkRefused, setNetworkRefused] = useState(false);
  const [kick, setKick] = useState(0);
  const recordRef = useRef<PrintRecord>(NO_RECORD);
  const settingsRef = useRef<PrintSettings>(NO_SETTINGS);
  const dialogue = useRef(false);
  const autoBusy = useRef(false);
  const asking = useRef<ChosenPrinter | null>(null);
  const lane = useMemo(() => oneAtATime(), []);

  useEffect(() => {
    let live = true;
    void Promise.all([readSettings(AsyncStorage), readRecord(AsyncStorage, eventId)]).then(
      ([s, r]) => {
        if (!live) return;
        settingsRef.current = ios ? s : { ...s, auto: false, autoSince: null };
        recordRef.current = r;
        setSettingsState(settingsRef.current);
        setRecordState(r);
        setLoadedFor(eventId);
      },
    );
    return () => {
      live = false;
    };
  }, [eventId, ios]);

  const update = useCallback(
    (change: (was: PrintRecord) => PrintRecord) => {
      recordRef.current = change(recordRef.current);
      setRecordState(recordRef.current);
      void saveRecord(AsyncStorage, eventId, recordRef.current).catch(() => undefined);
    },
    [eventId],
  );

  const setSettings = useCallback((change: Partial<PrintSettings>) => {
    settingsRef.current = { ...settingsRef.current, ...change };
    setSettingsState(settingsRef.current);
    void saveSettings(AsyncStorage, settingsRef.current).catch(() => undefined);
  }, []);

  const here: readonly Here[] = useMemo(() => printable(view), [view]);
  const asOf =
    freshness?.state === 'noConnection' && freshness.asOf != null ? time(freshness.asOf) : null;

  const html = useCallback(
    (trays: readonly Here[], roll: Roll) =>
      ticketsHtml(
        trays.map((one) =>
          ticketOf(t, one.tray, one.plates, {
            course: view?.latest ?? '',
            event,
            time,
            asOf,
          }),
        ),
        roll,
        t('station.dishFirst'),
      ),
    [t, view, event, time, asOf],
  );

  const printByHand = useCallback(
    (trays: readonly Here[], afterMs = 0) => {
      const native = ticketPrint;
      if (native == null || trays.length === 0 || dialogue.current) return;
      dialogue.current = true;
      const roll = settingsRef.current.roll;
      const page = html(trays, roll);
      const ids = trays.map((one) => one.tray.id);
      void lane(async () => {
        await new Promise((resolve) => setTimeout(resolve, afterMs));
        return native.print(page, rollWidth(roll), t('station.print.jobName', { event }));
      })
        .then((done) => {
          const at = serverClock.now().toISOString();
          update((was) => afterDialogue(was, done, ids, at));
        })
        .catch(() => undefined)
        .finally(() => {
          dialogue.current = false;
        });
    },
    [lane, html, t, event, update],
  );

  useEffect(() => {
    const native = ticketPrint;
    const printer = settings.printer;
    if (!ios || !loaded || native == null || printer == null || autoBusy.current) return;
    const due = dueToPrint(
      settings,
      here.map((one) => one.tray),
      recordRef.current,
    );
    if (due.length === 0) return;
    const trays = due.flatMap((tray) => here.filter((one) => one.tray.id === tray.id));
    autoBusy.current = true;
    update((was) =>
      tried(
        was,
        trays.map((one) => one.tray.id),
      ),
    );
    const job = t('station.print.jobName', { event });
    void (async () => {
      for (const one of trays) {
        const roll = settingsRef.current.roll;
        const done = await lane(() =>
          native.printTo(printer.url, html([one], roll), rollWidth(roll), job),
        ).catch(() => false);
        const at = serverClock.now().toISOString();
        update((was) => (done ? sent(was, [one.tray.id], at) : failed(was, one.tray.id, at)));
        if (!done) readOut(t('station.print.didNotPrint', { table: one.tray.table }));
      }
      autoBusy.current = false;
      setKick((n) => n + 1);
    })();
  }, [ios, loaded, settings, here, lane, html, t, event, update, kick]);

  const c = choices(
    here.map((one) => ({ id: one.tray.id })),
    record,
    which,
  );

  const turnOn = (printer: ChosenPrinter) => {
    const ask = ticketPrint?.askNetwork;
    asking.current = printer;
    void (ask == null ? Promise.resolve<NetworkAccess>('unknown') : ask(printer.url))
      .catch((): NetworkAccess => 'unknown')
      .then((access) => {
        if (asking.current !== printer) return;
        asking.current = null;
        setNetworkRefused(access === 'refused');
        setSettings(
          switchedOn(settingsRef.current, printer, access, serverClock.now().toISOString()),
        );
      });
  };

  return {
    ios,
    settings,
    record,
    panel,
    choices: c,
    here: here.length,
    off: here.length === 0,
    asOf,
    pickerClosed,
    networkRefused,
    openTickets: () => {
      if (here.length === 0) return;
      setWhich('unprinted');
      setPanel('tickets');
    },
    openPrinting: () => {
      setPickerClosed(false);
      setNetworkRefused(false);
      setPanel('printing');
    },
    close: () => {
      setPanel(null);
      setPickerClosed(false);
      setNetworkRefused(false);
    },
    pickWhich: (next: Which) => {
      if (next === 'unprinted' && c.noneLeft) return;
      setWhich(next);
    },
    printTray: (trayId: string) => printByHand(here.filter((one) => one.tray.id === trayId)),
    printChosen: () => {
      const ids = new Set(c.chosen.map((one) => one.id));
      setPanel(null);
      printByHand(
        here.filter((one) => ids.has(one.tray.id)),
        AFTER_SHEET_MS,
      );
    },
    setRoll: (roll: Roll) => setSettings({ roll }),
    pressSwitch: () => {
      if (!ios || asking.current != null) return;
      if (settingsRef.current.auto) {
        setSettings({ auto: false, autoSince: null });
        return;
      }
      const printer = settingsRef.current.printer;
      if (printer != null) {
        turnOn(printer);
        return;
      }
      void ticketPrint
        ?.pickPrinter()
        .then((chosen) => {
          if (chosen == null) setPickerClosed(true);
          else {
            setPickerClosed(false);
            turnOn(chosen);
          }
        })
        .catch(() => setPickerClosed(true));
    },
    changePrinter: () => {
      void ticketPrint
        ?.pickPrinter()
        .then((chosen) => {
          if (chosen == null) return;
          asking.current = null;
          setSettings({ printer: chosen });
        })
        .catch(() => undefined);
    },
  };
}

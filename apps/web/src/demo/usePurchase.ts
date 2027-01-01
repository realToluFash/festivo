import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

import type { PaidKey, Period } from './comparePlans.ts';
import type { LegalLang } from './legal.ts';
import {
  type BillingRead,
  type BoughtKey,
  type Outcome,
  type PurchaseStart,
  type View,
  isReadOnly,
  outcomeOf,
  payable,
} from './outstandingPurchase.ts';

const READ_MS = 900;
const OPENS_MS = 600;

type Landing = { view: View; on: 'title' | 'heading' | 'pay'; at: number };

export type PurchaseControl = ReturnType<typeof usePurchase>;

/** What the provider holds, what this page last read of it, and what each press does. */
export function usePurchase(start: PurchaseStart | undefined, copy: LegalLang) {
  const [server, setServer] = useState<BillingRead | null>(start?.server ?? null);
  const [seen, setSeen] = useState<BillingRead | null>(start?.seen ?? null);
  const [checking, setChecking] = useState<View | null>(null);
  const [notOpened, setNotOpened] = useState<View | null>(start?.notOpened ?? null);
  const [opens, setOpens] = useState(true);
  const [already, setAlready] = useState(false);
  const [outcome, setOutcome] = useState<{ view: View; outcome: Outcome } | null>(null);
  const [landing, setLanding] = useState<Landing | null>(null);
  const [hosted, setHosted] = useState<View | null>(null);
  const [reloads, setReloads] = useState(0);
  const latest = useRef(server);
  const comparing = useRef(false);
  const reading = useRef<number | undefined>(undefined);
  const opening = useRef<number | undefined>(undefined);

  useEffect(() => {
    latest.current = server;
  }, [server]);

  useEffect(
    () => () => {
      window.clearTimeout(reading.current);
      window.clearTimeout(opening.current);
    },
    [],
  );

  const onCompare = useCallback((open: boolean) => {
    comparing.current = open;
    if (open) return;
    setAlready(false);
    setOutcome((was) => (was?.view === 'compare' ? null : was));
    setNotOpened((was) => (was === 'compare' ? null : was));
  }, []);

  if (start == null || server == null || seen == null) return null;

  const land = (view: View, on: Landing['on']) =>
    setLanding((was) => ({ view, on, at: (was?.at ?? 0) + 1 }));

  const reload = (read: BillingRead) => {
    window.clearTimeout(reading.current);
    window.clearTimeout(opening.current);
    setServer(read);
    setSeen(read);
    setChecking(null);
    setAlready(false);
    setOutcome(null);
    setNotOpened(null);
    setHosted(null);
    setReloads((count) => count + 1);
  };

  const show = (read: BillingRead, view: View) => {
    const found = outcomeOf(read);
    setSeen(read);
    setAlready(false);
    setOutcome(found == null ? null : { view, outcome: found });

    return found == null ? 'title' : 'heading';
  };

  return {
    copy,
    organisation: start.organisation,
    seen,
    server,
    readOnly: isReadOnly(seen),
    checking,
    notOpened,
    opens,
    already,
    outcome,
    landing,
    hosted,
    reloads,
    onCompare,
    land,
    reload,
    setServer,
    setOpens,
    leaveHosted: () => {
      if (hosted != null) land(hosted, 'pay');
      setHosted(null);
    },
    check: (view: View) => {
      if (checking != null) return;
      setChecking(view);
      reading.current = window.setTimeout(() => {
        const read = latest.current ?? server;
        const open = comparing.current ? 'compare' : 'page';
        const inNotice = document.activeElement?.closest('.op') != null;
        setChecking(null);
        const on = show(read, open);
        if (open === 'page' && view === 'compare' && !inNotice) return;
        land(open, on);
      }, READ_MS);
    },
    /** The original transaction is read before its page opens: one that can no longer be paid is answered as Check again answers it. */
    pay: (view: View) => {
      window.clearTimeout(opening.current);
      setNotOpened(null);
      const on = show(server, view);
      if (server.held == null || !payable(server.held)) {
        land(view, on);
        return;
      }
      if (opens) {
        setHosted(view);
        return;
      }
      opening.current = window.setTimeout(
        () => setNotOpened(comparing.current ? 'compare' : 'page'),
        OPENS_MS,
      );
    },
    /** POST /billing/checkout answers 409, so the plan is read again. False when nothing is held and the plan is Free. */
    refusesBuy: () => {
      if (server.held == null && server.plan === 'free') return false;
      setSeen(server);
      setAlready(server.held != null);
      setOutcome(server.held == null ? { view: 'compare', outcome: { kind: 'refused' } } : null);
      land('compare', server.held == null ? 'heading' : 'title');

      return true;
    },
    started: (plan: BoughtKey, interval: Period) => {
      setOutcome(null);
      setServer({ ...server, held: { plan, interval, payment: 'processing' } });
    },
    settled: (plan: PaidKey, period: Period) => {
      const read: BillingRead = { ...server, held: null, plan, period };
      setServer(read);
      setSeen(read);
    },
  };
}

/** Moves the focus once per landing in this view, after the notice or the result has rendered. */
export function useLanding(
  control: PurchaseControl,
  view: View,
  parts: {
    title: RefObject<HTMLElement | null>;
    pay: RefObject<HTMLElement | null>;
    heading: () => HTMLElement | null | undefined;
  },
) {
  const landing = control?.landing;
  const at = useRef(0);

  useEffect(() => {
    if (landing == null || landing.view !== view || landing.at === at.current) return;
    at.current = landing.at;
    const target = landing.on === 'heading' ? parts.heading() : parts[landing.on].current;
    if (target == null) return;
    if (view === 'compare') toTop(target);
    target.focus({ preventScroll: view === 'compare' });
  });
}

/** The dialog's title is outside the part that scrolls, so the scroll is set there and not on what holds the focus. */
function toTop(from: HTMLElement) {
  const dialog = from.closest<HTMLElement>('.desk-dialog');
  for (const one of [dialog, dialog?.querySelector<HTMLElement>('.desk-dialog-body')])
    if (one != null) one.scrollTop = 0;
}

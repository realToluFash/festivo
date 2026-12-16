import type { CreditsWarning } from '@soirely/api-client';
import { type OwnerAsk, askPress, compareCreditsWarnings } from '@soirely/domain';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

/** One ask covers every banner on the page, for as long as the page stays open (pm, #164568). */
export interface Ask {
  now: OwnerAsk;
  pressed: string | null;
}

export interface CreditsBannersState {
  /** In send order, each cleared one still fading out marked as leaving. */
  shown: readonly { warning: CreditsWarning; leaving: boolean }[];
  /** The banners there when the card first loaded, which do not fade in. */
  first: ReadonlySet<string> | null;
  ask: Ask;
  onAsk: (id: string) => void;
  onLeft: (id: string) => void;
  sentRef: RefObject<ViewInstance | null>;
}

/** Credits cannot be added in the app, so a member who manages billing reads that line where anyone else has Ask an owner (sc-114844). */
export function wayOf(billing: boolean): 'notInApp' | 'askOwner' {
  return billing ? 'notInApp' : 'askOwner';
}

/** Held by the screen, which stays mounted, so an ask and the banners already seen outlive a banner stack that mounts afresh: a rotation, or the first banner after the last cleared. */
export function useCreditsBanners(
  /** Null until the card has loaded, and while it loads again; a banner after the first load arrived while the page was open. */
  loaded: readonly CreditsWarning[] | null,
  send: () => Promise<number>,
  focus: (target: ViewInstance | null) => void,
  /** False while a pushed page covers the stack: what clears then is dropped rather than drawn and faded on the way back. */
  onScreen = true,
): CreditsBannersState {
  const [ask, setAsk] = useState<Ask>({ now: { now: 'ready' }, pressed: null });
  const [press] = useState(() => askPress((now) => setAsk((was) => ({ ...was, now }))));
  const [first, setFirst] = useState<ReadonlySet<string> | null>(null);
  const [was, setWas] = useState<readonly CreditsWarning[]>([]);
  const [gone, setGone] = useState<readonly CreditsWarning[]>([]);
  const sentRef = useRef<ViewInstance>(null);
  const latest = useRef({ send, focus });
  const warnings = loaded ?? was;
  if (first == null && loaded != null) setFirst(new Set(loaded.map((one) => one.id)));

  if (was !== warnings) {
    const still = new Set(warnings.map((one) => one.id));
    setWas(warnings);
    setGone(
      onScreen
        ? [...gone.filter((one) => !still.has(one.id)), ...was.filter((one) => !still.has(one.id))]
        : [],
    );
  } else if (!onScreen && gone.length > 0) setGone([]);

  useEffect(() => {
    latest.current = { send, focus };
  });

  useEffect(() => {
    if (ask.now.now === 'sent') latest.current.focus(sentRef.current);
  }, [ask.now.now]);

  const onLeft = useCallback((id: string) => {
    setGone((now) => now.filter((one) => one.id !== id));
  }, []);

  return {
    shown: [
      ...warnings.map((warning) => ({ warning, leaving: false })),
      ...gone.map((warning) => ({ warning, leaving: true })),
    ].sort((a, b) => compareCreditsWarnings(a.warning, b.warning)),
    first,
    ask,
    sentRef,
    onAsk(id) {
      if (ask.now.now === 'sending' || ask.now.now === 'sent') return;
      setAsk((now) => ({ ...now, pressed: id }));
      press(() => latest.current.send());
    },
    onLeft,
  };
}

import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';

/** Everything a screen reader can be sent to, by its name; each name's ref stays the same. */
export function places() {
  const nodes = new Map<string, ScreenReaderTarget>();
  const refs = new Map<string, (node: ScreenReaderTarget | null) => void>();

  return {
    refOf: (key: string) => {
      const known = refs.get(key);
      if (known != null) return known;
      const ref = (node: ScreenReaderTarget | null) => {
        if (node == null) nodes.delete(key);
        else nodes.set(key, node);
      };
      refs.set(key, ref);

      return ref;
    },
    at: (key: string) => nodes.get(key) ?? null,
  };
}

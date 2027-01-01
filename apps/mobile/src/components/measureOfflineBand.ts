export function measureOfflineBand() {
  let height = 0;
  const listeners = new Set<(height: number) => void>();

  return {
    height: () => height,
    resize(next: number) {
      if (next === height) return;
      height = next;
      listeners.forEach((listener) => listener(next));
    },
    subscribe(listener: (height: number) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

import { Dimensions } from 'react-native';

/** Calls `turned` each time the window changes width, as a turn does; the keys and the text size leave it alone. Returns the unsubscribe. */
export function watchTurn(turned: () => void): () => void {
  let { width } = Dimensions.get('window');
  const listener = Dimensions.addEventListener('change', () => {
    const now = Dimensions.get('window').width;
    if (now === width) return;
    width = now;
    turned();
  });

  return () => listener.remove();
}

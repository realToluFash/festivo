import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Keyboard, Platform, type ViewInstance } from 'react-native';

/** Where the app's root starts in `measureInWindow`'s frame: on Android, below the status bar. */
export const WindowOrigin = createContext(0);

const SHOW = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const HIDE = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
const SETTLED_MS = 400;

export function useKeysUp(): boolean {
  const [up, setUp] = useState(() => Keyboard.isVisible());

  useEffect(() => {
    const shown = Keyboard.addListener(SHOW, () => setUp(true));
    const hidden = Keyboard.addListener(HIDE, () => setUp(false));

    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return up;
}

/** How much of `view`'s foot the keys cover. `measure` is the view's onLayout. */
export function useKeysCover(view: RefObject<ViewInstance | null>) {
  const origin = useContext(WindowOrigin);
  const top = useRef<number | null>(null);
  const [cover, setCover] = useState(0);
  const measure = useCallback(() => {
    const keys = top.current;
    if (keys == null) {
      setCover(0);
      return;
    }
    view.current?.measureInWindow((_x, y, _width, height) =>
      setCover(Math.max(0, y + height - keys)),
    );
  }, [view]);

  useEffect(() => {
    const moved = (screenY: number | undefined) => {
      top.current = screenY == null ? null : screenY + origin;
      measure();
    };
    moved(Keyboard.isVisible() ? Keyboard.metrics()?.screenY : undefined);
    // Measured as the screen slides in, it is not yet where it will rest.
    const settled = setTimeout(measure, SETTLED_MS);
    const shown = Keyboard.addListener(SHOW, (event) => moved(event.endCoordinates.screenY));
    const hidden = Keyboard.addListener(HIDE, () => moved(undefined));

    return () => {
      clearTimeout(settled);
      shown.remove();
      hidden.remove();
    };
  }, [origin, measure]);

  return { cover, measure };
}

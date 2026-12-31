import { Platform, type ViewProps } from 'react-native';

/** For words that are no control. Android's Tab stops on whatever is `accessible`, so there only TalkBack is told of them (sc-217674). */
export const heardOnly = (): ViewProps =>
  Platform.OS === 'android' ? { screenReaderFocusable: true } : { accessible: true };

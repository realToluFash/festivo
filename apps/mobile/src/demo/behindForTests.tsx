import { View, type ViewProps } from 'react-native';

import { hiddenBehind } from './layerHooks.ts';

/** `Behind` as iOS draws it, with no native screens to load. */
export function Behind({ covered, ...rest }: ViewProps & { covered: boolean }) {
  return <View {...rest} {...hiddenBehind(covered)} />;
}

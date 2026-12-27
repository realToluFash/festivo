import { Appearance, Platform } from 'react-native';

/** Expo Go ignores app.config's `userInterfaceStyle`: without this, iOS draws its own controls for Dark on our light screens (sc-190496). */
if (Platform.OS === 'ios') Appearance.setColorScheme('light');

import { Appearance, Platform } from 'react-native';

/** The app is light only. An installed build tells iOS so in its Info.plist; inside Expo Go, iOS drew its own controls for the phone's Dark setting (sc-190496). */
if (Platform.OS === 'ios') Appearance.setColorScheme('light');

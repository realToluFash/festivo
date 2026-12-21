import { requireOptionalNativeModule } from 'expo';
import { DeviceEventEmitter, Platform } from 'react-native';

import { setBackTimingLogger } from './backTiming.ts';

const timing =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{
        backTimingEnabled?(): boolean;
        markBackTiming(event: string): void;
      }>('EscapeAsBack')
    : null;

if (timing?.backTimingEnabled?.() === true) {
  const markBackTiming = timing.markBackTiming.bind(timing);
  setBackTimingLogger(markBackTiming);
  markBackTiming('js_trace_ready');
  const emit = DeviceEventEmitter.emit.bind(DeviceEventEmitter);
  DeviceEventEmitter.emit = (event, ...args) => {
    if (event === 'hardwareBackPress') markBackTiming('js_hardware_back_delivery');
    emit(event, ...args);
  };
}

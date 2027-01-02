import { BackHandler, DeviceEventEmitter } from 'react-native';

let takePickerBack: (() => void) | null = null;

export function pickerTookBack(): boolean {
  if (takePickerBack == null) return false;
  takePickerBack();
  return true;
}

export function holdPickerBack(close: () => void) {
  let onBack = close;
  const takeBack = () => onBack();
  takePickerBack = takeBack;
  const listener = BackHandler.addEventListener(
    'hardwareBackPress',
    () => takePickerBack === takeBack && pickerTookBack(),
  );
  return {
    handOff: (next: () => void) => {
      onBack = next;
    },
    release: () => {
      listener.remove();
      if (takePickerBack === takeBack) takePickerBack = null;
    },
  };
}

export function backBeneath(): void {
  DeviceEventEmitter.emit('hardwareBackPress', { timeStamp: performance.now() });
}

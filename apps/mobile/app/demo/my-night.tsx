import { useLocalSearchParams } from 'expo-router';

import { CantNight } from '../../src/demo/cantMakeIt/CantMakeIt.tsx';
import { cantStateOf } from '../../src/demo/cantMakeIt/cantMakeItModel.ts';
import { MyNightRoute } from '../../src/demo/myNight/MyNightScreen.tsx';

export default function DemoMyNightScreen() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const cant = cantStateOf(state);

  return cant == null ? <MyNightRoute /> : <CantNight key={cant} state={cant} />;
}

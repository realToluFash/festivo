import AsyncStorage from '@react-native-async-storage/async-storage';

export type SeatingView = 'plan' | 'tables' | 'list';

const KEY = 'soirely:seating.view';
const VIEWS: readonly SeatingView[] = ['plan', 'tables', 'list'];

export function viewOf(kept: string | null): SeatingView {
  return VIEWS.find((view) => view === kept) ?? 'plan';
}

export async function keptView(): Promise<SeatingView> {
  return viewOf(await AsyncStorage.getItem(KEY).catch(() => null));
}

export function keepView(view: SeatingView): void {
  AsyncStorage.setItem(KEY, view).catch(() => undefined);
}

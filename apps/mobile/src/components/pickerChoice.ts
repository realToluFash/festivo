/** A picker's choice row carries this as its nativeID: on Android a tap on one puts the keys away as it lands, before an edge swipe can reach them (sc-199003). Only a row that chooses, never the search, the header, an empty state or a disabled row. */
export const PICKER_CHOICE = 'pickerChoice';

export function createPickerChoice() {
  let pending: (() => void) | undefined;

  return {
    choose(waitForKeys: () => Promise<void> | undefined, commit: () => void) {
      if (pending != null) return;
      const keysHidden = waitForKeys();
      if (keysHidden == null) {
        commit();
        return;
      }
      const finish = () => {
        if (pending !== finish) return;
        pending = undefined;
        commit();
      };
      pending = finish;
      void keysHidden.then(finish, finish);
    },
    /** Commits a waiting choice at once; false when none waits. */
    settle(): boolean {
      if (pending == null) return false;
      pending();
      return true;
    },
    cancel() {
      pending = undefined;
    },
  };
}

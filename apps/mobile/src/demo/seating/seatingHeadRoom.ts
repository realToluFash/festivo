/** Whether Seating's header gives its place up while the keys are up: only where what it leaves above them cannot hold the focused field with its label (sc-202774). `room` runs from the header's top to the keys, null while they are down. */
export function headGivesWay(room: number | null, head: number, field: number): boolean {
  return room != null && field > 0 && room - head < field;
}

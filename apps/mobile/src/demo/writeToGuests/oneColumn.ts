/** Of the height between a layer's bar and its foot, less than this shows too little to choose from. */
const BETWEEN_LEAST = 240;

/** Whether a layer's foot goes to the end of what scrolls. `opens` is how much taller the foot may still get, counted from the start so that nothing moves as it does. */
export function goesInColumn(room: number, content: number, opens: number): boolean {
  return content > room && room - opens < BETWEEN_LEAST;
}

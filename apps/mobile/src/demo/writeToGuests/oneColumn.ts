/** Of the height between a layer's bar and its foot, less than this shows too little to choose from. */
const BETWEEN_LEAST = 240;

/** Whether a layer's foot goes to the end of what scrolls. `most` is how much taller the foot can get and `opened` how much of that it has taken, so the answer is the same open and shut. */
export function goesInColumn(room: number, content: number, most: number, opened: number): boolean {
  const shut = room + opened;

  return content > shut && shut - most < BETWEEN_LEAST;
}

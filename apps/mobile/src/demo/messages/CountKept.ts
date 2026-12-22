/** sc-199213: a follow-up chip's dot and count joined by no-break spaces, so a wrap never parts them. The product's ordinary follow-up chip is to join them the same way under this story. */
export function countKept(words: string, count: number): string {
  return `${words}\u00a0·\u00a0${new Intl.NumberFormat('en-US').format(count)}`;
}

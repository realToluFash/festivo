/** The words for guests whose country Soirely cannot text (sc-201616), pm's of #201903. */
export const CTW = {
  andMore: (count: number) => `and ${count} more`,
  closed: (count: number) =>
    count === 1 ? '1 in a country we can’t text' : `${count} in countries we can’t text`,
  unavailable: (country: string) => `Texts to ${country} are unavailable`,
  refused: (country: string, code: string) => `Texts to ${country} are unavailable (${code})`,
  noneReached: (count: number) =>
    count === 1
      ? 'This guest cannot be reached. Add an email address for them in Guests.'
      : `None of the ${count} guests can be reached. Add an email address for them in Guests.`,
  early:
    'Tue, Nov 3 at 08:20 London time, so a text to the United Kingdom waits. In the sample, texts to the United States and Nigeria are unavailable.',
  shuts: (country: string) =>
    `In the sample, texts to ${country} become unavailable while this is open, so the server finds it when you press Send.`,
  demoClosed: 'Demo only: what is closed',
} as const;

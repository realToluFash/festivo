/** Fifteen agency waiters as they come in a chat, for the Roster's Paste a list (sc-209812). Numbers are Ofcom's drama range. */
export const CREW: readonly { name: string; mobile: string }[] = [
  'Adaeze Nwankwo',
  'Ben Carter',
  'Chioma Okafor',
  'Dayo Martins',
  'Efe Omoregie',
  'Femi Cole',
  'Gloria Mensah',
  'Hassan Bello',
  'Ini Bassey',
  'Jide Alabi',
  'Kemi Ade',
  'Lola Peters',
  'Musa Garba',
  'Nneka Umeh',
  'Ope Salami',
].map((name, at) => ({ name, mobile: `+4477009005${21 + at}` }));

export const WAITER_SHIFT = '17:00 to 00:00';

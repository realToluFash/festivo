/** The card's heading and Planned only are its own; every other word is Budget's, as Against plan words it. */
export const C = {
  title: 'What it costs',
  plannedOnly: 'Planned only',
  across: 'Quotes not wholly in one category',
  nothingPlanned: 'Nothing planned',
  noFigure: 'No figure yet',
  nobodyYes: 'Nobody has said yes',
  forSaidYes: (count: number) => `for the ${count} who said yes`,
  forAll: (count: number) => `for ${count}: everybody who said yes, is still to answer or is held`,
  plannedPerHead: 'Planned per head',
  settledFor: (count: number) => `settled, for the ${count} who said yes`,
  paidPerHead: 'Paid to vendors, per head',
  came: (count: number) => `for the ${count} who came`,
  perHeadSaidYes: (count: number) =>
    count === 1 ? 'Per head of the 1 who said yes' : `Per head of the ${count} who said yes`,
  paidToVendorsLower: 'paid to vendors',
  paidToVendors: 'Paid to vendors',
  noVendorLeftOut: 'Costs with no vendor are not in it',
  unrecorded: 'Attendance was not recorded, so there is no cost per head of those who came.',
  openBudget: 'Open the budget',
} as const;

export const checks = [
  {
    title: 'The company is real',
    body: 'We find its website and confirm it is the one hiring.',
    reject: 'Rejected: the apply host does not match the employer’s domain.',
  },
  {
    title: 'Pay is stated',
    body: 'Or the listing says clearly that it is not, so you can decide.',
    reject: 'Rejected: a freelance post promises pay but gives no figure.',
  },
  {
    title: 'Remote is confirmed',
    body: 'From the post itself, including any country or time-zone limits.',
    reject: 'Rejected: the original post requires office attendance.',
  },
  {
    title: 'No duplicates or upfront fees',
    body: 'Reposts are merged. Anything asking you to pay to start is rejected.',
    reject: 'Rejected: the same role is already on the shortlist.',
  },
  {
    title: 'A person approves it',
    body: 'Nothing goes public on an AI decision alone.',
    reject: 'Rejected: the checks passed and the reviewer still said no.',
  },
];

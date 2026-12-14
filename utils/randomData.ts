const rand = (n = 6): string =>
  Math.random()
    .toString(36)
    .slice(2, 2 + n);

export const randomData = {
  string: rand,
  email: (): string => `qa_${rand(8)}@example.com`,
  number: (min = 0, max = 9999): number => Math.floor(Math.random() * (max - min + 1)) + min,
  postalCode: (): string => String(randomData.number(10000, 99999)),
  customer: () => ({
    firstName: `First${rand(4)}`,
    lastName: `Last${rand(4)}`,
    postalCode: randomData.postalCode(),
  }),
};

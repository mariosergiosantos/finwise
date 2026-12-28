import { netAmount } from './net-amount';

it.each([
  [{ amount: '100', offsetAmount: '0' }, 100],
  [{ amount: '100.10', offsetAmount: '30.20' }, 69.9],
  [{ amount: 50, offsetAmount: 50 }, 0],
])('netAmount(%j) = %d', (row, expected) => {
  expect(netAmount(row)).toBe(expected);
});

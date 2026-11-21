import { transferLeg } from './transfer-legs';

const shared = { userId: 'user-1', amount: 10, date: new Date('2026-11-10'), transferGroupId: 'group-1' };
const leg = { type: 'expense' as const, accountId: 'acc-1', description: 'Ponta' };

describe('transferLeg', () => {
  it('grava own_transfer na transferencia entre contas', () => {
    expect(transferLeg(shared, leg)).toMatchObject({ excludedFromTotals: true, exclusionReason: 'own_transfer' });
  });

  it('grava goal_contribution quando a ponta nasce de um aporte em meta', () => {
    expect(transferLeg({ ...shared, goalContributionId: 'gc-1' }, leg)).toMatchObject({
      excludedFromTotals: true,
      exclusionReason: 'goal_contribution',
      goalContributionId: 'gc-1',
    });
  });
});

describe('transferLeg: movimento de investimento', () => {
  it('grava investment e o vinculo quando a ponta nasce de um aporte ou resgate', () => {
    expect(transferLeg({ ...shared, investmentMovementId: 'im-1' }, leg)).toMatchObject({
      excludedFromTotals: true,
      exclusionReason: 'investment',
      investmentMovementId: 'im-1',
    });
  });
});

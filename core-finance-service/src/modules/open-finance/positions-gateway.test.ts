const mockEnv: { WEALTH_POSITIONS_MODE: 'remote' | 'local'; WEALTH_SERVICE_URL?: string } = {
  WEALTH_POSITIONS_MODE: 'remote',
};

jest.mock('../../config/env', () => ({ env: mockEnv }));
jest.mock('../../lib/prisma', () => ({ prisma: {} }));
jest.mock('../../lib/internal-jwt', () => ({ signInternalToken: jest.fn() }));

import { WealthServiceClient } from '../../lib/wealth-service.client';
import { localPositionsGateway } from './open-finance.positions.service';
import { getPositionsGateway } from './positions-gateway';

describe('getPositionsGateway', () => {
  it('em modo local devolve o gateway que grava no próprio core', () => {
    mockEnv.WEALTH_POSITIONS_MODE = 'local';
    mockEnv.WEALTH_SERVICE_URL = undefined;

    expect(getPositionsGateway()).toBe(localPositionsGateway);
  });

  it('em modo remote com URL devolve o cliente do wealth-service', () => {
    mockEnv.WEALTH_POSITIONS_MODE = 'remote';
    mockEnv.WEALTH_SERVICE_URL = 'http://wealth:3005';

    expect(getPositionsGateway()).toBeInstanceOf(WealthServiceClient);
  });

  it('em modo remote sem URL devolve null (dev sem o wealth)', () => {
    mockEnv.WEALTH_POSITIONS_MODE = 'remote';
    mockEnv.WEALTH_SERVICE_URL = undefined;

    expect(getPositionsGateway()).toBeNull();
  });
});

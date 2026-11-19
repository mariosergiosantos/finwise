import { AUTO_DETECTION_WINDOW_DAYS } from './transfer-detection.constants';

describe('AUTO_DETECTION_WINDOW_DAYS', () => {
  // Decisao de produto: o credito de fatura do cartao fica pendente por semanas; 7 dias nao pegava.
  it('cobre os ultimos 40 dias', () => {
    expect(AUTO_DETECTION_WINDOW_DAYS).toBe(40);
  });
});

jest.mock('./logger-instance', () => ({
  createServiceLogger: jest.fn(() => ({ tag: 'service-logger' })),
}));

import { Logged } from './logger.decorator';
import { createServiceLogger } from './logger-instance';

@Logged('MeuModulo')
class Servico {
  static versao = 'v1';
  static ping() {
    return 'pong';
  }
  valor = 10;
}

describe('Logged', () => {
  beforeEach(() => jest.clearAllMocks());

  it('preserva propriedades de instância', () => {
    const instance = new Servico();
    expect(instance.valor).toBe(10);
  });

  it('cria o logger de forma lazy e o reutiliza', () => {
    const instance = new Servico() as any;
    expect(createServiceLogger).not.toHaveBeenCalled();
    const first = instance.logger;
    const second = instance.logger;
    expect(createServiceLogger).toHaveBeenCalledTimes(1);
    expect(createServiceLogger).toHaveBeenCalledWith('MeuModulo');
    expect(first).toBe(second);
  });

  it('copia membros estáticos da classe original', () => {
    expect((Servico as any).versao).toBe('v1');
    expect((Servico as any).ping()).toBe('pong');
  });
});

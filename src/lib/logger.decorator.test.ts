import { Logged } from './logger.decorator';
import { setLogger } from './logger-instance';

const mockPino = {
  child: jest.fn().mockReturnThis(),
  info: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as any;

describe('@Logged decorator', () => {
  beforeAll(() => {
    setLogger(mockPino);
  });

  it('should inject a logger into the class instance', () => {
    @Logged('MyService')
    class MyService {
      doWork() {
        return (this as any).logger !== undefined;
      }
    }

    const svc = new MyService();
    expect((svc as any).logger).toBeDefined();
    expect(svc.doWork()).toBe(true);
  });

  it('should copy static properties from the original class', () => {
    @Logged('ServiceWithStatics')
    class ServiceWithStatics {
      static VERSION = '1.0.0';
      static create() { return new ServiceWithStatics(); }
    }

    expect((ServiceWithStatics as any).VERSION).toBe('1.0.0');
    expect(typeof (ServiceWithStatics as any).create).toBe('function');
  });

  it('should preserve prototype methods', () => {
    @Logged('ServiceWithMethods')
    class ServiceWithMethods {
      greet() { return 'hello'; }
    }

    const svc = new ServiceWithMethods();
    expect(svc.greet()).toBe('hello');
  });

  it('should pass constructor arguments to the original class', () => {
    @Logged('ServiceWithArgs')
    class ServiceWithArgs {
      name: string;
      constructor(name: string) { this.name = name; }
    }

    const svc = new ServiceWithArgs('test-name');
    expect(svc.name).toBe('test-name');
  });
});

import { createServiceLogger } from './logger-instance';

export function Logged(moduleName: string) {
  return function <T extends { new (...args: any[]): object }>(constructor: T) {
    const originalConstructor = constructor;

    const newConstructor: any = function (...args: any[]) {
      const instance = Reflect.construct(originalConstructor, args);
      let serviceLogger: ReturnType<typeof createServiceLogger> | null = null;

      Object.defineProperty(instance, 'logger', {
        get() {
          if (!serviceLogger) {
            serviceLogger = createServiceLogger(moduleName);
          }

          return serviceLogger;
        },
        enumerable: false,
        configurable: false,
      });

      return instance;
    };

    newConstructor.prototype = Object.create(originalConstructor.prototype);
    newConstructor.prototype.constructor = newConstructor;
    Object.setPrototypeOf(newConstructor, originalConstructor);

    for (const key of Object.getOwnPropertyNames(originalConstructor)) {
      if (key !== 'length' && key !== 'prototype' && key !== 'name') {
        Object.defineProperty(
          newConstructor,
          key,
          Object.getOwnPropertyDescriptor(originalConstructor, key)!,
        );
      }
    }

    return newConstructor as T;
  };
}

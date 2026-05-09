import type { ContextualLogger } from './logger';
import { createServiceLogger } from './logger-instance';

/**
 * Decorator que injeta um logger contextualizado na classe
 *
 * @example
 * @Logged('TransactionAI')
 * export class TransactionAIService {
 *   private logger: ContextualLogger;
 *
 *   async process() {
 *     this.logger.info('Processing transaction');
 *   }
 * }
 */
export function Logged(moduleName: string) {
  return function <T extends { new(...args: any[]): {} }>(constructor: T) {
    // Salva o constructor original
    const originalConstructor = constructor;

    // Cria um novo constructor que wrappeia o original
    const newConstructor: any = function (...args: any[]) {
      // Cria instância do constructor original (sem argumentos, para compatibilidade)
      const instance = Reflect.construct(originalConstructor, args);

      // Injeta o logger como propriedade não-enumerável
      Object.defineProperty(instance, 'logger', {
        value: createServiceLogger(moduleName),
        writable: false,
        enumerable: false,
        configurable: false,
      });

      return instance;
    };

    // Copia o prototype
    newConstructor.prototype = Object.create(originalConstructor.prototype);
    newConstructor.prototype.constructor = newConstructor;

    // Copia propriedades estáticas
    Object.setPrototypeOf(newConstructor, originalConstructor);
    for (const key of Object.getOwnPropertyNames(originalConstructor)) {
      if (key !== 'length' && key !== 'prototype' && key !== 'name') {
        Object.defineProperty(
          newConstructor,
          key,
          Object.getOwnPropertyDescriptor(originalConstructor, key)!
        );
      }
    }

    return newConstructor as T;
  };
}


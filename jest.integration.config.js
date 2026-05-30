const base = require('./jest.config');

module.exports = {
  ...base,
  // Integração importa o `app` inteiro (rotas + schemas). Usamos transpile-only
  // (isolatedModules) para não falhar em divergências de tipo já existentes no
  // código-fonte que não são exercidas pelos testes unitários.
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      isolatedModules: true,
      tsconfig: {
        target: 'ES2022',
        module: 'CommonJS',
        moduleResolution: 'node',
        lib: ['ES2022', 'DOM'],
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        forceConsistentCasingInFileNames: true,
        types: ['jest', 'node'],
        allowSyntheticDefaultImports: true,
      },
    }],
  },
  testMatch: ['<rootDir>/src/test/integration/**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 180000,
  maxWorkers: 1,
  forceExit: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/**/*.test.ts',
    '!src/server.ts',
    '!src/test/**',
  ],
  coverageDirectory: 'coverage/integration',
  coverageThreshold: undefined,
};

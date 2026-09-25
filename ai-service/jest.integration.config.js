const base = require('./jest.config');

module.exports = {
  ...base,
  transform: {
    '^.+\\.ts$': ['ts-jest', {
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
  // Nao reaproveita o setup unitario: o script de integracao injeta as env vars reais.
  setupFilesAfterEnv: [],
  roots: ['<rootDir>/src/test/integration'],
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: ['[\\\\/]node_modules[\\\\/]'],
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

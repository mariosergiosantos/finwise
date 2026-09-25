module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  // Testes de integracao tem config propria (jest.integration.config.js) e
  // dependem de servicos externos (Postgres/Redis/WireMock). Nunca devem ser
  // coletados pelo `npm test` unitario.
  testPathIgnorePatterns: ['[\\\\/]node_modules[\\\\/]', '[\\\\/]src[\\\\/]test[\\\\/]integration[\\\\/]'],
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
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/app.ts',
    '!src/server.ts',
    '!src/config/**',
    '!src/test/**',
    '!src/lib/prisma.ts',
    '!src/lib/redis.ts',
    '!src/lib/gemini.ts',
    '!src/lib/ollama.ts',
    '!src/lib/auth-service.client.ts',
    '!src/lib/billing-service.client.ts',
    '!src/types/**',
    '!src/**/*.schema.ts',
    '!src/**/*.routes.ts',
    '!src/**/*.public-routes.ts',
    '!src/**/*.controller.ts',
    '!src/workers/**',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  coverageThreshold: {
    global: {
      statements: 90,
      branches: 80,
      functions: 90,
      lines: 90,
    },
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
};

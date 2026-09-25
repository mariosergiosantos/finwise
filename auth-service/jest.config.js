module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      tsconfig: {
        target: 'ES2022',
        module: 'CommonJS',
        moduleResolution: 'node',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        forceConsistentCasingInFileNames: true,
        types: ['jest', 'node'],
        allowSyntheticDefaultImports: true,
      }
    }],
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/app.ts',
    '!src/server.ts',
    '!src/config/**',
    '!src/generated/**',
    '!src/test/**',
    '!src/lib/billing-prisma.ts',
    '!src/lib/logger-instance.ts',
    '!src/lib/prisma.ts',
    '!src/lib/redis.ts',
    '!src/types/**',
    '!src/**/*.schema.ts',
    '!src/**/*.routes.ts',
    '!src/**/*.controller.ts',
    '!src/workers/**',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  coverageThreshold: {
    global: {
      statements: 90,
      branches: 90,
      functions: 90,
      lines: 90,
    },
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testPathIgnorePatterns: ['[\\\\/]node_modules[\\\\/]', '[\\\\/]src[\\\\/]test[\\\\/]integration[\\\\/]'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
};

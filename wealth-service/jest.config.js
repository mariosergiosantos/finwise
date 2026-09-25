module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  setupFiles: ['<rootDir>/jest.setup.ts'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/types/**/*.d.ts',
    '!src/test/**',
  ],
  coverageThreshold: {
    global: {
      statements: 90,
      functions: 90,
      lines: 90,
    },
  },
  clearMocks: true,
  testPathIgnorePatterns: ['[\\\\/]node_modules[\\\\/]', '[\\\\/]src[\\\\/]test[\\\\/]integration[\\\\/]'],
};

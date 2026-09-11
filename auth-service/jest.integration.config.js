const base = require('./jest.config');

module.exports = {
  ...base,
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

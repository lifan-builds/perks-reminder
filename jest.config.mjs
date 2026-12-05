// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({
  dir: './',
});

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'jsdom',
  testEnvironmentOptions: {
    customExportConditions: [''],
  },
  moduleNameMapper: {
    // Map workspace packages directly to live TS source in Jest
    '^@perks-reminder/core$': '<rootDir>/packages/core/src/index.ts',
    '^@perks-reminder/core/(.*)$': '<rootDir>/packages/core/src/$1',
    '^perks-reminder$': '<rootDir>/packages/local-mcp/src/index.ts',
    '^perks-reminder/(.*)$': '<rootDir>/packages/local-mcp/src/$1',
    // Resolve TS ESM .js relative specifiers inside packages/core/src
    '^(\\.{1,2}/.*)\\.js$': '$1',
    // Next/SWC may rewrite tsconfig aliases to long relative paths in tests.
    '^(?:\\.\\./)+\\.\\/src\\/(.*)$': '<rootDir>/src/$1',
    '^@/components/(.*)$': '<rootDir>/src/components/$1',
    '^@/lib/(.*)$': '<rootDir>/src/lib/$1',
    '^@/app/(.*)$': '<rootDir>/src/app/$1',
    // Ensure @/generated/prisma is mapped if it's used directly elsewhere, though mocks target @/lib/prisma
    '^@/generated/prisma$': '<rootDir>/src/generated/prisma',
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  modulePathIgnorePatterns: ['<rootDir>/.next/', '<rootDir>/packages/.*/dist/'],
  testPathIgnorePatterns: ['<rootDir>/tests/e2e/'],
  transformIgnorePatterns: [
    '/node_modules/(?!(@auth/prisma-adapter|next-auth|@prisma/client))/',
    '^.+\\.module\\.(css|sass|scss)$'
  ],
};

export default createJestConfig(config);

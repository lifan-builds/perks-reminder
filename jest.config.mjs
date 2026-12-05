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
    "\\.webp$": "<rootDir>/src/userscripts/amex-benefit-reader/__tests__/asset-mock.cjs",
    // Next/SWC may rewrite tsconfig aliases to long relative paths in tests.
    '^(?:\\.\\./)+\\.\\/src\\/(.*)$': '<rootDir>/src/$1',
    '^@/components/(.*)$': '<rootDir>/src/components/$1',
    '^@/lib/(.*)$': '<rootDir>/src/lib/$1',
    '^@/app/(.*)$': '<rootDir>/src/app/$1',
    // Ensure @/generated/prisma is mapped if it's used directly elsewhere, though mocks target @/lib/prisma
    '^@/generated/prisma$': '<rootDir>/src/generated/prisma', 
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testPathIgnorePatterns: ['<rootDir>/tests/e2e/'],
  transformIgnorePatterns: [
    '/node_modules/(?!(@auth/prisma-adapter|next-auth|@prisma/client|@vercel/analytics))/',
    '^.+\\.module\\.(css|sass|scss)$'
  ],
};

export default createJestConfig(config);

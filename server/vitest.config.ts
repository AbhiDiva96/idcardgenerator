import { defineConfig } from 'vitest/config';

// Tests run against a dedicated database; never the dev database.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://abhidiva@localhost:5432/sms_idcards_test?schema=public';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts'],
    testTimeout: 30000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_DIR: './storage-test',
    },
  },
});

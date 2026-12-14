import * as dotenv from 'dotenv';
import path from 'path';
import { devConfig } from './env.dev';
import { qaConfig } from './env.qa';
import { stagingConfig } from './env.staging';
import { EnvConfig } from './types';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const configs: Record<string, EnvConfig> = {
  dev: devConfig,
  qa: qaConfig,
  staging: stagingConfig,
};

const envName = process.env.TEST_ENV ?? 'qa';
if (!configs[envName]) {
  throw new Error(`Unknown TEST_ENV "${envName}". Valid: ${Object.keys(configs).join(', ')}`);
}

export const env: EnvConfig = configs[envName];

/** Secrets come only from environment variables, never from source. */
export const credentials = {
  standardUser: process.env.STANDARD_USER ?? '',
  standardPassword: process.env.STANDARD_PASSWORD ?? '',
  lockedUser: process.env.LOCKED_USER ?? '',
  apiToken: process.env.API_TOKEN ?? '',
};

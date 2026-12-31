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

const base = configs[envName];

/**
 * The first batch: the data set every module spec works on, and the batch the full flow follows from its setup to its
 * graduation (see the idempotent "ensure" rule).
 */
export const BATCH_YEAR = 2022;

/** The most batches that study at the same time: the four years of the programme. */
const MOST_BATCHES = 4;

/**
 * The batches of the data set, oldest first. A real college has every year in its classrooms at once, so by default a new
 * batch joins batch 2022 each year: 2023, 2024 and 2025. EMS_BATCHES (in .env) shortens the list to match a database that
 * holds fewer: "2022" for batch 2022 alone, "2022,2023" for the first two. They must start with 2022 and miss no year.
 */
export const BATCH_YEARS: readonly number[] = batchYears(process.env.EMS_BATCHES);

function batchYears(setting: string | undefined): number[] {
  if (!setting?.trim()) return Array.from({ length: MOST_BATCHES }, (_, i) => BATCH_YEAR + i);
  const years = setting.split(',').map((y) => Number(y.trim()));
  if (years.length > MOST_BATCHES || years.some((y, i) => y !== BATCH_YEAR + i)) {
    throw new Error(`EMS_BATCHES "${setting}" is not valid: list the batches from ${BATCH_YEAR} on, one after the other, at most ${MOST_BATCHES} (e.g. "2022,2023")`);
  }
  return years;
}

/** What a department admits every year: 100 students, in two sections (owner, 2026-12-26). */
const YEARLY_INTAKE = 100;

/**
 * How many students each department admits every year. EMS_CLASS_SIZE (in .env) must match the database, like EMS_BATCHES:
 * one conducted before 2026-12-26 holds only the ten named students of each year (6 CSE, 4 ECE) and needs
 * EMS_CLASS_SIZE=0; a smaller number (20 or more) gives a quicker trial run on a fresh database.
 */
export const CLASS_SIZE: number = classSize(process.env.EMS_CLASS_SIZE);

function classSize(setting: string | undefined): number {
  if (!setting?.trim()) return YEARLY_INTAKE;
  const size = Number(setting);
  if (size === 0 || (Number.isInteger(size) && size >= 20 && size <= YEARLY_INTAKE)) return size;
  throw new Error(`EMS_CLASS_SIZE "${setting}" is not valid: 0 (only the named students) or 20 to ${YEARLY_INTAKE}`);
}

/**
 * Whether the database is a copy that may be thrown away (EMS_THROWAWAY_DB=true). Some things a college does cannot be
 * undone or put back exactly: a printed grade sheet stays in the issue register, and correcting an uploaded mark means
 * taking the results back first. The tests of these run only on such a copy, and skip with this reason everywhere else.
 */
export const IS_THROWAWAY_DATABASE = process.env.EMS_THROWAWAY_DB === 'true';
export const THROWAWAY_REASON = 'leaves permanent records, so it runs only on a copy of the database (EMS_THROWAWAY_DB=true)';

/**
 * Secrets come only from environment variables, never from source. The shared dev server (TEST_ENV=dev) has its own
 * admin password, ADMIN_PASSWORD_DEV, so a local password is never tried there (5 wrong tries lock the account).
 */
export const env: EnvConfig = {
  ...base,
  baseURL: process.env.EMS_BASE_URL || base.baseURL,
  apiURL: process.env.EMS_API_URL || base.apiURL,
  // Full classes make the big saves and lists slow (hundreds of rows at once), so they get longer before giving up.
  timeouts: CLASS_SIZE > 0 ? { action: 90_000, navigation: 60_000, expect: 30_000 } : base.timeouts,
};

export const PASSWORD_VARIABLE = envName === 'dev' ? 'ADMIN_PASSWORD_DEV' : 'ADMIN_PASSWORD';
export const credentials = {
  adminLogin: (envName === 'dev' ? process.env.ADMIN_LOGIN_DEV : undefined) || process.env.ADMIN_LOGIN || 'admin',
  adminPassword: process.env[PASSWORD_VARIABLE] ?? '',
  apiToken: process.env.API_TOKEN ?? '',
};

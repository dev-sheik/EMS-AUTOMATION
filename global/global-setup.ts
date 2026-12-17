import { PASSWORD_VARIABLE, credentials, env } from '../config';
import { logger } from '../utils/logger';

/** Runs once before all tests: logs the target and checks the admin password is configured. */
export default async function globalSetup(): Promise<void> {
  logger.info(`Starting run against "${env.name}" (${env.baseURL})`);

  if (!credentials.adminPassword) {
    throw new Error(`${PASSWORD_VARIABLE} is not set (for ${env.baseURL}). Put it in .env, or set it in the terminal first.`);
  }
}

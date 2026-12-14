import { credentials, env } from '../config';
import { logger } from '../utils/logger';

/** Runs once before all tests: logs the target and checks the admin password is configured. */
export default async function globalSetup(): Promise<void> {
  logger.info(`Starting run against "${env.name}" (${env.baseURL})`);

  if (!credentials.adminPassword) {
    throw new Error('ADMIN_PASSWORD is not set. Copy .env.example to .env and fill it in.');
  }
}
